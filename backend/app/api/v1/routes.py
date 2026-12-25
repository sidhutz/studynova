from app.database.schema import TABLES
from app.database.store import require, Problem
from app.services import workspace, study, documents, pdf_study


def dispatch(s, method, path, body):
    route = method+' '+path
    if route=='GET /workspace':
        return workspace.load(s)
    if route=='PUT /workspace':
        return workspace.save(s,body)
    if route.startswith('GET /notes/') and path.endswith('/versions'):
        return workspace.versions(s,path.split('/')[2])
    if route=='GET /documents':
        return s.rows('documents')
    if route.startswith('DELETE /documents/'):
        key = path.split('/')[-1]
        s.get('documents',key)
        s.sql("DELETE FROM documents WHERE owner=:owner AND id=:id",id=key)
        return dict(deleted=True)
    if route=='POST /documents/warmup':
        return pdf_study.warmup(s,body)
    if route=='POST /documents/search':
        require(isinstance(body.get('query'),str))
        return documents.search(s,body['query'],body.get('documentId'))
    if route.startswith('GET /attempts/'):
        return study.review(s,path.split('/')[-1])
    if method=='POST' and path in ('/generate/cards','/generate/map','/generate/notes','/generate/plan'):
        return pdf_study.material(s,body.get('documentId'),path.split('/')[-1])
    if route=='POST /quizzes':
        if body.get('documentId') is not None:
            return pdf_study.quiz(s,body)
        return study.start(s,body)
    if route.startswith('POST /quizzes/') and path.endswith('/submit'):
        return study.submit(s,path.split('/')[2],body)
    if route=='POST /sessions':
        minutes = body.get('minutes')
        subject = body.get('subjectId')
        require(type(minutes) is int and 1<=minutes<=180 and subject in study.SUBJECTS)
        if subject=='pdf':
            study.ensure_pdf_subject(s)
        s.put('study_sessions',dict(date=workspace.today(s).isoformat(),minutes=minutes,subjectId=subject),
              minutes=minutes,subject=subject)
        stats = workspace.load(s)['analytics']
        day = stats['weekly'][-1]
        key = 'goal-'+str(workspace.today(s))
        if day['hours']>=day['goal'] and not s.rows('notifications','id=:key',key=key) and (s.rows('preferences') or [{}])[0].get('notifications',True):
            s.put('notifications',dict(id=key,message='Daily study goal reached',seen=False))
        return stats
    if route=='GET /analytics':
        return workspace.load(s)['analytics']
    if route=='GET /users/export':
        return {t:s.rows(t) for t in TABLES if t not in ('quizzes','questions','audit_logs')}
    if route=='GET /notifications':
        return s.rows('notifications')
    if route=='POST /notifications/read':
        ids = body.get('ids')
        require(isinstance(ids,list) and 0<len(ids)<=50 and
                all(isinstance(key,str) and 0<len(key)<=128 for key in ids))
        items = [s.get('notifications',key) for key in dict.fromkeys(ids)]
        for item in items:
            if not item['seen']:
                item['seen'] = True
                s.put('notifications',item,seen=1)
        return dict(ids=[item['id'] for item in items])
    if route.startswith('PATCH /notifications/'):
        item = s.get('notifications',path.split('/')[-1])
        item['seen'] = True
        s.put('notifications',item,seen=1)
        return item
    if route=='POST /chat':
        raise Problem(503,'Gemini is disabled in local mode')
    raise Problem(404,'Unknown endpoint')
