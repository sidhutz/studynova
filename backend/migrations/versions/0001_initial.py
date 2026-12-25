from alembic import op
from app.database.schema import statements

revision = '0001'
down_revision = None


def upgrade():
    for sql in statements(postgres=True):
        op.execute(sql)


def downgrade():
    raise RuntimeError("Initial migration is forward only. Restore a verified backup into a new database.")
