import json
import hashlib
import logging
import os
import time
from typing import Literal
from fastapi import FastAPI, Depends, Request, Response, Body, Query
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse,StreamingResponse
from pydantic import BaseModel,Field,model_validator
from redis import Redis
from app.database.store import Problem, require, uid
from app.api.v1 import auth, google_login
from app.api.v1.routes import dispatch
from app.services import documents,study,workspace,security,pdf_study
from app.integrations.ai import Gemini,tutor
from app.integrations.objects import storage,object_key,enqueue_delete

app = FastAPI(title='StudyNova',version='1.0')
prefix = '/api/v1'
app.include_router(auth.router,prefix=prefix)
app.include_router(google_login.router,prefix=prefix)
cache = Redis.from_url(os.environ['REDIS_URL'],socket_timeout=3)
origin = os.environ['WEB_ORIGIN']
current = auth.current


def limit(key,amount,seconds):
    security.rate_limit(cache,key,amount,seconds,time.time())


@app.middleware('http')
async def request_security(request:Request,call_next):
    from starlette.concurrency import run_in_threadpool
    try:
        if request.method not in ('GET','HEAD','OPTIONS'):
            security.check_origin(request.headers,origin)
            length = request.headers.get('content-length','0' if request.method=='DELETE' else '')
            require(length.isdigit() and int(length)<=documents.LIMIT and 'transfer-encoding' not in request.headers,'Invalid request size',413)
        if request.url.path.startswith(prefix) and not request.url.path.startswith(prefix+'/health'):
            login = request.url.path.startswith(prefix+'/auth/')
            await run_in_threadpool(limit,f'ip:{login}:{request.client.host}',15 if login else 200,60)
        response = await call_next(request)
    except Problem as exc:
        response = JSONResponse({'detail':str(exc)},exc.status)
    except Exception:
        response = JSONResponse({'detail':'Service unavailable'},503)
    response.headers.update({'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY'})
    logging.getLogger('uvicorn.error').info(json.dumps(dict(method=request.method,status=response.status_code)))
    return response


@app.exception_handler(Problem)
async def problem(request,exc):
    return JSONResponse({'detail':str(exc)},exc.status)


@app.exception_handler(RequestValidationError)
async def invalid(request,exc):
    return JSONResponse({'detail':'Invalid input'},422)


@app.get(prefix+'/health')
def health():
    return {'mode':'server','googleSignIn':google_login.settings is not None}


@app.get(prefix+'/health/ready')
def ready(s=Depends(auth.db,scope='function')):
    s.sql('SELECT 1 FROM users LIMIT 1')
    for table in ('external_identities','google_flows','object_deletions'):
        s.sql(f'SELECT 1 FROM {table} LIMIT 1')
    cache.ping()
    return {'ready':True}


@app.get(prefix+'/analytics')
def statistics(s=Depends(current,scope='function')):
    latest = s.sql('SELECT revision FROM users WHERE id=:owner').scalar()
    key = f'stats:{s.owner}:{latest}:{workspace.today(s)}'
    cached = cache.get(key)
    if cached:
        return json.loads(cached)
    stats = dispatch(s,'GET','/analytics',{})
    cache.setex(key,30,json.dumps(stats))
    return stats


def endpoint(path,verb):
    def read(request:Request,s=Depends(current,scope='function')):
        return dispatch(s,verb,request.url.path[len(prefix):],{})
    def write(request:Request,body:dict=Body(...),s=Depends(current,scope='function')):
        return dispatch(s,verb,request.url.path[len(prefix):],body)
    app.add_api_route(prefix+path,read if verb in ('GET','DELETE') else write,
                      methods=[verb],name=verb+' '+path)


@app.get(prefix+'/workspace')
def load_workspace(s=Depends(current,scope='function')):
    data = workspace.load(s)
    data['profileRequired'] = not bool(s.rows('profiles'))
    return data


@app.post(prefix+'/users/profile',status_code=201)
def initial_profile(body:dict,s=Depends(current,scope='function')):
    return workspace.create_profile(s,body)


for path in ('/users/export','/notifications'):
    endpoint(path,'GET')
