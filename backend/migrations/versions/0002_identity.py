"""Add Google identity bindings and transient login transactions."""
from alembic import op
from app.database.identity import STATEMENTS

revision = '0002'
down_revision = '0001'


def upgrade():
    for sql in STATEMENTS:
        op.execute(sql)


def downgrade():
    raise RuntimeError('Removing identity bindings could lock users out. Restore a verified backup separately.')

