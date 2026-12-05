import re
from datetime import date
from pathlib import Path

import pytest
from alembic.config import Config
from alembic.operations import Operations
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from test_concorrencia import data, insert  # noqa: F401


def test_migracao_preenche_legado_e_colisao_e_permanencia(pg, data):
    config = Config()
    config.set_main_option('script_location', str(Path(__file__).resolve().parents[1] / 'alembic'))
    migracao = ScriptDirectory.from_config(config).get_revision('8bc503e59712').module
    with pg.begin() as conn:
        with Operations.context(MigrationContext.configure(conn)):
            migracao.downgrade()
            legado = insert(conn, data)
            migracao.upgrade()

        conn.execute(text('SELECT setseed(0.33)'))
        primeiro = insert(conn, data, day='2099-01-02')
        conn.execute(text('SELECT setseed(0.33)'))
        segundo = insert(conn, data, day='2099-01-03')
        codigos = dict(conn.execute(text('SELECT id, codigo_publico FROM public.agendamentos')).all())
        assert set(codigos) == {legado, primeiro, segundo}
        assert len(set(codigos.values())) == 3
        assert all(re.fullmatch(r'RB-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}', codigo) for codigo in codigos.values())
        conn.execute(text("UPDATE public.agendamentos SET status='cancelado', data='2099-02-01' WHERE id=:id"), {'id': legado})
        assert conn.scalar(text('SELECT codigo_publico FROM public.agendamentos WHERE id=:id'), {'id': legado}) == codigos[legado]
        with pytest.raises(IntegrityError), conn.begin_nested():
            conn.execute(text("UPDATE public.agendamentos SET codigo_publico='RB-ABCDEF' WHERE id=:id"), {'id': legado})
        assert not conn.scalar(text("SELECT has_table_privilege('relaxabarber_runtime','public.codigos_publicos_agendamento','INSERT')"))


def test_busca_da_equipe_respeita_o_escopo_e_independe_da_data(runtime_pg, pg, data):
    from app.models import Usuario, Agendamento
    from app.services.agendamento import listar_agenda

    with pg.begin() as conn:
        ident = insert(conn, data, status='cancelado')
    with Session(runtime_pg) as db:
        registro = db.get(Agendamento, ident)
        proprio = db.get(Usuario, data['user'])
        outro = db.get(Usuario, data['other'])
        assert [a.id for a in listar_agenda(date(2099, 2, 1), None, db, proprio, data['filial'],
                                          codigo_publico=registro.codigo_publico)] == [ident]
        assert listar_agenda(date(2099, 2, 1), None, db, outro, data['filial'],
                            codigo_publico=registro.codigo_publico) == []
