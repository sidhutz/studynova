"""Google OIDC login policy. No HTTP calls or provider tokens in persistence."""
import base64
import hashlib
import re
import secrets
from dataclasses import dataclass, field
from urllib.parse import urlencode, urlsplit

from app.database.store import require, uid

ISSUER = 'https://accounts.google.com'
AUTHORIZE = ISSUER + '/o/oauth2/v2/auth'
CALLBACK = '/api/v1/auth/google/callback'
FLOW_TTL = 300


@dataclass(frozen=True)
class GoogleSettings:
    client_id: str
    secret: str = field(repr=False)
    callback: str

    @classmethod
    def read(cls, env):
        flag = env.get('GOOGLE_SIGN_IN_ENABLED','false')
        if flag == 'false':
            return None
        if flag != 'true':
            raise ValueError('GOOGLE_SIGN_IN_ENABLED must be true or false')
        origin = env.get('WEB_ORIGIN','')
        address = urlsplit(origin)
        local = origin in ('http://127.0.0.1:5173','http://localhost:5173')
        if not local and (address.scheme != 'https' or not address.hostname
                          or address.username is not None or origin != 'https://'+address.netloc
                          or re.search(r'[\s\\?#]',origin)):
            raise ValueError('Google sign-in needs a canonical HTTPS origin or local development origin')
        client = env.get('GOOGLE_CLIENT_ID','').strip()
        secret = env.get('GOOGLE_CLIENT_SECRET','').strip()
        if not re.fullmatch(r'[A-Za-z0-9_-]+\.apps\.googleusercontent\.com',client) or not secret:
            raise ValueError('Google web client configuration is incomplete')
        return cls(client,secret,origin+CALLBACK)


def binding(state,verifier):
    return hashlib.sha256((state+'.'+verifier).encode('ascii')).hexdigest()


def begin(s, config, now, link_session=None, *, random_text=secrets.token_urlsafe):
    require(config is not None,'Google sign-in disabled',503)
    state,nonce,verifier = random_text(32),random_text(32),random_text(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode('ascii')).digest()).decode().rstrip('=')
    s.sql('DELETE FROM google_flows WHERE expires<=:now',now=now)
    s.sql('''INSERT INTO google_flows(binding,nonce,link_session,expires)
             VALUES(:binding,:nonce,:session,:expires)''',binding=binding(state,verifier),
          nonce=nonce,session=link_session,expires=now+FLOW_TTL)
    url = AUTHORIZE+'?'+urlencode(dict(client_id=config.client_id,redirect_uri=config.callback,
        response_type='code',scope='openid email',state=state,nonce=nonce,
        code_challenge=challenge,code_challenge_method='S256',prompt='select_account'))
    return url,verifier


def take_flow(s,state,verifier,now):
    require(all(isinstance(v,str) and re.fullmatch('[A-Za-z0-9_-]{43,128}',v)
                for v in (state,verifier)),'Invalid sign-in request',400)
    row = s.sql('''DELETE FROM google_flows WHERE binding=:b AND expires>:now
                   RETURNING nonce,link_session''',b=binding(state,verifier),now=now).fetchone()
    require(row,'Sign-in expired or already used',400)
    return tuple(row)


def validate_claims(claims, audience, nonce, now):
    # This check is additional to signature, issuer, time and audience verification by google-auth.
    bad = 'Invalid Google identity'
    require(isinstance(claims,dict),bad,401)
    require(claims.get('iss') in (ISSUER,'accounts.google.com') and claims.get('aud')==audience
            and claims.get('azp',audience)==audience,bad,401)
    exp,issued = claims.get('exp'),claims.get('iat')
    require(type(exp) is int and type(issued) is int and issued<=now+30 and
            now-FLOW_TTL-30<=issued<exp and exp>now,bad,401)
    received = claims.get('nonce')
    require(isinstance(received,str) and received.isascii() and secrets.compare_digest(received,nonce),bad,401)
    subject,email = claims.get('sub'),claims.get('email')
    require(isinstance(subject,str) and re.fullmatch(r'[!-~]{1,255}',subject),bad,401)
    require(claims.get('email_verified') is True and isinstance(email,str) and len(email)<=254
            and re.fullmatch(r'[^\s@\x00-\x1f]+@[^\s@\x00-\x1f]+',email),bad,401)
    return subject,email.lower()


def resolve(s,subject,email,link_session,now):
    """Only an authenticated, password-confirmed flow may link an existing account."""
    found = s.sql('''SELECT owner FROM external_identities WHERE issuer=:i AND subject=:sub''',
                  i=ISSUER,sub=subject).fetchone()
    if link_session is not None:
        target = s.sql('''SELECT u.id,u.email FROM sessions t JOIN users u ON u.id=t.owner
                          WHERE t.id=:key AND t.expires>:now AND u.verified=1 AND u.password IS NOT NULL''',
                       key=link_session,now=now).fetchone()
        require(target and target[1]==email,'Sign in again with the matching account',403)
        require(not found or found[0]==target[0],'Identity already linked',409)
        s.owner = target[0]
    elif found:
        # Do not reassign an account if the email claim changes.
        s.owner = found[0]
    else:
        s.owner = uid()
        created = s.sql('''INSERT INTO users(id,email,verified) VALUES(:owner,:email,1)
                           ON CONFLICT(email) DO NOTHING''',email=email)
        require(created.rowcount==1,'Sign in with your existing method and link Google in Settings',409)
        s.seed()
    if not found:
        result = s.sql('''INSERT INTO external_identities(issuer,subject,owner)
                          VALUES(:i,:sub,:owner) ON CONFLICT DO NOTHING''',i=ISSUER,sub=subject)
        require(result.rowcount==1,'Identity already linked',409)
    s.put('audit_logs',{},action='google_link' if link_session else 'google_login')
    return s.owner

