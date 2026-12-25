"""Extractive revision materials. No network, generated facts or fallback question bank."""
import hashlib
import json
import random
import re
from collections import Counter, defaultdict
from itertools import zip_longest

from app.database.store import require
from app.services import documents, study, pdf_reader, revision

WORD = re.compile(r"[^\W_][\w\u0900-\u0963\u0970-\u097f]*(?:[-’'][^\W_]+)*")
STOP = set("""a an the is are and or of on in as it at with this that these those when which
who what how why can could may might from to for by then than more such not only also most
be been being will was were where have has had there here page their they them your its our
one two into through called known used using example because some other each would about
throughout across between above against around below after before another including during within
का की के और में पर से को है हैं एक या लिए यह जो तथा जाता जाती होता होती नहीं""".split())


def terms(text):
    return [w for w in WORD.findall(text) if 2<=len(w)<=50 and w.casefold() not in STOP
            and (len(w)>=4 or w.isupper() or w.isdigit() or any('\u0900'<=c<='\u097f' for c in w))]


def passages(doc):
    seen,groups = set(),defaultdict(list)
    freq = Counter()
    for page in doc['pages']:
        lines = page['paragraphs']
        # Preserve short standalone headings separately from full sentences.
        text = '\n'.join(lines)
        text = re.sub(r'(?<=\w)-\n(?=[a-z])','',text)
        text = re.sub(r'(?<![.?!।:])\n(?=[a-z])',' ',text)
        for raw in re.split(r'(?<=[.?!।])\s+|\n|[•▪]',text):
            line = ' '.join(raw.split()).strip(' -\t')
            if not 18<=len(line)<=450 or len(line.split())<3 or line.casefold() in seen:
                continue
            words = list(dict.fromkeys(terms(line)))
            if len(words)<2 or line.startswith(('http:','https:')) or '....' in line:
                continue
            seen.add(line.casefold())
            freq.update(w.casefold() for w in words)
            groups[page['pageNumber']].append((line,words))
    def importance(pair):
        line,words = pair
        definition = bool(re.search(r'\b(?:is|means|refers to|defined as|are|uses|consists of)\b| है| हैं',line,re.I))
        return (definition,30<=len(line)<=220,sum(freq[w.casefold()] for w in words[:6]))
    for group in groups.values():
        group.sort(key=importance,reverse=True)
    # Sample across the document, including the last page in long books.
    pages = list(groups)
    if len(pages)>30:
        pages = [pages[round(i*(len(pages)-1)/29)] for i in range(30)]
    result,used = [],set()
    for row in zip_longest(*(groups[p] for p in pages)):
        for number,pair in zip(pages,row):
            if not pair:
                continue
            line,words = pair
            first = re.match(r'^(.{2,50}?)\s+(?:is|means|refers to|are|:|—)\s+',line,re.I)
            term = max(words,key=lambda w:(w.casefold() not in used, bool(first and w in first[1]),
                                         w==words[0] and line[0].isupper(),freq[w.casefold()],w.isupper(),len(w)))
            used.add(term.casefold())
            blank = re.sub(r'(?<![\w\u0900-\u097f])'+re.escape(term)+r'(?![\w\u0900-\u097f])','____',line,flags=re.I)
            if blank!=line:
                result.append(dict(page=number,line=line,term=term,blank=blank))
            if len(result)>=90:
                return result
    return result


def describe(doc):
    facts = passages(doc)
    doc['sourceMode']='extractive'
    doc['brief']=revision.build(facts,terms)
    doc['summary']='\n\n'.join(f"p. {f['page']} · {f['point']}" for f in doc['brief']['items']) or (
        'Too little readable text for practice. Try a PDF with complete sentences.')
    concepts = {}
    for f in facts:
        concepts.setdefault(f['term'].casefold(),dict(term=f['term'],definition=f"p. {f['page']} · {f['line']}"))
    doc['keyConcepts']=list(concepts.values())[:20]
    doc['practiceCount']=len(facts)
    if facts:
        doc['warmup']=dict(prompt=facts[0]['blank'],page=facts[0]['page'])
    return doc


def upload(s,raw,name):
    documents.validate(raw,name)
    digest=hashlib.sha256(raw).hexdigest()
    existing=s.rows('documents','fingerprint=:d',d=digest)
    if existing:
        doc=existing[0]
        if doc.get('status')=='ready' and 'figures' not in doc:
            parsed=pdf_reader.parse(raw,name)
            doc['figures']=parsed.get('figures',[])
            doc['brief']=revision.build(passages(doc),terms)
            s.sql('UPDATE documents SET data=:data WHERE owner=:owner AND id=:id',
                  data=json.dumps(doc),id=doc['id'])
        return doc
    doc=describe(pdf_reader.parse(raw,name))
    doc['subjectId']='pdf'
    inserted=s.sql('''INSERT INTO documents(owner,id,data,status,fingerprint)
        VALUES(:owner,:id,:data,'ready',:digest) ON CONFLICT(owner,fingerprint) DO NOTHING''',
        id=doc['id'],data=json.dumps(doc),digest=digest)
    if not inserted.rowcount:
        return s.rows('documents','fingerprint=:d',d=digest)[0]
    study.ensure_pdf_subject(s)
    documents.index(s,doc)
    return doc


