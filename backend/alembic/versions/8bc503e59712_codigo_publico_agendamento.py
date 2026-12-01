"""Atribui um código público permanente a cada agendamento."""

from alembic import op
import sqlalchemy as sa

revision = '8bc503e59712'
down_revision = '5ce84d69be21'


def upgrade():
    op.add_column('agendamentos', sa.Column('codigo_publico', sa.String(9)), schema='public')
    op.create_table('codigos_publicos_agendamento',
                    sa.Column('codigo', sa.String(9), primary_key=True), schema='public')
    op.execute('REVOKE ALL ON TABLE public.codigos_publicos_agendamento FROM PUBLIC, anon, authenticated, service_role, relaxabarber_runtime')
    op.execute("""
        CREATE FUNCTION public.alocar_codigo_agendamento() RETURNS varchar
        LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog AS $$
        DECLARE
            alfabeto CONSTANT text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
            candidato varchar(9);
        BEGIN
            FOR tentativa IN 1..64 LOOP
                candidato := 'RB-';
                FOR posicao IN 1..6 LOOP
                    candidato := candidato || substr(alfabeto, 1 + floor(random() * length(alfabeto))::integer, 1);
                END LOOP;
                INSERT INTO public.codigos_publicos_agendamento(codigo)
                    VALUES (candidato) ON CONFLICT DO NOTHING;
                IF FOUND THEN
                    RETURN candidato;
                END IF;
            END LOOP;
            RAISE EXCEPTION 'Não foi possível alocar o código do agendamento';
        END;
        $$;
        REVOKE ALL ON FUNCTION public.alocar_codigo_agendamento() FROM PUBLIC;
    """)
    op.execute('UPDATE public.agendamentos SET codigo_publico = public.alocar_codigo_agendamento()')
    op.alter_column('agendamentos', 'codigo_publico', nullable=False, schema='public')
    op.create_unique_constraint('uq_agendamentos_codigo_publico', 'agendamentos', ['codigo_publico'], schema='public')
    op.create_check_constraint('ck_agendamentos_codigo_publico', 'agendamentos',
                               "codigo_publico ~ '^RB-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$'", schema='public')
    op.execute("""
        CREATE FUNCTION public.manter_codigo_agendamento() RETURNS trigger
        LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
        BEGIN
            IF TG_OP = 'INSERT' THEN
                NEW.codigo_publico := public.alocar_codigo_agendamento();
            ELSIF NEW.codigo_publico IS DISTINCT FROM OLD.codigo_publico THEN
                RAISE EXCEPTION 'O código público do agendamento é permanente' USING ERRCODE = '23514';
            END IF;
            RETURN NEW;
        END;
        $$;
        CREATE TRIGGER agendamentos_codigo_publico
        BEFORE INSERT OR UPDATE OF codigo_publico ON public.agendamentos
        FOR EACH ROW EXECUTE FUNCTION public.manter_codigo_agendamento();
    """)


def downgrade():
    op.execute('DROP TRIGGER agendamentos_codigo_publico ON public.agendamentos')
    op.execute('DROP FUNCTION public.manter_codigo_agendamento()')
    op.execute('DROP FUNCTION public.alocar_codigo_agendamento()')
    op.drop_constraint('ck_agendamentos_codigo_publico', 'agendamentos', schema='public')
    op.drop_constraint('uq_agendamentos_codigo_publico', 'agendamentos', schema='public')
    op.drop_column('agendamentos', 'codigo_publico', schema='public')
    op.drop_table('codigos_publicos_agendamento', schema='public')
