"""Permitir ao runtime renomear categorias e marcas de estoque."""
from alembic import op

revision = 'b7c1e49f203d'
down_revision = '941a7f36b812'
branch_labels = depends_on = None


def upgrade():
    for tabela in ('categorias_estoque', 'marcas_estoque'):
        op.execute(f'GRANT UPDATE (nome) ON public.{tabela} TO relaxabarber_runtime')
        op.execute(f'CREATE POLICY estoque_runtime_update ON public.{tabela} FOR UPDATE TO relaxabarber_runtime USING (true) WITH CHECK (true)')


def downgrade():
    for tabela in ('categorias_estoque', 'marcas_estoque'):
        op.execute(f'DROP POLICY estoque_runtime_update ON public.{tabela}')
        op.execute(f'REVOKE UPDATE (nome) ON public.{tabela} FROM relaxabarber_runtime')
