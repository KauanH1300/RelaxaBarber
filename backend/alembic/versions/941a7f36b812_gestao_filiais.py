"""Permissões de cadastro e edição de filiais para o runtime."""
import sqlalchemy as sa
from alembic import op

revision = '941a7f36b812'
down_revision = '2ba42eafe621'
branch_labels = None
depends_on = None

COLUNAS = ('id, empresa_id, nome, endereco, ativa, agenda_publica, assinatura_cadastro, '
           'antecedencia_reserva_horas, antecedencia_cancelamento_horas, antecedencia_maxima_reserva_dias')


def upgrade():
    op.add_column('filiais', sa.Column('assinatura_cadastro', sa.String(64)), schema='public')
    op.execute(f'GRANT INSERT ({COLUNAS}) ON public.filiais TO relaxabarber_runtime')
    op.execute('GRANT UPDATE (nome) ON public.filiais TO relaxabarber_runtime')
    op.execute('CREATE POLICY filiais_runtime_insert ON public.filiais FOR INSERT TO relaxabarber_runtime '
               'WITH CHECK (ativa AND NOT agenda_publica AND assinatura_cadastro IS NOT NULL)')


def downgrade():
    op.execute('DROP POLICY filiais_runtime_insert ON public.filiais')
    op.execute('REVOKE UPDATE (nome) ON public.filiais FROM relaxabarber_runtime')
    op.execute(f'REVOKE INSERT ({COLUNAS}) ON public.filiais FROM relaxabarber_runtime')
    op.drop_column('filiais', 'assinatura_cadastro', schema='public')
