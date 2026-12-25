"""Single-process, loopback-only authenticated development. No cloud database."""
import os
from pathlib import Path

def run():
    import fakeredis
    import uvicorn
    from sqlalchemy import event, inspect
    from sqlalchemy.engine import URL
    from app.database.schema import statements
    from app.database.identity import STATEMENTS as identities
    from app.database.delivery import STATEMENTS as delivery

    db = Path(os.environ['LOCALAPPDATA'])/'StudyNovaAI'/'accounts.sqlite3'
    os.environ['DATABASE_URL'] = str(URL.create('sqlite',database=db.as_posix()))
    os.environ['REDIS_URL'] = 'redis://127.0.0.1:6379/0'
    from app import main
    from starlette.middleware.trustedhost import TrustedHostMiddleware
    main.app.add_middleware(TrustedHostMiddleware,allowed_hosts=['127.0.0.1'])
    main.cache = fakeredis.FakeRedis()
    main.app.state.local_pdf = True
    engine = main.auth.engine

    @event.listens_for(engine,'connect')
    def configure(conn,record):
        conn.execute('PRAGMA foreign_keys=ON')
        conn.execute('PRAGMA busy_timeout=5000')

    with engine.begin() as conn:
        if not inspect(conn).has_table('users'):
            conn.exec_driver_sql('BEGIN IMMEDIATE')
            for sql in (*statements(),*identities,*delivery):
                conn.exec_driver_sql(sql)
        elif not all(inspect(conn).has_table(name) for name in ('external_identities','google_flows','object_deletions')):
            raise RuntimeError('Unexpected database schema. Existing data left unchanged.')
    uvicorn.run(main.app,host='127.0.0.1',port=8000,access_log=False,proxy_headers=False)

if __name__=='__main__':
    run()
