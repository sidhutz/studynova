"""Provider adapter. Only called by an enabled, browser-bound callback."""
import logging
from app.database.store import Problem, require

TOKEN_URL = 'https://oauth2.googleapis.com/token'


def exchange(config, code, verifier):
    import httpx
    from google.oauth2 import id_token
    from google.auth import exceptions
    from google.auth.transport.requests import Request

    class BoundedRequest(Request):
        def __call__(self,*args,**kwargs):
            kwargs['timeout'] = 8
            kwargs['allow_redirects'] = False
            return super().__call__(*args,**kwargs)

    require(isinstance(code,str) and 0<len(code)<=4096,'Missing Google response',400)
    try:
        with httpx.Client(timeout=10,follow_redirects=False,trust_env=False) as client:
            response = client.post(TOKEN_URL,data={
                'grant_type':'authorization_code','client_id':config.client_id,
                'client_secret':config.secret,'code':code,'redirect_uri':config.callback,
                'code_verifier':verifier})
        if response.status_code!=200:
            logging.getLogger('uvicorn.error').warning('Google token endpoint status=%s',response.status_code)
        require(response.status_code==200,'Google exchange failed',
                503 if response.status_code>=500 or response.status_code==429 else 401)
        body = response.json()
        require(isinstance(body,dict) and isinstance(body.get('id_token'),str),
                'Missing Google identity',401)
        transport = BoundedRequest()
        transport.session.trust_env = False
        try:
            return id_token.verify_oauth2_token(body['id_token'],transport,audience=config.client_id,
                                                  clock_skew_in_seconds=30)
        finally:
            transport.session.close()
    except (httpx.HTTPError,exceptions.TransportError):
        raise Problem(503,'Google service unavailable') from None
    except (ValueError,exceptions.GoogleAuthError) as exc:
        logging.getLogger('uvicorn.error').warning('Google verification category=%s',type(exc).__name__)
        raise Problem(401,'Invalid Google identity') from None

