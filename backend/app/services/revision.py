"""Bounded revision sheets. Library examples are never attributed to the PDF."""
import base64
import re
from collections import Counter

EXAMPLES = [
    (r'photosynthesis|chlorophyll|प्रकाश संश्लेषण', 'A plant on a sunny windowsill uses light to make sugars. A similar plant in a dark cupboard cannot do this in darkness.'),
    (r'roots|xylem', 'After you water a pot, roots absorb water and xylem carries it up to the leaves.'),
    (r'friction|घर्षण', 'When you brake on a bicycle, friction between the pads and the wheel slows it down.'),
    (r'inertia|जड़त्व', 'When a bus stops suddenly, your body keeps moving forward until the seat belt slows you.'),
    (r'gravity|gravitation|गुरुत्वाकर्षण', 'Drop a ball and it accelerates toward the ground because Earth attracts it.'),
    (r'evaporation|वाष्पीकरण', 'Wet clothes dry as water escapes into the air, even below boiling point.'),
    (r'osmosis', 'A raisin swells in water as water crosses its skin into the more concentrated interior.'),
    (r'probability|प्रायिकता', 'A fair six-sided die has three even faces, so the chance of rolling an even number is 3/6.'),
    (r'derivative|differentiation of', 'A speedometer shows how quickly distance travelled is changing at that instant.'),
    (r'binary search', 'To find a name in a sorted directory, check the middle entry and discard the half that cannot contain it.'),
    (r'queue|fifo', 'At a single ticket counter, the first person to join the line is served first.'),
    (r'stack|lifo', 'In a pile of plates, the last plate placed on top is usually the first one removed.'),
    (r'primary key', 'Two students can share a name. A unique roll number identifies each row in the class register.'),
    (r'deadlock', 'One process holds a file and waits for a printer while another holds the printer and waits for that file.'),
    (r'cache|caching', 'A browser saves a copy of a logo so it can display it again without another download.'),
    (r'dns|domain name system', 'When you type a website name, a DNS lookup helps your browser find the server address.'),
    (r'inflation|मुद्रास्फीति', 'If the same weekly grocery basket rises from 500 to 550 rupees, that basket costs 10% more.'),
    (r'opportunity cost', 'If you spend your only free hour practising piano, the value of your best alternative use of that hour is the opportunity cost.'),
]
MARKER = re.compile(r'\b(?:for example|for instance|real[- ]life example|example\s*:)|उदाहरण|मिसाल', re.I)
PRIORITY = re.compile(r'\b(?:is defined as|refers to|means|is|are|causes|requires|produces|results in|because|prevents|enables|regulates?|absorbs?|formula|law of)\b| कहलात| होता| कारण| है', re.I)


def illustrations(raw, pages):
    """Rasterise small image regions only, inside the isolated reader."""
    import pymupdf
    figures = []
    with pymupdf.open(stream=raw,filetype='pdf') as pdf:
        for number in dict.fromkeys(pages):
            page = pdf[number-1]
            if page.rotation or page.rect.is_empty:
                continue
            for image in sorted(page.get_image_info(),key=lambda x:x['width']*x['height'],reverse=True):
                clip = pymupdf.Rect(image['bbox']) & page.rect
                if not (0.035 < clip.get_area()/page.rect.get_area() < 0.8 and
                        0.4 < clip.width/clip.height < 4 and image['width']*image['height']<=8000000):
                    continue
                scale = min(480/clip.width,300/clip.height)
                data = page.get_pixmap(matrix=pymupdf.Matrix(scale,scale),clip=clip,annots=False).tobytes('jpeg',jpg_quality=75)
                if len(data)<=48000:
                    figures.append(dict(page=number,jpeg=base64.b64encode(data).decode('ascii')))
                    break
            if len(figures)>=2:
                break
    return figures


def build(facts, terms):
    candidates = [f for f in facts if not MARKER.search(f['line']) and not re.match(
        r'^(?:chapter \d+|table of contents|copyright|all rights reserved|in this (?:chapter|section)|learning objectives|references\b)',f['line'],re.I)]
    candidates = candidates or facts
    vocab = [set(t.casefold() for t in terms(f['line'])) for f in candidates]
    counts = Counter(t for words in vocab for t in words)
    chosen, covered, pages = [], set(), set()
    limit = min(5, (len(candidates)+1)//2 if len(candidates)>2 else len(candidates))
    while len(chosen)<limit:
        def score(i):
            f, words = candidates[i], vocab[i]
            return (4*bool(PRIORITY.search(f['line'])) + 2*(f['page'] not in pages)
                    + sum(min(counts[t],4) for t in words-covered)/max(1,len(words))
                    - 3*len(words & covered)/max(1,len(words)) - len(f['line'])/200)
        eligible = [i for i,w in enumerate(vocab) if w-covered and len(w-covered)>=len(w)*0.35]
        if not eligible:
            break
        i = max(eligible,key=score)
        chosen.append(candidates[i])
        pages.add(candidates[i]['page'])
        covered.update(vocab[i])
    items = []
    for f in chosen:
        line = f['line']
        keywords = list(dict.fromkeys(terms(line)))
        item = dict(page=f['page'],point=line,topic=keywords[0],keywords=keywords[:4])
        items.append(item)
    for f in facts:
        if MARKER.search(f['line']) and f not in chosen and len(f['line'])<=260:
            return dict(items=items,example=dict(text=f['line'],label='PDF example',page=f['page']))
    for item in items:
        for pattern,text in EXAMPLES:
            match = re.search(r'(?<!\w)(?:'+pattern+r')(?!\w)',item['point'],re.I)
            if match:
                return dict(items=items,example=dict(text=text,label='Everyday example · '+match[0],page=None))
    return dict(items=items)


def markdown(brief):
    lines = ['# Quick revision']
    for item in brief['items']:
        lines.extend([f"## Page {item['page']}",'- '+item['point']])
    if example:=brief.get('example'):
        lines.extend(['## '+example['label']+(f" (p. {example['page']})" if example['page'] else ''),example['text']])
    return '\n\n'.join(lines)
