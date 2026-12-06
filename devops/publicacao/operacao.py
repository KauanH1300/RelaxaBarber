"""Migração e bootstrap do PostgreSQL privado da publicação."""
import getpass
import os
import subprocess
import sys

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.bootstrap_admin import DadosAdmin, provisionar
from runtime_roles import conceder_runtime_legado


def main():
    url = make_url(os.environ["DATABASE_URL"])
    identidade = ("relaxabarber_academico", "postgres")
    if (
        (url.database, url.username) != identidade
        or url.host != "banco"
        or url.port != 5432
        or url.query != {"sslmode": "verify-full"}
        or os.environ.get("ENV") != "production"
    ):
        raise SystemExit("Destino PostgreSQL da publicação recusado.")
    engine = create_engine(url, hide_parameters=True)
    try:
        with engine.connect() as conn:
            atual = conn.execute(text("SELECT current_database(), current_user")).one()
            if tuple(atual) != identidade:
                raise SystemExit("Identidade do banco divergente.")
        if sys.argv[1:] == ["migrar"]:
            subprocess.run(["alembic", "upgrade", "head"], check=True)
            conceder_runtime_legado(engine)
            with engine.begin() as conn:
                conn.execute(text(
                    "GRANT UPDATE (email_confirmado_em) ON public.usuarios TO relaxabarber_runtime"
                ))
        elif sys.argv[1:] == ["admin"] and sys.stdin.isatty():
            dados = DadosAdmin(
                nome=input("Nome: "),
                email=input("E-mail: "),
                filial_id=input("UUID da filial ativa: "),
                senha=getpass.getpass("Senha inicial: "),
            )
            provisionar(engine, dados, banco=identidade[0], papel=identidade[1])
            print("ADMIN provisionado. Confirme o e-mail no primeiro login.")
        else:
            raise SystemExit("Use migrar ou admin (terminal interativo).")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
