from alembic import op
from app.database.delivery import STATEMENTS

revision = '0003'
down_revision = '0002'


def upgrade():
    for sql in STATEMENTS:
        op.execute(sql)


def downgrade():
    raise RuntimeError('Pending file erasures must be completed before rollback.')
