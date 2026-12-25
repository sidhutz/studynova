"""Configuration and request policy shared by the service and offline checks."""
from app.database.store import require


def secure_cookie(origin, flag):
    if flag not in ('true','false'):
        raise ValueError('COOKIE_SECURE must be true or false')
    if flag == 'false' and origin not in ('http://127.0.0.1:5173','http://localhost:5173'):
        raise ValueError('Plain HTTP cookies are restricted to local development')
    return flag == 'true'


def check_origin(headers, origin):
    require(headers.get('origin') == origin and headers.get('x-studynova') == '1',
            'Forbidden',403)


def check_account(expected, owner):
    require(not expected or expected == owner,'Account changed. Reload before continuing.',409)


def rate_limit(cache, key, amount, seconds, now):
    bucket = f'{key}:{int(now)//seconds}'
    count, _ = cache.pipeline().incr(bucket).expire(bucket,seconds+1).execute()
    require(count<=amount,'Rate limit exceeded',429)
