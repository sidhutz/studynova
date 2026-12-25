"""Frozen DDL for revision 0002. The local development schema is unchanged."""
STATEMENTS = (
    """CREATE TABLE external_identities (
        issuer TEXT NOT NULL, subject TEXT NOT NULL,
        owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (issuer,subject), UNIQUE (owner,issuer))""",
    """CREATE TABLE google_flows (
        binding TEXT PRIMARY KEY, nonce TEXT NOT NULL,
        link_session TEXT REFERENCES sessions(id) ON DELETE CASCADE,
        expires BIGINT NOT NULL)""",
    "CREATE INDEX google_expiry ON google_flows(expires)",
    "CREATE INDEX google_link_session ON google_flows(link_session)",
    "CREATE INDEX challenges_owner_purpose ON challenges(owner,purpose)",
)

