"""Optional integration suite. Never contacts Redis, mail, AI or a persistent DB."""
import importlib.util
import os
import unittest
from unittest.mock import patch

available=all(importlib.util.find_spec(name) for name in
              ('fastapi','sqlalchemy','argon2','redis','email_validator','httpx'))


@unittest.skipUnless(available,'FastAPI stack unavailable')
class ServerTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ,dict(GOOGLE_SIGN_IN_ENABLED='false',MAIL_FROM='test@example.org',SMTP_HOST='smtp.invalid',SMTP_USER='',SMTP_PASSWORD='',DATABASE_URL='sqlite://',WEB_ORIGIN='https://testserver',
                                                     REDIS_URL='redis://localhost:6379/0',COOKIE_SECURE='true')))
        from app import main
        from app.database.schema import statements
        from fastapi.testclient import TestClient
        from sqlalchemy import create_engine
        from sqlalchemy.pool import StaticPool
        db=create_engine('sqlite://',connect_args={'check_same_thread':False},poolclass=StaticPool)
        self.addCleanup(db.dispose)
        with db.begin() as conn:
            from app.database.identity import STATEMENTS as login
            from app.database.delivery import STATEMENTS as delivery
            for sql in (*statements(),*login,*delivery):
                conn.exec_driver_sql(sql)
        self.enterContext(patch.object(main.auth,'engine',db))
        self.cache=self.enterContext(patch.object(main,'cache'))
        self.cache.pipeline.return_value.incr.return_value.expire.return_value.execute.return_value=(1,True)
        self.mail=self.enterContext(patch.object(main.auth.smtplib,'SMTP_SSL'))
        self.client=self.enterContext(TestClient(main.app,base_url='https://testserver'))
        self.client.headers.update({'Origin':'https://testserver','X-StudyNova':'1'})
        self.base='/api/v1'

    def test_registration_rotation_logout(self):
        creds={'email':'student@example.org','password':__import__('secrets').token_urlsafe(20)}
        def post(action,body):
            return self.client.post(self.base+'/auth/'+action,json=body)
        self.assertEqual(post('register',creds).status_code,202)
        msg=self.mail.return_value.__enter__.return_value.send_message.call_args.args[0]
        self.assertEqual(post('verify',{'code':msg.get_content().strip().splitlines()[-1]}).status_code,200)
        self.assertEqual(post('login',creds).status_code,200)
        old=self.client.cookies['refresh']
        self.assertEqual(post('refresh',{}).status_code,200)
        self.assertNotEqual(self.client.cookies['refresh'],old)
        self.assertEqual(self.client.get(self.base+'/workspace').status_code,200)
        self.assertEqual(self.client.get(self.base+'/admin/count').status_code,403)
        self.assertEqual(post('logout',{}).status_code,200)
        self.assertEqual(self.client.get(self.base+'/workspace').status_code,401)

    def test_rate_and_origin(self):
        self.cache.pipeline.return_value.incr.return_value.expire.return_value.execute.return_value=(201,True)
        self.assertEqual(self.client.get(self.base+'/workspace').status_code,429)
        self.assertEqual(self.client.post(self.base+'/auth/login',json={},headers={'Origin':'https://example.org'}).status_code,403)

    def test_google_flow(self):
        import time
        from types import SimpleNamespace
        from urllib.parse import urlsplit,parse_qs
        from app import main
        url=self.base+'/auth/google/'
        self.assertEqual(self.client.post(url+'start',json={}).status_code,503)
        config=SimpleNamespace(client_id='fixture',callback='https://testserver'+url+'callback')
        with patch.object(main.google_login,'settings',config), patch.object(main.google_login.provider,'exchange') as exchange:
            start=self.client.post(url+'start',json={})
            self.assertEqual(start.status_code,200)
            params=parse_qs(urlsplit(start.json()['url']).query)
            now=int(time.time())
            exchange.return_value=dict(iss='https://accounts.google.com',sub='subject',aud='fixture',
                nonce=params['nonce'][0],email='student@example.org',email_verified=True,iat=now,exp=now+300)
            def callback():
                return self.client.get(url+'callback',params=dict(state=params['state'][0],code='fixture'),follow_redirects=False)
            self.assertEqual(callback().headers['location'],'/#google=signed-in')
            self.assertEqual(self.client.get(self.base+'/workspace').status_code,200)
            self.assertEqual(self.client.get(self.base+'/users/methods').json(),
                             dict(password=False,google=True,googleEnabled=True))
            self.assertEqual(callback().headers['location'],'/#google=failed')
            exchange.assert_called_once()
            self.assertTrue(self.client.get(self.base+'/workspace').json()['profileRequired'])
            profile=dict(name='Example',program='',defaultLang='hi',timeZone='UTC',offsetMinutes=0)
            self.assertEqual(self.client.post(self.base+'/users/profile',json=profile).status_code,201)
            self.assertEqual(self.client.post(self.base+'/users/profile',json=profile).status_code,409)
            self.assertFalse(self.client.get(self.base+'/workspace').json()['profileRequired'])

    def test_authenticated_local_pdf_to_quiz_and_materials(self):
        import pymupdf
        from app import main
        from app.database.store import Store
        from app.services.sessions import create
        import time
        with main.auth.engine.begin() as conn:
            s=Store(conn,'student')
            s.sql("INSERT INTO users(id) VALUES(:owner)")
            s.seed()
            create(s,'test-session','fixture',int(time.time()))
        self.client.cookies.set('access','test-session')
        self.enterContext(patch.object(main.app.state,'local_pdf',True,create=True))
        ai=self.enterContext(patch.object(main,'Gemini',side_effect=AssertionError('External AI')))
        storage=self.enterContext(patch.object(main,'storage',side_effect=AssertionError('Cloud storage')))
        with pymupdf.open() as pdf:
            pdf.new_page().insert_text((30,60),'Gravity attracts objects toward Earth.')
            pdf.new_page().insert_text((30,60),'Friction opposes motion between surfaces.')
            raw=pdf.tobytes()
        upload=self.client.post(self.base+'/documents?name=forces.pdf',content=raw,headers={'Content-Type':'application/pdf'})
        self.assertIn(upload.status_code,(200,202))
        doc=upload.json()
        self.assertEqual(doc['status'],'ready')
        self.assertEqual(doc['practiceCount'],2)
        source={'documentId':doc['id']}
        for kind in ('notes','map','plan','cards'):
            result=self.client.post(self.base+'/generate/'+kind,json=source)
            self.assertEqual(result.status_code,200)
            self.assertNotEqual(result.json(),{})
        rows=self.client.post(self.base+'/documents/search',json=dict(**source,query='Friction')).json()
        self.assertEqual([r['page'] for r in rows],[2])
        quiz=self.client.post(self.base+'/quizzes',json=dict(**source,count=5,timed=False,topic='All Topics',kind='short',difficulty='all')).json()
        self.assertEqual(len(quiz['questions']),2)
        self.assertNotIn('answer',quiz['questions'][0])
        result=self.client.post(self.base+'/quizzes/'+quiz['id']+'/submit',json={'answers':{}}).json()
        self.assertEqual(result['attempt']['score'],0)
        self.assertEqual(result['attempt']['topic'],'forces.pdf')
        self.assertIn('p. ',result['questions'][0]['explanation'])
        self.assertEqual(self.client.delete(self.base+'/documents/'+doc['id']).status_code,200)
        self.assertEqual(self.client.post(self.base+'/generate/cards',json=source).status_code,404)
        ai.assert_not_called()
        storage.assert_not_called()
