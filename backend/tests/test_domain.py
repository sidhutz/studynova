import json
import unittest
from datetime import date
from unittest.mock import Mock,patch
from threading import Thread
from http.client import HTTPConnection
import pymupdf
import local
from app.database.store import Store,Problem
from app.api.v1.routes import dispatch
from app.services import documents,study,workspace
from app.integrations.ai import tutor,Gemini


def pdf():
    with pymupdf.open() as d:
        d.new_page().insert_text((40,50),'Operating systems use paging.')
        d.new_page().insert_text((40,50),'Transactions require isolation.')
        return d.tobytes()


class StudyTests(unittest.TestCase):
    def setUp(self):
        self.s=self.enterContext(local.local(':memory:'))
        self.s.sql("INSERT INTO users(id) VALUES('other')")
        self.other=Store(self.s.conn,'other')
        self.other.seed()
        self.data=workspace.load(self.s)

    def test_notes_and_conflict(self):
        d=self.data
        d['notes']=[dict(id='n',title='hello',content='v1',folder='Core',subjectId='os',tags=[],pinned=False,updatedAt='now')]
        workspace.save(self.s,d)
        with self.assertRaises(Problem) as result:
            workspace.save(self.s,d)
        self.assertEqual(result.exception.status,409)
        d=workspace.load(self.s)
        d['notes'][0]['content']='v2'
        workspace.save(self.s,d)
        self.assertEqual(self.s.rows('note_versions')[0]['snapshot']['content'],'v1')
        self.assertFalse(workspace.load(self.other)['notes'])
        self.assertEqual(dispatch(self.s,'GET','/notes/n/versions',{})[0]['snapshot']['content'],'v1')
        with self.assertRaises(Problem):
            dispatch(self.other,'GET','/notes/n/versions',{})
        d=workspace.load(self.s)
        d['notes']=[]
        workspace.save(self.s,d)
        self.assertFalse(self.s.rows('notes'))

    def test_planner_analytics(self):
        self.data['tasks']=[dict(id='task',title='Read',day='Wed',timeSlot='13:00',durationMin=45,
                                 type='practice',subjectId='os',priority='medium',completed=False)]
        workspace.save(self.s,self.data)
        d=workspace.load(self.s)
        d['tasks'][0].update(day='Fri',completed=True)
        workspace.save(self.s,d)
        self.assertTrue(self.s.get('tasks','task')['completed'])
        stats=dispatch(self.s,'POST','/sessions',dict(minutes=30,subjectId='os'))
        self.assertEqual(stats['weekly'][-1]['hours'],0.5)
        self.assertEqual(stats['streak'],1)
        self.assertEqual(workspace.load(self.other)['analytics']['streak'],0)

    def test_weighted_quiz_progress(self):
        for count in [1,3]:
            quiz = study.start(self.s,dict(topic='All Topics',difficulty='all',count=count,timed=False))
            first = quiz['questions'][0]['id']
            answer = self.s.get('questions',first)['correctIndex']
            result = study.submit(self.s,quiz['id'],dict(answers={first:answer}))
        self.assertEqual(result['analytics']['monthly'][-1]['accuracy'],50)

    def test_spaced_repetition(self):
        self.data['flashcards']=[dict(id='f',deckId='deck_os',front='a',back='b',reps=999)]
        self.data['reviews']={'f':[3,3]}
        card=workspace.save(self.s,self.data)['flashcards'][0]
        self.assertEqual(card['intervalDays'],6)
        self.assertEqual(len(self.s.rows('reviews')),2)
        self.assertEqual(study.schedule(card,1,date.today())['reps'],0)

    def test_conversations(self):
        self.data['conversations']=[dict(id='c',title='x',subjectId='os',messages=[
            dict(id='m',timestamp='now',role='user',content='hi')])]
        workspace.save(self.s,self.data)
        self.assertEqual(workspace.load(self.s)['conversations'],self.data['conversations'])

    def test_duplicate_message_rejected(self):
        msg=dict(id='same',timestamp='now',role='user',content='hi')
        self.data['conversations']=[dict(id=k,title=k,subjectId='os',messages=[msg]) for k in ['a','b']]
        with self.assertRaisesRegex(Problem,'Duplicate message'):
            workspace.save(self.s,self.data)

    def test_quiz(self):
        data=study.start(self.s,dict(topic='All Topics',difficulty='all',count=2,timed=False))
        q=data['questions'][0]
        self.assertNotIn('correctIndex',q)
        self.assertNotIn('explanation',q)
        body=dict(answers={q['id']:self.s.get('questions',q['id'])['correctIndex']},score=99)
        with self.assertRaises(Problem):
            study.submit(self.other,data['id'],body)
        result=study.submit(self.s,data['id'],body)
        self.assertEqual(result['attempt']['score'],1)
        path = '/attempts/'+result['attempt']['id']
        saved = dispatch(self.s,'GET',path,{})
        self.assertEqual(saved['answers'],body['answers'])
        self.assertEqual(saved['questions'],result['questions'])
        with self.assertRaises(Problem) as err:
            dispatch(self.other,'GET',path,{})
        self.assertEqual(err.exception.status,404)
        with self.assertRaises(Problem):
            study.submit(self.s,data['id'],body)

    def test_short_answer(self):
        q=dict(kind='short',answer='Kernel',options=[],subjectId='os',question='Core of an OS?')
        data=study.start(self.s,dict(topic='OS',difficulty='exam',count=1,timed=False),[q])
        public=data['questions'][0]
        self.assertNotIn('answer',public)
        result=study.submit(self.s,data['id'],dict(answers={public['id']:'  kernel '}))
        self.assertTrue(result['questions'][0]['correct'])
        self.assertEqual(workspace.load(self.s)['analytics']['bySubject']['os']['correct'],1)

    def test_stale_account(self):
        with self.assertRaises(Problem):
            workspace.save(self.other,self.data)
        self.assertEqual(workspace.load(self.other)['revision'],0)

    def test_invalid_tree(self):
        self.data['mindMapNodes'][0]['parentId']='mm_root'
        with self.assertRaises(Problem):
            workspace.save(self.s,self.data)

    def test_pdf(self):
        doc=documents.index(self.s,documents.extract(pdf(),'course.pdf'))
        self.assertEqual(documents.search(self.s,'isolation',doc['id'])[0]['page'],2)
        self.assertEqual(documents.search(self.other,'isolation'),[])
        with self.assertRaises(Problem):
            dispatch(self.other,'DELETE','/documents/'+doc['id'],{})
        dispatch(self.s,'DELETE','/documents/'+doc['id'],{})
        self.assertFalse(self.s.rows('chunks'))

    def test_invalid(self):
        for raw,name in [(b'bad','x.pdf'),(pdf(),'x.exe'),(bytes(documents.LIMIT+1),'x.pdf')]:
            with self.assertRaises(Problem):
                documents.validate(raw,name)
        with self.assertRaises(Problem):
            dispatch(self.s,'POST','/sessions',dict(minutes=-1,subjectId='os'))

    def test_provider(self):
        mock=Mock()
        mock.stream.return_value=iter(['one','two'])
        body=dict(text='math',mode='simple',lang='hi')
        self.assertEqual(''.join(tutor(self.s,body,mock)),'onetwo')
        mock.stream.side_effect=Problem(502,'unavailable')
        with self.assertRaises(Problem):
            list(tutor(self.s,body,mock))
        with patch.dict('os.environ',{},clear=True),self.assertRaises(Problem):
            Gemini()


