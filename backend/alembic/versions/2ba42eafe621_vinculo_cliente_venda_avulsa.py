"""Permite atualizar a identificação do cliente com o papel de runtime."""

from alembic import op

revision = '2ba42eafe621'
down_revision = '8bc503e59712'


def upgrade():
    op.execute('GRANT UPDATE (cliente_id) ON public.comandas TO relaxabarber_runtime')


def downgrade():
    op.execute('REVOKE UPDATE (cliente_id) ON public.comandas FROM relaxabarber_runtime')
