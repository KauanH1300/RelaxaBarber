from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import UUID

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.bootstrap_admin import (
    BootstrapRecusado,
    DadosAdmin,
    main,
    provisionar,
    revisao_esperada,
    validar_destino,
)

FILIAL_INICIAL = UUID("97fa517c-d7d7-4e97-a9ea-e332699918fd")
BANCO = "relaxabarber_concorrencia_test"
PAPEL = "rb_concorrencia_test"


@pytest.fixture
def banco_migrado(pg):
    # A fixture aplica as migrações com Operations, sem gravar a versão Alembic.
    with pg.begin() as conexao:
        conexao.execute(text("CREATE TABLE public.alembic_version (version_num varchar(32) PRIMARY KEY)"))
        conexao.execute(
            text("INSERT INTO public.alembic_version VALUES (:revisao)"),
            {"revisao": revisao_esperada()},
        )
    return pg


def dados(email="ADMIN@example.com"):
    return DadosAdmin(
        nome="Administrador de teste",
        email=email,
        senha="Frase descartável de teste 654",
        filial_id=FILIAL_INICIAL,
    )


def criar(engine, cadastro):
    provisionar(engine, cadastro, banco=BANCO, papel=PAPEL)


def test_reexecucao_preserva_conta_senha_e_vinculo(banco_migrado):
    from app.models import Usuario, UsuarioFilial

    admin = dados()
    criar(banco_migrado, admin)
    with Session(banco_migrado) as db:
        usuario = db.scalars(select(Usuario)).one()
        senha_original = usuario.senha_hash
        assert senha_original.startswith("$argon2id$")
        assert usuario.email == "admin@example.com"
        assert usuario.email_confirmado_em is None
        assert usuario.ativo
        vinculo = db.scalars(select(UsuarioFilial)).one()
        assert vinculo.usuario_id == usuario.id
        assert vinculo.filial_id == FILIAL_INICIAL
        assert vinculo.ativo

    admin.senha = "Outra senha descartável 123"
    with pytest.raises(BootstrapRecusado, match="Já existe um ADMIN"):
        criar(banco_migrado, admin)
    with Session(banco_migrado) as db:
        assert db.scalars(select(Usuario.senha_hash)).one() == senha_original
        assert db.scalar(select(func.count()).select_from(UsuarioFilial)) == 1


def test_concorrencia_registra_apenas_um_admin(banco_migrado):
    from app.models import Usuario, UsuarioFilial
    from app.models.usuario import PerfilEnum

    inicio = Barrier(2)

    def tentar(email):
        inicio.wait(timeout=5)
        try:
            criar(banco_migrado, dados(email))
        except BootstrapRecusado as erro:
            return str(erro)
        return "criado"

    with ThreadPoolExecutor(max_workers=2) as executor:
        resultados = list(executor.map(tentar, ["um@example.com", "dois@example.com"]))

    assert sorted(resultados) == ["Já existe um ADMIN no banco.", "criado"]
    with Session(banco_migrado) as db:
        assert db.scalars(select(Usuario.perfil)).one() == PerfilEnum.ADMIN
        assert db.scalar(select(func.count()).select_from(UsuarioFilial)) == 1


def test_recusa_admin_inativo_e_colisao_de_email(banco_migrado):
    from app.models import Usuario
    from app.models.usuario import PerfilEnum

    with Session(banco_migrado) as db, db.begin():
        db.add(Usuario(nome="Conta existente", email="Admin@EXAMPLE.COM",
                       senha_hash="hash-existente", perfil=PerfilEnum.ADMIN, ativo=False))

    with pytest.raises(BootstrapRecusado, match="Já existe um ADMIN"):
        criar(banco_migrado, dados("outro@example.com"))

    with Session(banco_migrado) as db, db.begin():
        db.scalars(select(Usuario)).one().perfil = PerfilEnum.RECEPCAO

    with pytest.raises(BootstrapRecusado, match="e-mail já pertence"):
        criar(banco_migrado, dados())

    with Session(banco_migrado) as db:
        usuario = db.scalars(select(Usuario)).one()
        assert usuario.senha_hash == "hash-existente"
        assert not usuario.ativo


def test_recusa_identidade_revisao_e_unidade_inativas(banco_migrado):
    from app.models import Empresa, Filial, Usuario

    with pytest.raises(BootstrapRecusado, match="Identidade"):
        provisionar(banco_migrado, dados(), banco="outro_banco", papel=PAPEL)

    with banco_migrado.begin() as conexao:
        conexao.execute(text("UPDATE public.alembic_version SET version_num = 'antiga'"))
    with pytest.raises(BootstrapRecusado, match="revisão Alembic"):
        criar(banco_migrado, dados())

    with Session(banco_migrado) as db, db.begin():
        db.execute(text("UPDATE public.alembic_version SET version_num = :head"), {"head": revisao_esperada()})
        db.get(Filial, FILIAL_INICIAL).ativa = False
    with pytest.raises(BootstrapRecusado, match="devem estar ativas"):
        criar(banco_migrado, dados())

    with Session(banco_migrado) as db, db.begin():
        filial = db.get(Filial, FILIAL_INICIAL)
        filial.ativa = True
        db.get(Empresa, filial.empresa_id).ativa = False
    with pytest.raises(BootstrapRecusado, match="devem estar ativas"):
        criar(banco_migrado, dados())

    with Session(banco_migrado) as db:
        assert db.scalar(select(func.count()).select_from(Usuario)) == 0


def test_comando_exige_habilitacao_explicita(monkeypatch):
    monkeypatch.setenv("ENV", "production")
    monkeypatch.delenv("BOOTSTRAP_ADMIN_ENABLED", raising=False)
    assert main() == 1


@pytest.mark.parametrize("sufixo", [":6543/db1", "/db2", "/db1?hostaddr=127.0.0.1", "/db1?sslmode=require"])
def test_recusa_destino_divergente(sufixo):
    host = "aws-0-example.pooler.supabase.com"
    with pytest.raises(BootstrapRecusado, match="Destino PostgreSQL"):
        validar_destino(
            f"postgresql://migrador.projetoteste:ficticia@{host}{sufixo}",
            projeto="projetoteste",
            host=host,
            banco="db1",
            papel="migrador",
        )


def test_aceita_pooler_de_sessao_e_conexao_direta():
    for host, usuario in (
        ("aws-0-example.pooler.supabase.com", "migrador.projetoteste"),
        ("db.projetoteste.supabase.co", "migrador"),
    ):
        url = validar_destino(
            f"postgresql://{usuario}:ficticia@{host}/db1?sslmode=verify-full",
            projeto="projetoteste",
            host=host,
            banco="db1",
            papel="migrador",
        )
        assert url.port == 5432
