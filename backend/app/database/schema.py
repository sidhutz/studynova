"""Portable initial migration. Each child key includes its owner."""
BASE = """created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL"""
TABLES = {
    "profiles": "name TEXT NOT NULL",
    "preferences": "theme TEXT NOT NULL",
    "subjects": "name TEXT NOT NULL",
    "folders": "name TEXT NOT NULL",
    "notes": "folder TEXT, subject TEXT, FOREIGN KEY(owner,folder) REFERENCES folders(owner,id), FOREIGN KEY(owner,subject) REFERENCES subjects(owner,id)",
    "note_versions": "note TEXT, revision INTEGER",
    "conversations": "title TEXT",
    "messages": "conversation TEXT, position INTEGER, FOREIGN KEY(owner,conversation) REFERENCES conversations(owner,id) ON DELETE CASCADE",
    "documents": "status TEXT NOT NULL, fingerprint TEXT, UNIQUE(owner,fingerprint)",
    "chunks": "document TEXT, page INTEGER, FOREIGN KEY(owner,document) REFERENCES documents(owner,id) ON DELETE CASCADE",
    "quizzes": "started BIGINT",
    "questions": "quiz TEXT, FOREIGN KEY(owner,quiz) REFERENCES quizzes(owner,id) ON DELETE CASCADE",
    "attempts": "quiz TEXT, UNIQUE(owner,quiz), FOREIGN KEY(owner,quiz) REFERENCES quizzes(owner,id)",
    "answers": "attempt TEXT, question TEXT, FOREIGN KEY(owner,attempt) REFERENCES attempts(owner,id), FOREIGN KEY(owner,question) REFERENCES questions(owner,id)",
    "decks": "title TEXT",
    "cards": "deck TEXT, due TEXT, FOREIGN KEY(owner,deck) REFERENCES decks(owner,id)",
    "reviews": "card TEXT, quality INTEGER",
    "tasks": "day TEXT, subject TEXT, FOREIGN KEY(owner,subject) REFERENCES subjects(owner,id)",
    "study_sessions": "minutes INTEGER, subject TEXT, FOREIGN KEY(owner,subject) REFERENCES subjects(owner,id)",
    "goals": "target INTEGER",
    "maps": "title TEXT",
    "nodes": "map_id TEXT, parent TEXT, FOREIGN KEY(owner,map_id) REFERENCES maps(owner,id), FOREIGN KEY(owner,parent) REFERENCES nodes(owner,id) DEFERRABLE INITIALLY DEFERRED",
    "notifications": "seen INTEGER DEFAULT 0",
    "ai_usage": "tokens INTEGER",
    "audit_logs": "action TEXT",
}


def statements(postgres=False):
    yield f"""CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,email TEXT UNIQUE, password TEXT, role TEXT DEFAULT 'student'
        CHECK(role IN ('student','admin')),verified INTEGER DEFAULT 0,revision INTEGER DEFAULT 0,{BASE})"""
    yield f"""CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        access_hash TEXT UNIQUE,refresh_hash TEXT UNIQUE,expires BIGINT,until_ts BIGINT,{BASE})"""
    yield "CREATE INDEX IF NOT EXISTS session_owner ON sessions(owner)"
    yield "CREATE TABLE IF NOT EXISTS challenges (digest TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, purpose TEXT, expires BIGINT)"
    for table, fields in TABLES.items():
        yield f"""CREATE TABLE IF NOT EXISTS {table} (
            owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,id TEXT NOT NULL,
            data TEXT NOT NULL,position_idx INTEGER DEFAULT 0,{BASE},{fields},PRIMARY KEY(owner,id))"""
    for table, field in [('chunks','document'),('cards','due'),('tasks','day'),('messages','conversation'),
                         ('study_sessions','created_at'),('questions','quiz'),('attempts','created_at')]:
        yield f"CREATE INDEX IF NOT EXISTS ix_{table} ON {table}(owner,{field})"
    if postgres:
        yield "CREATE EXTENSION IF NOT EXISTS vector"
        yield "CREATE TABLE embeddings(owner TEXT,chunk TEXT,embedding vector(768),PRIMARY KEY(owner,chunk),FOREIGN KEY(owner,chunk) REFERENCES chunks(owner,id) ON DELETE CASCADE)"

