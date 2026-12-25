"""Revision 0003. Deletion requests must survive the account cascade."""
STATEMENTS = (
    """CREATE TABLE object_deletions (
       owner TEXT NOT NULL, document TEXT NOT NULL,
       queued TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
       PRIMARY KEY(owner, document))""",
    "CREATE INDEX deletion_queue ON object_deletions(queued)",
    "CREATE INDEX pending_documents ON documents(status,updated_at)",
)
