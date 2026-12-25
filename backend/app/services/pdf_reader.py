"""Parse one local upload in a short-lived interpreter with a minimal environment."""
import json
import os
from pathlib import Path
import subprocess
import sys
from threading import BoundedSemaphore

if __name__ == '__main__':
    sys.path.insert(0,str(Path(__file__).resolve().parents[2]))

from app.database.store import Problem, require
from app.services import documents

slots = BoundedSemaphore(2)


def parse(raw,name):
    documents.validate(raw,name)
    env = {k:os.environ[k] for k in ('SYSTEMROOT','WINDIR','TEMP','TMP','LANG') if k in os.environ}
    require(slots.acquire(blocking=False),'Two PDFs are already processing. Please retry.',429)
    try:
        result = subprocess.run([sys.executable,'-I','-B',str(Path(__file__).resolve())],
                                input=json.dumps(name).encode()+b'\n'+raw,
                                stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                                timeout=20,env=env,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        require(result.returncode==0,'Unreadable PDF')
        response = json.loads(result.stdout)
        if 'error' in response:
            raise Problem(422,response['error'])
        return response['document']
    except subprocess.TimeoutExpired:
        raise Problem(422,'PDF took too long to read. Try fewer pages.') from None
    except (KeyError,ValueError):
        raise Problem(422,'Unreadable PDF') from None
    finally:
        slots.release()


if __name__=='__main__':
    name=json.loads(sys.stdin.buffer.readline(4096))
    try:
        from app.services import pdf_study, revision
        raw=sys.stdin.buffer.read(documents.LIMIT+1)
        doc=documents.extract(raw,name)
        brief=revision.build(pdf_study.passages(doc),pdf_study.terms)
        try:
            doc['figures']=revision.illustrations(raw,[item['page'] for item in brief['items']])
        except (ValueError,RuntimeError,OverflowError,ZeroDivisionError):
            doc['figures']=[]
        response={'document':doc}
    except Problem as exc:
        response={'error':str(exc)}
    sys.stdout.buffer.write(json.dumps(response).encode())
