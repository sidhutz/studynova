"""Digest-only storage for opaque sessions and single-use email challenges."""
from hashlib import sha256
from app.database.store import require, uid
from app.services.security import check_account

ACCESS_SECONDS = 900
SESSION_SECONDS = 14*86400


def digest(value):
    return sha256(value.encode()).hexdigest()


def create(s,access,refresh,now,until=None):
    end = until if until is not None else now+SESSION_SECONDS
    require(end>now,'Session expired',401)
    expires = min(now+ACCESS_SECONDS,end)
    s.sql("""INSERT INTO sessions(id,owner,access_hash,refresh_hash,expires,until_ts)
        VALUES(:id,:owner,:a,:r,:e,:u)""",id=uid(),a=digest(access),r=digest(refresh),e=expires,u=end)
    return expires-now,end-now


def authenticate(s,token,expected,now):
    row = s.sql("""SELECT owner,id FROM sessions WHERE access_hash=:h
                   AND expires>:now AND until_ts>:now""",h=digest(token),now=now).fetchone()
    require(row,'Sign in required',401)
    check_account(expected,row[0])
    s.owner,s.session = row
    return s


def rotate(s,refresh,expected,now):
    # The surrounding transaction replaces this row or rolls back the consumption.
    row = s.sql("""DELETE FROM sessions WHERE refresh_hash=:h AND until_ts>:t
                   RETURNING owner,until_ts""",h=digest(refresh),t=now).fetchone()
    require(row,'Session expired',401)
    check_account(expected,row[0])
    s.owner = row[0]
    return row[1]


def consume(s,code,purpose,now):
    row = s.sql("""DELETE FROM challenges WHERE digest=:d AND purpose=:p
                   AND expires>:t RETURNING owner""",d=digest(code),p=purpose,t=now).fetchone()
    require(row,'Invalid or expired code',400)
    if s.owner is not None:
        require(s.owner==row[0],'Invalid or expired code',400)
    s.owner = row[0]
    if purpose in ('verify','reset'):
        s.sql("UPDATE users SET verified=1 WHERE id=:owner")


def replace_password(s,encoded):
    s.sql('UPDATE users SET password=:p WHERE id=:owner',p=encoded)
    s.sql('DELETE FROM sessions WHERE owner=:owner')
    s.sql('DELETE FROM challenges WHERE owner=:owner')
    s.put('audit_logs',{},action='password_changed')

