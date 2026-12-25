"""Rebuild the README illustration offline with Pillow and Windows Segoe UI."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from functools import lru_cache

OUT = Path(__file__).parent
NAVY = '#0c1329'
WHITE = '#f3f6ff'
MUTED = '#b4c2de'
nodes = [
    ('Upload PDF','React browser','#8bb5ff',40,130),
    ('Check file','Python API','#b29aff',402,130),
    ('Extract pages','PyMuPDF','#58daca',764,130),
    ('Save passages','SQLite','#58daca',764,347),
    ('Build quiz','Python API','#b29aff',402,347),
    ('Answer quiz','React browser','#8bb5ff',40,347),
]
steps = [
    'The browser sends the selected PDF to the local API.',
    'The API checks the file and passes it to an isolated reader.',
    'The reader returns page text and optional image previews for storage.',
    'When you request a quiz, the API reads the selected document.',
    'The browser receives questions. Correct answers stay on the server.',
    'Submit answers to the API for scoring and attempt history.',
]
@lru_cache(None)
def font(size,bold):
    return ImageFont.truetype('C:/Windows/Fonts/segoeui'+('b' if bold else '')+'.ttf',size)

def render(active=None,t=0):
    im=Image.new('RGB',(1060,610),NAVY)
    d=ImageDraw.Draw(im)
    def text(x,y,value,size=18,color=WHITE,bold=False):
        d.text((x,y),value,font=font(size,bold),fill=color,anchor='lm')
    for x in range(16,1060,24):
        for y in range(10,512,24):
            d.point((x,y),'#394463')
    text(40,39,'S T U D Y N O V A    /    L O C A L   M O D E',15,'#8bb5ff',True)
    text(38,82,'From a PDF to a practice quiz',34,WHITE,True)
    for i,(title,layer,color,x,y) in enumerate(nodes):
        selected=active==i
        d.rounded_rectangle((x,y,x+256,y+132),19,'#212e50' if selected else '#151f39',color if selected or active is None else '#384967',3 if selected else 1)
        d.rounded_rectangle((x+18,y+16,x+58,y+46),9,color)
        text(x+27,y+30,f'0{i+1}',16,NAVY,True)
        text(x+70,y+30,layer,17,color,True)
        text(x+18,y+87,title,26,WHITE,True)
    paths=[[(296,196),(402,196)],[(658,196),(764,196)],[(892,262),(892,347)],[(764,413),(658,413)],[(402,413),(296,413)],[(168,347),(168,305),(530,305),(530,347)]]
    for i,path in enumerate(paths):
        c=nodes[i][2] if active==i else '#7287ae'
        d.line(path,c,3)
        (a,b),(x,y)=path[-2:]
        u,v=(x>a)-(x<a),(y>b)-(y<b)
        d.polygon([(x,y),(x-11*u+6*v,y-11*v+6*u),(x-11*u-6*v,y-11*v-6*u)],c)
        if i==5:
            text(247,288,'Submit for scoring',15,MUTED,True)
        if active==i:
            dist=t*sum(abs(a-x)+abs(b-y) for (a,b),(x,y) in zip(path,path[1:]))
            for (a,b),(x,y) in zip(path,path[1:]):
                length=abs(a-x)+abs(b-y)
                if dist<=length:
                    px=a+(x-a)*dist/length
                    py=b+(y-b)*dist/length
                    for r,col in [(10,c),(5,WHITE)]:
                        d.ellipse((px-r,py-r,px+r,py+r),col)
                    break
                dist-=length
    d.rounded_rectangle((40,509,1020,586),15,'#192441')
    text(60,547,'FLOW' if active is None else f'{active+1} / 6',18,'#76ebd3',True)
    text(148,547,'Follow the numbered boxes. The final arrow returns answers to the API.' if active is None else steps[active],21)
    return im

if __name__=='__main__':
    base=render()
    base.save(OUT/'overview.png')
    palette=base.quantize(192)
    frames=[render(i,j/20).quantize(palette=palette,dither=Image.Dither.NONE) for i in range(6) for j in range(21)]
    frames[0].save(OUT/'journey.gif',save_all=True,append_images=frames[1:],loop=0,duration=([350]+[80]*19+[650])*6,optimize=False)

