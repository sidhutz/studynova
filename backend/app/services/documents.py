import re
import json
from app.database.store import require, Problem, uid

LIMIT = 8 * 1024 * 1024


def validate(raw, name):
    require(0 < len(raw) <= LIMIT, 'PDF exceeds 8 MiB', 413)
    require(isinstance(name,str) and not re.search(r'[\x00-\x1f/\\]',name) and name.lower().endswith('.pdf') and len(name)<=200 and raw.startswith(b'%PDF-')
            and b'%%EOF' in raw[-2048:], 'Expected a PDF',415)


def extract(raw, name):
    import pymupdf
    validate(raw,name)
    pages, size = [], 0
    try:
        with pymupdf.open(stream=raw,filetype='pdf') as pdf:
            require(not pdf.needs_pass and 0 < len(pdf)<=150 and not pdf.embfile_count(),
                    'Encrypted, oversized or embedded files unsupported')
            for i,page in enumerate(pdf,1):
                text = page.get_text('text',sort=True).replace('\x00','').strip()
                size += len(text)
                require(size<=500000,'Too much extracted text')
                pages.append(dict(pageNumber=i,heading=f'Page {i}',
                                  paragraphs=[p for p in text.splitlines() if p.strip()]))
            title = (pdf.metadata.get('title') or '').replace('\x00','').strip()[:200] or name
    except Problem:
        raise
    except Exception:
        raise Problem(422,'Unreadable PDF') from None
    require(size,'No searchable text. OCR required.')
    return dict(id=uid(),title=title,fileName=name,subjectId='os',pages=pages,
                pageCount=len(pages),size=f'{len(raw)//1024} KB',lastOpened='Uploaded',
                status='ready',summary='Text extracted. Ask a question to explore the PDF.',
                keyConcepts=[],outline=[dict(title=p['heading'],page=p['pageNumber']) for p in pages])


def chunks(doc):
    for page in doc['pages']:
        text = ' '.join(page['paragraphs'])
        while text:
            end = len(text) if len(text)<=1500 else text.rfind(' ',900,1500)
            if end<0:
                end = 1500
            yield dict(page=page['pageNumber'],text=text[:end])
            if end==len(text):
                break
            text = text[end-150:]


def index(s, doc, vectors=None):
    s.put('documents',doc,status='ready')
    parts = list(chunks(doc))
    require(len(parts)<=500,'Too many chunks')
    for i,part in enumerate(parts):
        key = s.put('chunks',part,document=doc['id'],page=part['page'],position_idx=i)
        if vectors is not None:
            vector = vectors[i]
            s.sql("INSERT INTO embeddings VALUES(:owner,:c,CAST(:v AS vector))",c=key,v=str(vector))
    return doc


def search(s, query, document=None, provider=None):
    if document:
        s.get('documents',document)
    condition = ' AND c.document=:doc' if document else ''
    if provider:
        rows = s.sql(f"""SELECT c.document,c.page,c.data, e.embedding <=> CAST(:v AS vector) AS distance
            FROM chunks c JOIN embeddings e ON e.owner=c.owner AND e.chunk=c.id
            WHERE c.owner=:owner {condition} ORDER BY distance LIMIT 5""",
            doc=document,v=str(provider.embed(query)))
        return [dict(document=d,page=p,text=json.loads(data)['text']) for d,p,data,dist in rows if dist<0.45]
    tokens = re.compile(r'[\w\u0900-\u097f]{2,}')
    terms = set(tokens.findall(query.casefold())) - {'the','what','are','is','of','to','and','how','in','है','क्या'}
    ranked = []
    for d,p,data in s.sql(f"SELECT c.document,c.page,c.data FROM chunks c WHERE c.owner=:owner {condition}",doc=document):
        text = json.loads(data)['text']
        score = len(terms.intersection(tokens.findall(text.casefold())))
        if score:
            ranked.append((score,dict(document=d,page=p,text=text)))
    return [item for _,item in sorted(ranked,key=lambda r:-r[0])[:5]]
