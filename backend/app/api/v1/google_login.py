"""Same-origin POST to start. Only a validated provider response may create a session."""
import logging
import os
import time
from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import RedirectResponse
from app.api.v1 import auth
from app.database.store import Store, Problem, require
from app.services import identity
from app.integrations import google_login as provider

router = APIRouter()
settings = identity.GoogleSettings.read(os.environ)
COOKIE = 'study_google_flow'


def start(s,response,link_session=None):
    url,verifier = identity.begin(s,settings,int(time.time()),link_session)
    response.set_cookie(COOKIE,verifier,max_age=identity.FLOW_TTL,path=identity.CALLBACK,
                        httponly=True,secure=auth.secure,samesite='lax')
    return {'url':url}


@router.post('/auth/google/start')
def sign_in(response:Response,s=Depends(auth.db,scope='function')):
    return start(s,response)


@router.post('/auth/google/link')
def link(body:auth.PasswordCheck,response:Response,s=Depends(auth.current,scope='function')):
    require(settings is not None,'Google sign-in disabled',503)
    auth.reauthenticate(s,body)
    return start(s,response,s.session)


@router.get('/users/methods')
def methods(s=Depends(auth.current,scope='function')):
    password = s.sql('SELECT password IS NOT NULL FROM users WHERE id=:owner').scalar()
    linked = s.sql('SELECT 1 FROM external_identities WHERE owner=:owner AND issuer=:i',
                   i=identity.ISSUER).first()
    return dict(password=bool(password),google=bool(linked),googleEnabled=settings is not None)


@router.post('/auth/google/unlink')
def unlink(body:auth.PasswordCheck,s=Depends(auth.current,scope='function')):
    auth.reauthenticate(s,body)
    removed = s.sql('DELETE FROM external_identities WHERE owner=:owner AND issuer=:i',
                    i=identity.ISSUER)
    require(removed.rowcount==1,'Google is not linked',404)
    s.sql('DELETE FROM sessions WHERE owner=:owner AND id<>:sid',sid=s.session)
    s.sql('DELETE FROM google_flows WHERE link_session=:sid',sid=s.session)
    s.put('audit_logs',{},action='google_unlink')
    return {'linked':False}


def finish(status):
    # Never forward upstream query parameters, ID tokens or error descriptions.
    response = RedirectResponse('/#google='+status,status_code=303)
    response.delete_cookie(COOKIE,path=identity.CALLBACK,secure=auth.secure,httponly=True,samesite='lax')
    return response


@router.get('/auth/google/callback',include_in_schema=False)
def callback(request:Request):
    require(settings is not None,'Google sign-in disabled',503)
    stage = 'state'
    query = request.query_params
    verifier = request.cookies.get(COOKIE,'')
    try:
        require(len(query.getlist('state'))==1,'Invalid state',400)
        # Commit consumption before network I/O. A failed exchange cannot be replayed.
        with auth.engine.begin() as conn:
            nonce,link_session = identity.take_flow(Store(conn,None),query['state'],verifier,int(time.time()))
        if 'error' in query:
            return finish('cancelled')
        require(len(query.getlist('code'))==1,'Invalid code',400)
        stage = 'exchange'
        claims = provider.exchange(settings,query['code'],verifier)
        stage = 'claims'
        subject,email = identity.validate_claims(claims,settings.client_id,nonce,int(time.time()))
        with auth.engine.begin() as conn:
            s = Store(conn,None)
            stage = 'account'
            identity.resolve(s,subject,email,link_session,int(time.time()))
            response = finish('linked' if link_session else 'signed-in')
            if link_session is None:
                auth.issue(s,response)
        return response
    except Problem as error:
        logging.getLogger('uvicorn.error').warning('OAuth rejected stage=%s status=%s',stage,error.status)
        return finish({409:'existing',403:'mismatch',503:'unavailable'}.get(error.status,'failed'))
    except Exception as error:
        logging.getLogger('uvicorn.error').warning('OAuth failed stage=%s type=%s',stage,type(error).__name__)
        return finish('unavailable')

