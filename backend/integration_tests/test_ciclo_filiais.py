"""Concorrência real em PostgreSQL descartável com login de runtime."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from threading import Barrier
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session


def test_requisicoes_concorrentes_e_ultima_filial(pg, runtime_pg):
    from app.models import Filial, PerfilEnum, Usuario
    from app.schemas.filial import CadastroFilial
    from app.services.errors import ConflitoGestaoFilial
    from app.services.gestao_filiais import cadastrar_filial, desativar_filial

    with Session(pg) as db, db.begin():
        inicial = db.scalars(select(Filial)).one().id
        admin = Usuario(nome='Admin teste', email='filiais@example.test', senha_hash='ficticio',
                        perfil=PerfilEnum.ADMIN, email_confirmado_em=datetime.now(timezone.utc))
        db.add(admin)
        db.flush()
        admin_id = admin.id

    dados = CadastroFilial(nome='Filial concorrente', chave_idempotencia=uuid4())
    sincronizar = Barrier(2)

    def cadastrar():
        with Session(runtime_pg) as db:
            usuario = db.get(Usuario, admin_id)
            sincronizar.wait(timeout=5)
            return cadastrar_filial(db, usuario, dados).id

    def desativar(ident):
        with Session(runtime_pg) as db:
            usuario = db.get(Usuario, admin_id)
            sincronizar.wait(timeout=5)
            try:
                desativar_filial(db, usuario, ident)
                return True
            except ConflitoGestaoFilial as erro:
                assert 'pelo menos uma' in str(erro)
                return False

    with ThreadPoolExecutor(max_workers=2) as pool:
        primeiros = [pool.submit(cadastrar) for _ in range(2)]
        assert [job.result(timeout=15) for job in primeiros] == [dados.chave_idempotencia] * 2
        ultimos = [pool.submit(desativar, ident) for ident in (inicial, dados.chave_idempotencia)]
        assert sorted(job.result(timeout=15) for job in ultimos) == [False, True]
    with Session(pg) as db:
        assert db.query(Filial).count() == 2
        assert db.query(Filial).filter_by(ativa=True).count() == 1
