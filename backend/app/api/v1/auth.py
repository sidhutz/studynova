import ssl
import os
import secrets
import smtplib
import time
from email.message import EmailMessage

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Body, Depends, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import create_engine
from app.database.store import Store, Problem, require, uid

from app.services import sessions as session_store
from app.services.sessions import digest
from app.services.security import check_account, secure_cookie

router = APIRouter()
engine = create_engine(os.environ['DATABASE_URL'], pool_pre_ping=True,hide_parameters=True)
hasher = PasswordHasher()
secure = secure_cookie(os.environ['WEB_ORIGIN'],os.getenv('COOKIE_SECURE','true'))


def db():
    with engine.begin() as conn:
        yield Store(conn, None)


def current(request: Request, s=Depends(db,scope='function')):
    return session_store.authenticate(s,request.cookies.get('access',''),
                                      request.headers.get('x-study-account'),int(time.time()))


def admin(s=Depends(current,scope='function')):
    require(s.sql("SELECT role FROM users WHERE id=:owner").scalar() == 'admin','Forbidden',403)
    return s


class PasswordCheck(BaseModel):
    password: str = Field(min_length=12,max_length=128)


def reauthenticate(s, body):
    hashed = s.sql("SELECT password FROM users WHERE id=:owner").scalar()
    try:
        require(hashed and hasher.verify(hashed,body.password),'Password confirmation failed',403)
    except VerifyMismatchError:
        raise Problem(403,'Password confirmation failed')


class Credentials(PasswordCheck):
    email: EmailStr


class Code(BaseModel):
    code: str = Field(min_length=32,max_length=100)


class Reset(Code):
    password: str = Field(min_length=12,max_length=128)


def issue(s, response, until=None):
    access, refresh = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
    access_age,refresh_age = session_store.create(s,access,refresh,int(time.time()),until)
    for key, token, age in [('access',access,access_age),('refresh',refresh,refresh_age)]:
        response.set_cookie(key,token,max_age=age,httponly=True,secure=secure,samesite='strict',path='/api/v1')
    return {'authenticated': True}


def mail(s, email, purpose):
    code = secrets.token_urlsafe(32)
    s.sql("DELETE FROM challenges WHERE owner=:owner AND purpose=:p",p=purpose)
    s.sql("INSERT INTO challenges VALUES(:d,:owner,:p,:e)",d=digest(code),p=purpose,e=int(time.time())+1800)
    try:
        msg = EmailMessage()
        msg['From'], msg['To'] = os.environ['MAIL_FROM'], email
        msg['Subject'] = 'StudyNova '+purpose
        msg.set_content('Your single-use code expires in 30 minutes.\n'+code)
        with smtplib.SMTP_SSL(os.environ['SMTP_HOST'],465,timeout=10,
                              context=ssl.create_default_context()) as smtp:
            smtp.login(os.environ['SMTP_USER'],os.environ['SMTP_PASSWORD'])
            smtp.send_message(msg)
    except Exception:
        raise Problem(503,'Email delivery unavailable') from None


@router.post('/auth/register',status_code=202)
def register(body: Credentials,s=Depends(db,scope='function')):
    s.owner = uid()
    email = str(body.email).lower()
    if s.sql("INSERT INTO users(id,email,password) VALUES(:owner,:email,:pw) ON CONFLICT(email) DO NOTHING",
             email=email,pw=hasher.hash(body.password)).rowcount:
        s.seed()
        mail(s,email,'verify')
    return {'detail':'Check your email if eligible'}


@router.post('/auth/resend',status_code=202)
def resend(email: EmailStr = Body(embed=True),s=Depends(db,scope='function')):
    address = str(email).lower()
    s.owner = s.sql('SELECT id FROM users WHERE email=:email AND verified=0',email=address).scalar()
    if s.owner:
        mail(s,address,'verify')
    return {'detail':'Check your email if eligible'}


@router.post('/auth/verify')
def verify(body: Code,s=Depends(db,scope='function')):
    session_store.consume(s,body.code,'verify',int(time.time()))
    return {'verified':True}


