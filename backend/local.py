"""Loopback-only single-user development server. No network integrations."""
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from app.api.v1.routes import dispatch
from app.database.store import require, local, Problem
from app.services import documents, security, pdf_study

DB = Path(__file__).with_name('study.sqlite3')


class Handler(BaseHTTPRequestHandler):
    expected_host = '127.0.0.1:8000'
    expected_origin = 'http://127.0.0.1:5174'
    database = None

    def log_message(self,*args):
        pass

    def run_request(self):
        url = urlsplit(self.path)
        require(self.headers.get('Host')==self.expected_host,'Invalid host',403)
        require(self.headers.get('X-StudyNova')=='1' and url.path.startswith('/api/v1/'),'Forbidden',403)
        path = url.path.removeprefix('/api/v1')
        if path=='/health':
            return {'mode':'local'}
        size = int(self.headers.get('Content-Length','0'))
        require(0<=size<=documents.LIMIT and not self.headers.get('Transfer-Encoding'),'Too large',413)
        raw = self.rfile.read(size)
        if self.command!='GET':
            security.check_origin(self.headers,self.expected_origin)
        with local(self.database or DB) as store:
            if path=='/documents' and self.command=='POST':
                require(self.headers.get_content_type()=='application/pdf','Expected PDF',415)
                return pdf_study.upload(store,raw,parse_qs(url.query).get('name',[''])[0])
            body = json.loads(raw or b'{}')
            require(isinstance(body,dict))
            if self.command=='GET' and path=='/notifications':
                from app.services.reminders import schedule
                schedule(store)
            return dispatch(store,self.command,path,body)

    def respond(self):
        self.connection.settimeout(15)
        try:
            status,result = 200,self.run_request()
        except Problem as e:
            status,result = e.status,dict(detail=str(e))
        except (ValueError,TypeError,KeyError,AttributeError,RecursionError):
            status,result = 422,dict(detail='Invalid input')
        except Exception:
            status,result = 500,dict(detail='Local operation failed')
        payload = json.dumps(result).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    do_GET = do_POST = do_PUT = do_DELETE = do_PATCH = respond


if __name__=='__main__':
    HTTPServer(('127.0.0.1',8000),Handler).serve_forever()
