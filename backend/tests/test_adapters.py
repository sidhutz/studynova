import os
import sys
import hashlib
import unittest
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock, patch

from app.database.store import Problem, local
from app.database.delivery import STATEMENTS
from app.integrations import google_login, objects
from app.integrations.ai import Gemini


class AdapterTests(unittest.TestCase):
    def test_deletion_rollback_retry_and_isolation(self):
        with local(':memory:') as s:
            for sql in STATEMENTS:
                s.sql(sql)
            rows = lambda: s.sql('SELECT owner FROM object_deletions ORDER BY owner').fetchall()
            s.sql('SAVEPOINT before_delete')
            objects.enqueue_delete(s,'doc')
            s.sql('ROLLBACK TO before_delete')
            self.assertEqual(rows(),[])
            objects.enqueue_delete(s,'doc')
            objects.enqueue_delete(s,'doc')
            s.sql("INSERT INTO object_deletions(owner,document) VALUES('other','doc')")
            client = Mock()
            client.delete_object.side_effect = [TimeoutError,None]
            with self.assertRaises(TimeoutError):
                objects.erase(s,client,'bucket','doc')
            self.assertEqual(len(rows()),2)
            objects.erase(s,client,'bucket','doc')
            client.delete_object.assert_called_with(Bucket='bucket',Key='local/doc.pdf')
            self.assertEqual(rows(),[('other',)])

    def test_private_object_limits(self):
        client = Mock()
        digest = hashlib.sha256(b'pdf').hexdigest()
        for data in (b'pdf',b'bad',b'long'):
            stream = BytesIO(data)
            client.get_object.return_value = {'Body':stream}
            read = lambda: objects.read_pdf(client,'bucket','owner','id',digest,3)
            if data==b'pdf':
                self.assertEqual(read(),data)
            else:
                with self.assertRaises(ValueError):
                    read()
            self.assertTrue(stream.closed)
        for endpoint in ('http://test.invalid','https://user@test.invalid','https://test.invalid/path'):
            with patch.dict(os.environ,S3_ENDPOINT=endpoint,S3_BUCKET='fixture'), self.assertRaises(ValueError):
                objects.storage()

    def test_embedding_validation(self):
        model = Gemini.__new__(Gemini)
        model.client = Mock()
        with patch.dict(os.environ,GEMINI_EMBED_MODEL='fixture'):
            for values in ([1.0],[float('nan')]*768,[0.1]*768):
                model.client.models.embed_content.return_value.embeddings = [SimpleNamespace(values=values)]
                if values[0]==0.1:
                    self.assertEqual(model.embed('text'),values)
                else:
                    with self.assertRaises(Problem):
                        model.embed('text')

    def test_google_exchange_contract(self):
        class Request:
            def __init__(self):
                self.session = Mock()
        class Invalid(Exception):
            pass
        http = Mock(HTTPError=TimeoutError)
        response = http.Client.return_value.__enter__ = Mock()
        post = response.return_value.post
        http.Client.return_value.__exit__ = Mock(return_value=False)
        verify = Mock(return_value={'sub':'student'})
        modules = {'httpx':http,'google':Mock(),'google.oauth2':Mock(id_token=Mock(verify_oauth2_token=verify)),
                   'google.auth':Mock(exceptions=SimpleNamespace(TransportError=TimeoutError,GoogleAuthError=Invalid)),
                   'google.auth.transport.requests':SimpleNamespace(Request=Request)}
        config = SimpleNamespace(client_id='audience',callback='https://test.invalid/callback',secret=None)
        with patch.dict(sys.modules,modules):
            post.return_value.status_code=200
            post.return_value.json.return_value={'id_token':'fixture','access_token':'unused'}
            self.assertEqual(google_login.exchange(config,'code','proof'),{'sub':'student'})
            self.assertEqual(post.call_args.kwargs['data']['code_verifier'],'proof')
            self.assertEqual(post.call_args.args[0],google_login.TOKEN_URL)
            self.assertEqual(verify.call_args.kwargs['audience'],'audience')
            self.assertEqual(verify.call_args.kwargs['clock_skew_in_seconds'],30)
            verify.call_args.args[1].session.close.assert_called_once()
            verify.side_effect=Invalid('private detail')
            for status,expected in ((200,401),(400,401),(429,503),(500,503)):
                post.return_value.status_code=status
                with self.assertRaises(Problem) as caught:
                    google_login.exchange(config,'code','proof')
                self.assertEqual(caught.exception.status,expected)
                self.assertNotIn('private',str(caught.exception))