@router.post('/auth/forgot',status_code=202)
def forgot(email: EmailStr = Body(embed=True),s=Depends(db,scope='function')):
    s.owner = s.sql("SELECT id FROM users WHERE email=:email AND password IS NOT NULL",email=str(email).lower()).scalar()
    if s.owner:
        mail(s,str(email).lower(),'reset')
    return {'detail':'Check your email if eligible'}


@router.post('/auth/reset')
def reset(body: Reset,s=Depends(db,scope='function')):
    session_store.consume(s,body.code,'reset',int(time.time()))
    session_store.replace_password(s,hasher.hash(body.password))
    return {'reset':True}


@router.post('/auth/login')
def login(body: Credentials,response: Response,s=Depends(db,scope='function')):
    row = s.sql("SELECT id,password,verified FROM users WHERE email=:e",e=str(body.email).lower()).first()
    try:
        if not row or not row[1]:
            hasher.hash(body.password)  # Match the cost of a failed password check.
            raise Problem(401,'Invalid login')
        require(hasher.verify(row[1],body.password),'Invalid login',401)
    except VerifyMismatchError:
        raise Problem(401,'Invalid login')
    require(row[2],'Verify your email first',403)
    s.owner = row[0]
    s.put('audit_logs',{},action='login')
    return issue(s,response)


@router.post('/auth/refresh')
def refresh(request: Request,response: Response,s=Depends(db,scope='function')):
    end = session_store.rotate(s,request.cookies.get('refresh',''),
                               request.headers.get('x-study-account'),int(time.time()))
    return issue(s,response,end)


@router.post('/auth/logout')
def logout(request: Request,response: Response,s=Depends(db,scope='function')):
    expected = request.headers.get('x-study-account')
    s.sql("DELETE FROM sessions WHERE (refresh_hash=:h OR access_hash=:a) AND (:expected='' OR owner=:expected)",
          expected=expected or '',
          h=digest(request.cookies.get('refresh','')),a=digest(request.cookies.get('access','')))
    if expected:
        other = s.sql('SELECT owner FROM sessions WHERE refresh_hash=:h OR access_hash=:a',
                      h=digest(request.cookies.get('refresh','')),a=digest(request.cookies.get('access',''))).scalar()
        if other:
            check_account(expected,other)
    for name in ('access','refresh'):
        response.delete_cookie(name,path='/api/v1')
    return {'authenticated':False}


@router.get('/users/sessions')
def sessions(s=Depends(current,scope='function')):
    return [dict(id=r[0],expires=r[1],current=r[0]==s.session) for r in
            s.sql("SELECT id,until_ts FROM sessions WHERE owner=:owner AND until_ts>:t",t=int(time.time()))]


@router.delete('/users/sessions/{key}',status_code=204)
def revoke(key:str,s=Depends(current,scope='function')):
    s.sql("DELETE FROM sessions WHERE owner=:owner AND id=:id",id=key)


@router.get('/admin/count')
def count(s=Depends(admin)):
    return {'users':s.sql('SELECT count(*) FROM users').scalar()}


class ChangePassword(PasswordCheck):
    new_password: str = Field(min_length=12,max_length=128)


@router.post('/auth/change-password')
def change_password(body:ChangePassword,response:Response,s=Depends(current,scope='function')):
    reauthenticate(s,body)
    require(body.password!=body.new_password,'Choose a different password')
    session_store.replace_password(s,hasher.hash(body.new_password))
    return issue(s,response)


@router.post('/users/deletion-code',status_code=202)
def deletion_code(s=Depends(current,scope='function')):
    email = s.sql('SELECT email FROM users WHERE id=:owner AND password IS NULL AND verified=1').scalar()
    require(email,'Password confirmation required',403)
    mail(s,email,'delete')
    return {'detail':'Check your verified email for a deletion code'}


class Deletion(BaseModel):
    password: str | None = Field(default=None,min_length=12,max_length=128)
    code: str | None = Field(default=None,min_length=32,max_length=100)


def confirm_deletion(s,body):
    if s.sql('SELECT password IS NOT NULL FROM users WHERE id=:owner').scalar():
        require(body.password,'Password confirmation required',403)
        reauthenticate(s,body)
    else:
        require(body.code,'Email confirmation required',403)
        session_store.consume(s,body.code,'delete',int(time.time()))