for path in ('/documents/search','/documents/warmup','/sessions','/notifications/read'):
    endpoint(path,'POST')
endpoint('/workspace','PUT')


@app.patch(prefix+'/notifications/{key}')
def seen(key:str,s=Depends(current,scope='function')):
    return dispatch(s,'PATCH','/notifications/'+key,{})


@app.get(prefix+'/documents')
def listing(s=Depends(current,scope='function')):
    return s.rows('documents')


@app.post(prefix+'/documents',status_code=202)
def upload(request:Request,name:str,raw:bytes=Body(media_type='application/pdf'),s=Depends(current,scope='function')):
    require(request.headers.get('content-type')=='application/pdf','Expected PDF',415)
    if getattr(app.state,'local_pdf',False):
        limit('localpdf:'+s.owner,10,60)
        return pdf_study.upload(s,raw,name)
    limit('pdf:'+s.owner,5,86400)
    documents.validate(raw,name)
    fingerprint = hashlib.sha256(raw).hexdigest()
    existing = s.rows('documents','fingerprint=:digest',digest=fingerprint)
    if existing:
        return existing[0]
    from app.workers.jobs import process
    require(os.getenv('GEMINI_EMBED_MODEL'),'Embedding model unavailable',503)
    Gemini()
    key = uid()
    doc = dict(id=key,title=name,fileName=name,subjectId='os',pageCount=0,size=f'{len(raw)//1024} KB',
               status='processing',lastOpened='Uploaded',outline=[],summary='Processing PDF...',keyConcepts=[],
               pages=[dict(pageNumber=0,heading='Processing',paragraphs=[])])
    inserted = s.sql('''INSERT INTO documents(owner,id,data,status,fingerprint)
        VALUES(:owner,:id,:data,'processing',:digest) ON CONFLICT(owner,fingerprint) DO NOTHING''',
        id=key,data=json.dumps(doc),digest=fingerprint)
    require(inserted.rowcount,'Upload already in progress',409)
    storage().put_object(Bucket=os.environ['S3_BUCKET'],Key=object_key(s.owner,key),Body=raw,ContentType='application/pdf')
    s.conn.commit()
    try:
        process.delay(s.owner,key)
    except Exception:
        # Beat retries unclaimed uploads after a broker outage.
        logging.getLogger('uvicorn.error').warning('PDF dispatch deferred')
    return doc


@app.delete(prefix+'/documents/{key}')
def delete(key:str,s=Depends(current,scope='function')):
    result = dispatch(s,'DELETE','/documents/'+key,{})
    if not getattr(app.state,'local_pdf',False):
        enqueue_delete(s,key)
    return result


@app.delete(prefix+'/users/me',status_code=204)
def remove(body:auth.Deletion,response:Response,s=Depends(current,scope='function')):
    limit('delete:'+s.owner,5,3600)
    auth.confirm_deletion(s,body)
    for doc in s.rows('documents'):
        delete(doc['id'],s)
    s.sql('DELETE FROM users WHERE id=:owner')
    for name in ('access','refresh'):
        response.delete_cookie(name,path='/api/v1')


def provider(s):
    limit('ai:'+s.owner,50,86400)
    limit('burst:'+s.owner,6,60)
    return Gemini()


@app.post(prefix+'/chat')
def chat(body:dict,s=Depends(current,scope='function')):
    ai = provider(s)
    output = tutor(s,body,ai)
    try:
        first = next(output)
    except Problem:
        raise
    except Exception:
        raise Problem(502,'AI service unavailable') from None
    def events():
        import itertools
        try:
            for text in itertools.chain([first],output):
                yield 'data: '+json.dumps(dict(text=text))+'\n\n'
            with auth.engine.begin() as conn:
                auth.Store(conn,s.owner).put('ai_usage',dict(model=ai.model,tokens=ai.tokens),tokens=ai.tokens)
            yield 'data: {"done":true}\n\n'
        except Exception:
            yield 'data: {"error":"Response interrupted"}\n\n'
    return StreamingResponse(events(),media_type='text/event-stream',headers={'X-Accel-Buffering':'no'})


