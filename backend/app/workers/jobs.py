import os
import json
from app.integrations.objects import storage, read_pdf, erase
from celery import Celery
from sqlalchemy import create_engine
from app.database.store import Store
from app.services import documents
from app.services.reminders import schedule
from app.integrations.ai import Gemini
from pydantic import BaseModel,Field

queue = Celery('study',broker=os.environ['REDIS_URL'])
queue.conf.update(worker_prefetch_multiplier=1, task_ignore_result=True,
                  beat_schedule={'delivery':{'task':'delivery','schedule':60},'reviews':{'task':'reminders','schedule':900}})
engine = create_engine(os.environ['DATABASE_URL'],pool_pre_ping=True,hide_parameters=True)


class Concept(BaseModel):
    term:str
    definition:str


class Summary(BaseModel):
    summary:str = Field(min_length=1,max_length=5000)
    keyConcepts:list[Concept] = Field(max_length=30)


@queue.task(soft_time_limit=540,time_limit=600)
def process(owner,key):
    with engine.begin() as conn:
        s = Store(conn,owner)
        if not s.sql("""UPDATE documents SET status='running',updated_at=CURRENT_TIMESTAMP WHERE owner=:owner
                     AND id=:id AND status='processing'""",id=key).rowcount:
            return
        item = s.get('documents',key)
        digest = s.sql('SELECT fingerprint FROM documents WHERE owner=:owner AND id=:id',id=key).scalar()
    try:
        raw = read_pdf(storage(),os.environ['S3_BUCKET'],owner,key,digest,documents.LIMIT)
        doc = documents.extract(raw,item['fileName'])
        doc['id'] = key
        provider = Gemini()
        parts = list(documents.chunks(doc))
        if len(parts)>100:
            raise ValueError('Embedding budget exceeded')
        sections = []
        for i in range(0,len(parts),20):
            sections.append(provider.generate('Summarize these pages for revision, retain page labels and extract core concepts. '+json.dumps(parts[i:i+20]),Summary))
        doc['summary'] = '\n\n'.join(section['summary'] for section in sections)
        doc['keyConcepts'] = [c for section in sections for c in section['keyConcepts']][:30]
        vectors = [provider.embed(part['text']) for part in parts]
        with engine.begin() as conn:
            s = Store(conn,owner)
            if not s.sql("SELECT id FROM documents WHERE owner=:owner AND id=:id AND status='running' FOR UPDATE",id=key).first():
                return
            documents.index(s,doc,vectors)
            notify(s,'Document ready: '+item['fileName'])
    except Exception:
        with engine.begin() as conn:
            s = Store(conn,owner)
            if s.sql("SELECT id FROM documents WHERE owner=:owner AND id=:key AND status='running' FOR UPDATE",key=key).first():
                item.update(status='error',summary='Processing failed. Check the PDF and provider configuration.')
                s.put('documents',item,status='error')
                notify(s,'Document processing failed')


def notify(s,message,key=None):
    if (s.rows('preferences') or [{}])[0].get('notifications',True):
        if key and s.rows('notifications','id=:key',key=key):
            return
        s.put('notifications',dict(message=message,seen=False,**({'id':key} if key else {})))


@queue.task(name='reminders')
def reminders():
    with engine.begin() as conn:
        conn.exec_driver_sql("DELETE FROM sessions WHERE until_ts < EXTRACT(EPOCH FROM now())")
        conn.exec_driver_sql("DELETE FROM google_flows WHERE expires < EXTRACT(EPOCH FROM now())")
        conn.exec_driver_sql("DELETE FROM challenges WHERE expires < EXTRACT(EPOCH FROM now())")
        conn.exec_driver_sql("DELETE FROM note_versions WHERE created_at < now()-interval '30 days'")
        for owner, in conn.exec_driver_sql("SELECT id FROM users"):
            s = Store(conn,owner)
            schedule(s)

@queue.task(name='delivery',soft_time_limit=110,time_limit=120)
def delivery():
    with engine.begin() as conn:
        pending = conn.exec_driver_sql("""SELECT owner,document FROM object_deletions
                                          ORDER BY queued LIMIT 20""").all()
        uploads = conn.exec_driver_sql("""UPDATE documents SET updated_at=now() WHERE (owner,id) IN
            (SELECT owner,id FROM documents WHERE status='processing'
             AND updated_at<now()-interval '5 minutes' ORDER BY updated_at LIMIT 20
             FOR UPDATE SKIP LOCKED) RETURNING owner,id""").all()
        # Workers have a ten-minute hard deadline. Surface interrupted jobs.
        for owner,key in conn.exec_driver_sql("""SELECT owner,id FROM documents WHERE status='running'
                AND updated_at<now()-interval '15 minutes' LIMIT 20 FOR UPDATE SKIP LOCKED""").all():
            s = Store(conn,owner)
            item = s.get('documents',key)
            item.update(status='error',summary='PDF processing timed out.')
            s.put('documents',item,status='error')
            notify(s,'Document processing timed out')
    for owner,key in uploads:
        process.delay(owner,key)
    if pending:
        client = storage()
        for owner,key in pending:
            try:
                with engine.begin() as conn:
                    erase(Store(conn,owner),client,os.environ['S3_BUCKET'],key)
            except Exception:
                with engine.begin() as conn:
                    Store(conn,owner).sql("""UPDATE object_deletions SET queued=now()
                        WHERE owner=:owner AND document=:key""",key=key)
