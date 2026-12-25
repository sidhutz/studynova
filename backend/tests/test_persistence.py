"""Disk-backed HTTP checks. No access to the normal workspace or external providers."""
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from http.client import HTTPConnection
from pathlib import Path
from threading import Thread
from unittest.mock import patch

import pymupdf
import local


class DiskTests(unittest.TestCase):
    def setUp(self):
        root = self.enterContext(tempfile.TemporaryDirectory(dir=Path(__file__).parent))
        self.file = Path(root) / 'test.sqlite3'
        self.start()
        self.addCleanup(self.stop)

    def start(self):
        class TestHandler(local.Handler):
            database = self.file

        self.server = local.HTTPServer(('127.0.0.1', 0), TestHandler)
        TestHandler.expected_host = '127.0.0.1:' + str(self.server.server_port)
        self.thread = Thread(target=self.server.serve_forever, args=(0.02,), daemon=True)
        self.thread.start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def request(self, method, path, data=None, expected=200):
        is_pdf = isinstance(data, bytes)
        body = data if is_pdf or data is None else json.dumps(data)
        headers = {'Origin': local.Handler.expected_origin, 'X-StudyNova': '1',
                   'Content-Type': 'application/pdf' if is_pdf else 'application/json'}
        with closing(HTTPConnection(*self.server.server_address, timeout=5)) as conn:
            conn.request(method, '/api/v1'+path, body, headers)
            response = conn.getresponse()
            result = json.loads(response.read())
            self.assertEqual(response.status, expected, result)
            self.assertEqual(response.getheader('Cache-Control'), 'no-store')
            return result

    def test_commit_conflict_and_rollback(self):
        data = self.request('GET','/workspace')
        data['profile']['name'] = 'SQLite student'
        data['notes'] = [dict(id='study',folder='Test',title='प्रकाश',content='First draft',
                              subjectId='os',tags=['test'],updatedAt='now',pinned=True)]
        result = self.request('PUT','/workspace',data)
        data['notes'][0]['content'] = 'Stale draft'
        self.request('PUT','/workspace',data,409)
        data.update(revision=result['revision'])
        data['profile']['name'] = 'Should roll back'
        data['mindMapNodes'][0]['parentId'] = 'invalid'
        self.request('PUT','/workspace',data,422)
        self.stop()
        self.start()
        restored = self.request('GET','/workspace')
        self.assertEqual(restored['revision'],result['revision'])
        self.assertEqual(restored['profile']['name'],'SQLite student')
        self.assertEqual(restored['notes'][0]['content'],'First draft')
        self.assertEqual(restored['notes'][0]['title'],'प्रकाश')
        with closing(sqlite3.connect(self.file)) as db:
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone(),('ok',))
            self.assertFalse(db.execute('PRAGMA foreign_key_check').fetchall())
            self.assertEqual(db.execute('SELECT count(*) FROM note_versions').fetchone(),(0,))

    def test_pdf_reopen_and_delete_test_fixture(self):
        with pymupdf.open() as doc:
            doc.new_page().insert_text((25,60),'First section')
            doc.new_page().insert_text((25,60),'Semaphores coordinate processes')
            raw = doc.tobytes()
        path = '/documents?name=sample.pdf'
        self.request('POST',path,b'not a PDF',415)
        result = self.request('POST',path,raw)
        self.stop()
        self.start()
        self.assertEqual(self.request('GET','/documents')[0]['pageCount'],2)
        query = dict(documentId=result['id'],query='Semaphores')
        hits = self.request('POST','/documents/search',query)
        self.assertEqual([item['page'] for item in hits],[2])
        self.assertEqual(self.request('POST','/documents/search',dict(query='AbsentWord')),[])
        self.request('DELETE','/documents/'+result['id'])
        self.assertFalse(self.request('GET','/documents'))
        self.request('POST','/documents/search',query,404)
        with closing(sqlite3.connect(self.file)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM chunks').fetchone(),(0,))

    def test_score_history_and_export(self):
        setup = dict(topic='All Topics',difficulty='all',count=3,timed=False)
        quiz = self.request('POST','/quizzes',setup)
        self.assertTrue(all(not {'answer','correctIndex','explanation'} & q.keys() for q in quiz['questions']))
        path = '/quizzes/'+quiz['id']+'/submit'
        result = self.request('POST',path,dict(answers={},score=3))
        self.assertEqual(result['attempt']['score'],0)
        self.request('POST',path,dict(answers={}),409)
        self.request('POST','/sessions',dict(minutes=25,subjectId='math'))
        self.stop()
        self.start()
        review = self.request('GET','/attempts/'+result['attempt']['id'])
        self.assertEqual(review['questions'], result['questions'])
        restored = self.request('GET','/workspace')
        self.assertAlmostEqual(restored['analytics']['hours']['math'],25/60)
        self.assertEqual(restored['quizHistory'],[result['attempt']])
        export = self.request('GET','/users/export')
        self.assertFalse({'sessions','users','challenges','questions','quizzes'} & export.keys())
        self.assertEqual(len(export['answers']),3)

    def test_expired_quiz_and_missing_ai(self):
        with patch('app.services.study.time.time',return_value=100):
            quiz = self.request('POST','/quizzes',dict(topic='All Topics',difficulty='all',count=1,timed=True))
        self.request('POST','/quizzes/'+quiz['id']+'/submit',dict(answers={}),409)
        self.assertFalse(self.request('GET','/workspace')['quizHistory'])
        self.request('POST','/chat',dict(text='Test prompt'),503)

    def test_reminders_over_http_and_restart(self):
        from datetime import datetime, timezone
        instant=datetime(2026,1,5,9,50,tzinfo=timezone.utc)
        data=self.request('GET','/workspace')
        data['tasks']=[dict(id=key,title='Sample',completed=False,day='Mon',weekly=True,
                            timeSlot='10:00',subjectId='os',priority='high',durationMin=30,
                            type='assignment') for key in ('one','two')]
        self.request('PUT','/workspace',data)
        with patch('app.services.workspace.local_time',return_value=instant):
            alerts=self.request('GET','/notifications')
            self.assertEqual(len(alerts),2)
            ids=[a['id'] for a in alerts]
            self.request('POST','/notifications/read',dict(ids=ids+['missing']),404)
            self.request('POST','/notifications/read',dict(ids=ids*26),422)
            self.assertFalse(any(a['seen'] for a in self.request('GET','/notifications')))
            self.assertEqual(self.request('POST','/notifications/read',dict(ids=ids+ids)),dict(ids=ids))
            self.stop()
            self.start()
            restored=self.request('GET','/notifications')
            self.assertEqual(len(restored),2)
            self.assertTrue(all(a['seen'] for a in restored))
