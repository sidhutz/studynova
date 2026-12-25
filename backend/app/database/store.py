import json
import sqlite3
import uuid
from contextlib import contextmanager
from .schema import statements, TABLES


class Problem(Exception):
    def __init__(self, status, detail):
        super().__init__(detail)
        self.status = status


def require(condition, detail="Invalid input", status=422):
    if not condition:
        raise Problem(status, detail)


def uid():
    return str(uuid.uuid4())


class Store:
    def __init__(self, conn, owner):
        self.conn, self.owner = conn, owner

    def sql(self, query, **params):
        params['owner'] = self.owner
        if isinstance(self.conn, sqlite3.Connection):
            return self.conn.execute(query, params)
        from sqlalchemy import text
        return self.conn.execute(text(query), params)

    def put(self, table, data, **fields):
        assert table in TABLES
        key = data.setdefault("id", uid())
        values = dict(owner=self.owner, id=key, data=json.dumps(data), **fields)
        names = ','.join(values)
        binds = ','.join(':'+k for k in values)
        updates = ','.join(f"{k}=excluded.{k}" for k in ['data', *fields])
        self.sql(f"INSERT INTO {table} ({names}) VALUES ({binds}) ON CONFLICT(owner,id) DO UPDATE SET {updates},updated_at=CURRENT_TIMESTAMP", **values)
        return key

    def rows(self, table, where="1=1", **params):
        assert table in TABLES
        return [json.loads(r[0]) for r in self.sql(
            f"SELECT data FROM {table} WHERE owner=:owner AND {where} ORDER BY position_idx,created_at DESC,id", **params)]

    def get(self, table, key):
        found = self.rows(table, 'id=:key', key=key)
        require(found, "Not found", 404)
        return found[0]

    def seed(self):
        for key in ('os','dbms','dsa','cn','math'):
            self.put('subjects',dict(id=key), name=key)
        for i,(key,title,description) in enumerate([
            ('os','Operating Systems Core','Scheduling, deadlocks, paging, and synchronization primitives.'),
            ('dbms','DBMS & SQL Internals','Normalization, transactions, B+ trees, and locking protocols.'),
            ('cn','Networking Protocols','TCP/UDP, HTTP, subnetting, and OSI responsibilities.')]):
            self.put('decks',dict(id='deck_'+key,title=title,description=description,subjectId=key),
                     title=title,position_idx=i)
        self.put('maps',dict(id='main'),title='Study map')
        self.put('nodes',dict(id='mm_root',parentId=None,label='Study map',x=420,y=240,
                              color='#4F46E5',note='',collapsed=False),map_id='main')


@contextmanager
def local(path):
    db = sqlite3.connect(path, timeout=5)
    try:
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('BEGIN IMMEDIATE')
        store = Store(db, 'local')
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='users'").fetchone():
            for statement in statements():
                db.execute(statement)
            db.execute("INSERT INTO users(id) VALUES ('local')")
            store.seed()
        yield store
        db.commit()
    finally:
        db.close()