class Question(BaseModel):
    kind:Literal['choice','boolean','short']
    answer:str|None=None
    question:str = Field(min_length=1,max_length=2000)
    subjectId:Literal['os','dbms','math','dsa','cn']
    topic:str
    difficulty:Literal['foundational','intermediate','exam']
    options:list[str] = Field(max_length=6)
    correctIndex:int|None = Field(default=None,ge=0)
    explanation:str = Field(min_length=1)

    @model_validator(mode='after')
    def valid(self):
        if self.kind=='short':
            if self.options or not self.answer or not self.answer.strip() or len(self.answer)>500:
                raise ValueError('Invalid short answer')
            return self
        if self.kind=='boolean' and set(self.options)!={'True','False'}:
            raise ValueError('Invalid boolean question')
        if len(self.options)<2 or self.correctIndex is None or self.correctIndex>=len(self.options) or len(set(self.options))!=len(self.options):
            raise ValueError('Invalid options')
        return self


class Quiz(BaseModel):
    questions:list[Question] = Field(min_length=1,max_length=30)


class QuizRequest(BaseModel):
    kind:Literal['choice','short','boolean']='choice'
    topic:str = Field(min_length=1,max_length=200)
    difficulty:Literal['all','foundational','intermediate','exam']
    count:int = Field(ge=1,le=30)
    timed:bool
    documentId:str|None=None


@app.post(prefix+'/quizzes')
def generate(body:QuizRequest,s=Depends(current,scope='function')):
    if body.documentId is not None:
        return pdf_study.quiz(s,body.model_dump())
    ai = provider(s)
    prompt = 'Generate only requested kind. For short use one exact word in answer, options=[], no correctIndex. For boolean use True and False. Otherwise use options and zero based correctIndex. '+body.model_dump_json()
    result = ai.generate(prompt,Quiz)['questions']
    require(len(result)==body.count and all(q['kind']==body.kind for q in result),'Unexpected question count',502)
    s.put('ai_usage',dict(tokens=ai.tokens),tokens=ai.tokens)
    return study.start(s,body.model_dump(),result)


@app.get(prefix+'/attempts/{key}')
def review_attempt(key:str,s=Depends(current,scope='function')):
    return study.review(s,key)


@app.post(prefix+'/quizzes/{key}/submit')
def grade(key:str,body:dict,s=Depends(current,scope='function')):
    return study.submit(s,key,body)


@app.get(prefix+'/notes/{key}/versions')
def note_history(key:str,s=Depends(current,scope='function')):
    return workspace.versions(s,key)


@app.get(prefix+'/notes')
def notes(q:str='',offset:int=Query(0,ge=0),limit:int=Query(30,ge=1,le=100),s=Depends(current,scope='function')):
    return [json.loads(r[0]) for r in s.sql("""SELECT data FROM notes WHERE owner=:owner
        AND lower(data) LIKE :q ORDER BY updated_at DESC,id LIMIT :n OFFSET :skip""",
        q='%'+q.lower()+'%',n=limit,skip=offset)]

class Material(BaseModel):
    topic:str = Field(default='PDF',min_length=1,max_length=200)
    documentId:str|None=None


class Pair(BaseModel):
    front:str = Field(min_length=1,max_length=500)
    back:str = Field(min_length=1,max_length=2000)


class Cards(BaseModel):
    cards:list[Pair] = Field(min_length=1,max_length=20)


class Branch(BaseModel):
    label:str = Field(min_length=1,max_length=80)
    note:str = Field(max_length=2000)


class MapDraft(BaseModel):
    branches:list[Branch] = Field(min_length=1,max_length=6)


@app.post(prefix+'/generate/{kind}')
def material(kind:Literal['cards','map','notes','plan'],body:Material,s=Depends(current,scope='function')):
    if body.documentId is not None:
        return pdf_study.material(s,body.documentId,kind)
    require(kind in ('cards','map'),'Select a PDF')
    ai = provider(s)
    prompt = 'Create study '+kind+' for '+body.topic
    result = ai.generate(prompt,Cards if kind=='cards' else MapDraft)
    s.put('ai_usage',dict(tokens=ai.tokens),tokens=ai.tokens)
    return result