def source(s,key):
    require(isinstance(key,str) and 0<len(key)<=100,'Choose a PDF')
    doc=s.get('documents',key)
    require(doc['status']=='ready','Wait for PDF processing',409)
    facts=passages(doc)
    require(facts,'No usable sentences. Try a searchable PDF with more text.')
    return doc,facts


def warmup(s,body):
    doc,facts=source(s,body.get('documentId'))
    value=body.get('answer')
    require(isinstance(value,str) and 0<len(value.strip())<=100,'Enter a word first.')
    fact=facts[0]
    # Keep previously saved prompts gradeable when keyword selection changes.
    saved=doc.get('warmup')
    if saved and saved['prompt']!=fact['blank']:
        pattern=re.escape(saved['prompt']).replace('____',r'(.+?)',1).replace('____',r'\1')
        for candidate in facts:
            match=re.fullmatch(pattern,candidate['line'],re.I)
            if candidate['page']==saved['page'] and match and match.groups():
                fact=dict(candidate,term=match[1])
                break
        else:
            require(False,'Practice passage changed. Start a new quiz.',409)
    return dict(correct=value.strip().casefold()==fact['term'].casefold(),
                word=fact['term'],page=fact['page'],line=fact['line'])


def material(s,key,kind):
    doc,facts=source(s,key)
    require(kind in ('cards','map','notes','plan'))
    if kind=='cards':
        return dict(cards=[dict(front=f"p. {f['page']} · {f['blank']}",
                                back=f"{f['term']}\n\n{f['line']} (p. {f['page']})") for f in facts[:20]])
    if kind=='map':
        return dict(branches=[dict(label=c['term'],note=c['definition']) for c in describe(doc)['keyConcepts'][:6]])
    if kind=='plan':
        titles=dict.fromkeys(f"Review {f['term']} · p. {f['page']} · {doc['title']}"[:245] for f in facts)
        return dict(tasks=[dict(title=t) for t in list(titles)[:5]])
    brief=revision.build(facts,terms)
    return dict(content=revision.markdown(brief),brief=brief)


def quiz(s,body):
    doc,facts=source(s,body.get('documentId'))
    kind=body.get('kind','choice')
    require(kind in ('choice','short','boolean'),'Unsupported question format')
    vocabulary={}
    for f in facts:
        for word in terms(f['line']):
            vocabulary.setdefault(word.casefold(),word)
    difficulty=body.get('difficulty','all')
    require(difficulty in ('all','foundational','intermediate','exam'))
    questions=[]
    rng=random.SystemRandom()
    for f in facts:
        page,line,term=f['page'],f['line'],f['term']
        q=dict(sourcePage=page,topic=doc['title'][:200],subjectId='pdf',kind=kind,
               difficulty=difficulty,question=f"Complete the passage (p. {page}) · {f['blank']}",
               explanation=f"p. {page} · {line}",options=[])
        if kind=='short':
            q['answer']=term
        elif kind=='boolean':
            truth=rng.choice([True,False])
            if not truth and not any(k not in line.casefold() for k in vocabulary):
                truth=True
            q['question']=f"Page {page} · Is “{term}” the missing word in this passage?\n{f['blank']}"
            if not truth:
                others=[v for k,v in vocabulary.items() if k not in line.casefold()]
                if not others:
                    continue
                alt=rng.choice(others)
                page_text=' '.join(doc['pages'][page-1]['paragraphs']).casefold()
                if f['blank'].replace('____',alt).casefold() in page_text:
                    continue
                q['question']=f"Page {page} · Is “{alt}” the missing word in this passage?\n{f['blank']}"
            q.update(options=['True','False'],correctIndex=0 if truth else 1)
        else:
            others=[v for k,v in vocabulary.items() if k!=term.casefold() and k not in f['blank'].casefold()]
            if not others:
                continue
            rng.shuffle(others)
            if difficulty=='exam':
                others.sort(key=lambda w:abs(len(w)-len(term)))
            n={'foundational':1,'intermediate':2}.get(difficulty,3)
            choices=[term]+others[:n]
            rng.shuffle(choices)
            q.update(options=choices,correctIndex=choices.index(term))
        questions.append(q)
    require(questions,'Not enough distinct text for this format. Try short answer.')
    return study.start(s,{**body,'topic':doc['title'][:200],'difficulty':difficulty},questions)