class SecurityTests(unittest.TestCase):
    def test_origin(self):
        from app.services.security import check_origin
        headers = {'origin':'http://127.0.0.1:5174','x-studynova':'1'}
        check_origin(headers,headers['origin'])
        for bad in [{},dict(headers,origin='null'),{'origin':headers['origin']}]:
            with self.assertRaises(Problem):
                check_origin(bad,headers['origin'])

    def test_session_binding(self):
        from app.services.security import check_account
        check_account('one','one')
        with self.assertRaises(Problem) as failure:
            check_account('two','one')
        self.assertEqual(failure.exception.status,409)

    def test_cookie_configuration(self):
        from app.services.security import secure_cookie
        self.assertFalse(secure_cookie('http://127.0.0.1:5173','false'))
        self.assertTrue(secure_cookie('https://app.invalid','true'))
        for value in ['false','','typo']:
            with self.assertRaises(ValueError):
                secure_cookie('https://app.invalid',value)

    def test_rate_policy(self):
        from app.services.security import rate_limit
        redis=Mock()
        pipe=redis.pipeline.return_value
        pipe.incr.return_value.expire.return_value.execute.side_effect=[(5,True),(6,True)]
        rate_limit(redis,'account',5,60,90)
        pipe.incr.assert_called_once_with('account:1')
        with self.assertRaises(Problem) as err:
            rate_limit(redis,'account',5,60,90)
        self.assertEqual(err.exception.status,429)


class LocalHTTP(unittest.TestCase):
    def test_loopback(self):
        with patch.object(local,'DB',':memory:'),local.HTTPServer(('127.0.0.1',0),local.Handler) as server:
            thread=Thread(target=server.serve_forever,daemon=True)
            thread.start()
            try:
                headers={'Host':'127.0.0.1:8000','X-StudyNova':'1'}
                def call(method,path,data=None):
                    with __import__('contextlib').closing(HTTPConnection(*server.server_address,timeout=4)) as conn:
                        conn.request(method,'/api/v1'+path,data,headers)
                        r=conn.getresponse()
                        return r.status,json.loads(r.read())
                status,state=call('GET','/workspace')
                self.assertEqual(status,200)
                self.assertEqual(call('PUT','/workspace',json.dumps(state))[0],403)
                headers['Origin']='http://127.0.0.1:5174'
                self.assertEqual(call('PUT','/workspace',json.dumps(state))[0],200)
                self.assertEqual(call('POST','/chat','{}')[0],503)
                headers['Content-Type']='application/pdf'
                self.assertEqual(call('POST','/documents?name=t.pdf',pdf())[1]['pageCount'],2)
            finally:
                server.shutdown()
                thread.join()
