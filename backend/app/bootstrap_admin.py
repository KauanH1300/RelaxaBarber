"""Provisionamento manual do primeiro ADMIN. Execute como módulo."""
import logging
import os
import re
import secrets
from pathlib import Path
from uuid import UUID

from alembic.config import Config
from alembic.script import ScriptDirectory
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.senhas import SenhaEquipe


class BootstrapRecusado(Exception):
    pass


class DadosAdmin(BaseModel):
    model_config = ConfigDict(hide_input_in_errors=True)
    nome: str = Field(min_length=2, max_length=150)
    email: EmailStr = Field(max_length=255)
    senha: SenhaEquipe = Field(repr=False)
    filial_id: UUID

    @field_validator("nome", "email", mode="before")
    @classmethod
    def limpar_espacos(cls, valor):
        return valor.strip()

    @field_validator("email")
    @classmethod
    def normalizar_email(cls, email):
        return email.lower()


def revisao_esperada():
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "alembic"))
    head = ScriptDirectory.from_config(config).get_current_head()
    if not head:
        raise BootstrapRecusado("Nenhuma revisão Alembic encontrada no código.")
    return head


def validar_destino(dsn, *, projeto, host, banco, papel):
    url = make_url(dsn)
    direto = host == f"db.{projeto}.supabase.co"
    pooler = re.fullmatch(r"[a-z0-9-]+\.pooler\.supabase\.com", host)
    usuario = papel if direto else f"{papel}.{projeto}"
    if not (
        re.fullmatch(r"[a-z0-9]+", projeto)
        and (direto or pooler)
        and banco and papel
        and url.drivername in {"postgresql", "postgresql+psycopg2"}
        and url.host == host
        and url.port in {None, 5432}
        and url.database == banco
        and url.username == usuario
        and url.password
        and not (url.query.keys() - {"sslmode"})
        and url.query.get("sslmode", "verify-full") == "verify-full"
    ):
        raise BootstrapRecusado("Destino PostgreSQL fora da configuração esperada.")
    return url.set(port=5432)


def provisionar(engine, dados, *, banco, papel):
    from app.core.security import hash_senha
    from app.models import Empresa, Filial, Usuario, UsuarioFilial
    from app.models.usuario import PerfilEnum

    head = revisao_esperada()
    with Session(engine) as sessao, sessao.begin():
        sessao.execute(text("SET TRANSACTION ISOLATION LEVEL READ COMMITTED"))
        sessao.execute(text("SET LOCAL search_path = pg_catalog, public"))
        sessao.execute(text("SET LOCAL row_security = off"))
        sessao.execute(text("SET LOCAL lock_timeout = '5s'"))
        sessao.execute(text("SET LOCAL statement_timeout = '15s'"))
        identidade = sessao.execute(text("SELECT current_database(), current_user")).one()
        if identidade != (banco, papel):
            raise BootstrapRecusado("Identidade do banco ou papel divergente.")

        # Estabiliza a revisão durante a transação e serializa a checagem e a
        # criação com outros provisionamentos e com escritores de usuários.
        sessao.execute(text("LOCK TABLE public.alembic_version IN SHARE MODE"))
        revisoes = sessao.scalars(text("SELECT version_num FROM public.alembic_version")).all()
        if revisoes != [head]:
            raise BootstrapRecusado("O banco deve estar na revisão Alembic atual do código.")

        sessao.execute(text("LOCK TABLE public.usuarios IN SHARE ROW EXCLUSIVE MODE"))
        if sessao.scalar(select(Usuario.id).where(Usuario.perfil == PerfilEnum.ADMIN).limit(1)):
            raise BootstrapRecusado("Já existe um ADMIN no banco.")
        if sessao.scalar(select(Usuario.id).where(func.lower(Usuario.email) == dados.email).limit(1)):
            raise BootstrapRecusado("O e-mail já pertence a uma conta da equipe.")

        filial = sessao.scalar(
            select(Filial.id)
            .join(Empresa, Empresa.id == Filial.empresa_id)
            .where(Filial.id == dados.filial_id, Filial.ativa.is_(True), Empresa.ativa.is_(True))
            .with_for_update(read=True, of=(Filial, Empresa))
        )
        if filial is None:
            raise BootstrapRecusado("A filial esperada e sua empresa devem estar ativas.")

        admin = Usuario(
            nome=dados.nome,
            email=dados.email,
            senha_hash=hash_senha(dados.senha),
            perfil=PerfilEnum.ADMIN,
            ativo=True,
            email_confirmado_em=None,
        )
        sessao.add(admin)
        sessao.flush()
        sessao.add(UsuarioFilial(usuario_id=admin.id, filial_id=filial, ativo=True))


def main():
    if os.getenv("BOOTSTRAP_ADMIN_ENABLED") != "true" or os.getenv("ENV") != "production":
        print("Provisionamento exige ENV=production e habilitação explícita.")
        return 1

    # Evita ler arquivos locais ou depender da chave de assinatura da API.
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"
    os.environ["SECRET_KEY"] = secrets.token_urlsafe(48)
    logging.disable(logging.CRITICAL)
    try:
        from app.core.ambiente import configuracao_banco, exigir_tls_postgres

        dados = DadosAdmin(
            nome=os.environ["BOOTSTRAP_ADMIN_NAME"],
            email=os.environ["BOOTSTRAP_ADMIN_EMAIL"],
            senha=os.environ["BOOTSTRAP_ADMIN_PASSWORD"],
            filial_id=os.environ["BOOTSTRAP_FILIAL_ID"],
        )
        banco = os.environ["BOOTSTRAP_EXPECTED_DATABASE"]
        papel = os.environ["BOOTSTRAP_EXPECTED_DB_ROLE"]
        url = validar_destino(
            os.environ["DATABASE_URL"],
            projeto=os.environ["BOOTSTRAP_EXPECTED_PROJECT_REF"],
            host=os.environ["BOOTSTRAP_EXPECTED_HOST"],
            banco=banco,
            papel=papel,
        )
        ca = Path(os.environ["PGSSLROOTCERT"])
        if not ca.is_absolute() or not ca.is_file():
            raise BootstrapRecusado("Certificado CA do banco indisponível.")
        url, opcoes = configuracao_banco(url)
        opcoes["connect_args"].update(sslrootcert=str(ca), connect_timeout=8, hostaddr="")
        engine = create_engine(url, **opcoes)
        try:
            exigir_tls_postgres(engine)
            provisionar(engine, dados, banco=banco, papel=papel)
        finally:
            engine.dispose()
    except BootstrapRecusado as erro:
        print(erro)
        return 1
    except Exception:
        # Exceções de validação, conexão e SQL podem carregar dados sensíveis.
        print("Falha no provisionamento. Verifique as variáveis, o TLS, a revisão e os privilégios.")
        return 1

    print("Primeiro ADMIN criado. A confirmação de e-mail permanece pendente.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
