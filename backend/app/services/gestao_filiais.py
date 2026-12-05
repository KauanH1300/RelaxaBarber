"""Gestão ADMIN serializada pela filial, sem commits fora da fronteira comum.

Ordem: ator SHARE, empresa SHARE ou UPDATE, filial UPDATE, alvo SHARE, vínculo UPDATE.
Operações de agenda mantêm SHARE na filial antes de gravar agendamento/comanda;
assim a guarda observa todas as escritas confirmadas após qualquer espera.
"""
from datetime import datetime, timezone
from hashlib import sha256
import json

from sqlalchemy import select, and_, or_
from sqlalchemy.exc import OperationalError

from app.models import Empresa, Filial, Usuario, UsuarioFilial, Agendamento, PerfilEnum
from app.services import filiais, sessoes_equipe
from app.services.errors import SemPermissao, RecursoNaoEncontrado, ConflitoGestaoFilial
from app.services.persistencia import transacao_escrita, recarregar_confirmado


def _empresa_administrada(db, ator, *, exclusiva=False, bloquear=True, exigir_ativa=True):
    ator = filiais.usuario_atual(db, ator, bloquear=bloquear)
    if ator.perfil != PerfilEnum.ADMIN:
        raise SemPermissao('Sem permissão')
    query = select(Empresa).where(Empresa.singleton == 1)
    if exigir_ativa:
        query = query.where(Empresa.ativa.is_(True))
    if bloquear:
        query = query.with_for_update(read=not exclusiva)
    empresa = db.scalar(query.execution_options(populate_existing=True))
    if empresa is None:
        raise SemPermissao('Sem organização ativa')
    return empresa


def _filial_exclusiva(db, ator, filial_id, *, serializar_empresa=False, exigir_empresa_ativa=False):
    empresa = _empresa_administrada(db, ator, exclusiva=serializar_empresa, exigir_ativa=exigir_empresa_ativa)
    unidade = db.scalar(select(Filial).where(
        Filial.id == filial_id, Filial.empresa_id == empresa.id,
    ).with_for_update().execution_options(populate_existing=True))
    if unidade is None:
        raise RecursoNaoEncontrado('Filial não encontrada')
    return unidade


def _conferir_versao(filial, esperada):
    atual = filial.atualizado_em
    if atual.tzinfo is None:
        atual = atual.replace(tzinfo=timezone.utc)
    if esperada is not None and atual != esperada:
        raise ConflitoGestaoFilial('A filial foi alterada. Atualize a lista e confira os dados antes de tentar novamente.')


def _registrar_alteracao(filial):
    filial.atualizado_em = datetime.now(timezone.utc)


def _impedir_reservas_abertas(db, filial_id, usuario_id=None):
    from app.services.agendamento import agora_local
    agora = agora_local()
    periodo_aberto = or_(
        Agendamento.data > agora.date(),
        and_(Agendamento.data == agora.date(), Agendamento.hora_fim > agora.time().replace(tzinfo=None)),
    )
    query = select(Agendamento.id).where(
        Agendamento.filial_id == filial_id,
        or_(Agendamento.status == 'em_atendimento', and_(
            Agendamento.status.notin_(('cancelado', 'concluido', 'nao_compareceu')), periodo_aberto,
        )),
    )
    if usuario_id is not None:
        query = query.where(Agendamento.barbeiro_id == usuario_id)
    if db.scalar(query.limit(1)) is not None:
        raise ConflitoGestaoFilial('Há agendamentos futuros ativos ou atendimentos em andamento nesta filial')


def definir_vinculo(db, ator, filial_id, usuario_id, ativo):
    with transacao_escrita(db):
        filial = _filial_exclusiva(db, ator, filial_id)
        alvo = db.scalar(select(Usuario).where(Usuario.id == usuario_id).with_for_update(read=True).execution_options(populate_existing=True))
        if alvo is None:
            raise RecursoNaoEncontrado('Usuário não encontrado')
        vinculo = db.scalar(select(UsuarioFilial).where(
            UsuarioFilial.usuario_id == usuario_id, UsuarioFilial.filial_id == filial_id,
        ).with_for_update().execution_options(populate_existing=True))
        mudou = vinculo is None or vinculo.ativo != ativo
        if ativo:
            if not filial.ativa or not filial.empresa.ativa or not alvo.ativo:
                raise ConflitoGestaoFilial('Filial, empresa e usuário precisam estar ativos')
            if vinculo is None:
                vinculo = UsuarioFilial(usuario_id=usuario_id, filial_id=filial_id, ativo=True)
                db.add(vinculo)
            elif not vinculo.ativo:
                vinculo.ativo = True
        else:
            if vinculo is None:
                raise RecursoNaoEncontrado('Vínculo não encontrado')
            # Verifica históricos mesmo se o perfil global foi alterado.
            _impedir_reservas_abertas(db, filial_id, usuario_id)
            if vinculo.ativo:
                vinculo.ativo = False
        if mudou and alvo.perfil == PerfilEnum.ADMIN:
            # Bloqueia novos logins antes de invalidar a confiança e os desafios.
            try:
                db.scalar(select(Usuario.id).where(Usuario.id == usuario_id).with_for_update(nowait=True))
            except OperationalError as exc:
                if (getattr(exc.orig, 'pgcode', None) or getattr(exc.orig, 'sqlstate', None)) == '55P03':
                    raise ConflitoGestaoFilial('Cadastro em uso. Aguarde e tente novamente') from exc
                raise
            sessoes_equipe.revogar_todas(db, alvo.id)
    recarregar_confirmado(db, vinculo)
    return vinculo


def listar_gestao(db, ator):
    empresa = _empresa_administrada(db, ator, bloquear=False)
    return db.scalars(select(Filial).where(Filial.empresa_id == empresa.id)
                      .order_by(Filial.ativa.desc(), Filial.nome, Filial.id)).all()


def cadastrar_filial(db, ator, dados):
    endereco = dados.endereco or None
    assinatura = sha256(json.dumps([dados.nome, endereco], ensure_ascii=False).encode()).hexdigest()
    with transacao_escrita(db):
        empresa = _empresa_administrada(db, ator, exclusiva=True)
        filial = db.get(Filial, dados.chave_idempotencia)
        if filial is None:
            filial = Filial(id=dados.chave_idempotencia, empresa_id=empresa.id,
                            nome=dados.nome, endereco=endereco, ativa=True,
                            agenda_publica=False, assinatura_cadastro=assinatura)
            db.add(filial)
        elif filial.empresa_id != empresa.id or filial.assinatura_cadastro != assinatura:
            raise ConflitoGestaoFilial('Esta chave de cadastro já foi usada com outros dados.')
    recarregar_confirmado(db, filial)
    return filial


def desativar_filial(db, ator, filial_id, atualizado_em_esperado=None):
    with transacao_escrita(db):
        filial = _filial_exclusiva(db, ator, filial_id, serializar_empresa=True, exigir_empresa_ativa=True)
        if not filial.ativa:
            return
        _conferir_versao(filial, atualizado_em_esperado)
        _impedir_reservas_abertas(db, filial_id)
        outra_ativa = db.scalar(select(Filial.id).where(
            Filial.empresa_id == filial.empresa_id, Filial.ativa.is_(True), Filial.id != filial_id,
        ).limit(1))
        if outra_ativa is None:
            raise ConflitoGestaoFilial('Mantenha pelo menos uma filial ativa na organização.')
        filial.ativa = False
        filial.agenda_publica = False
        _registrar_alteracao(filial)


def reativar_filial(db, ator, filial_id, dados):
    with transacao_escrita(db):
        filial = _filial_exclusiva(db, ator, filial_id, serializar_empresa=True, exigir_empresa_ativa=True)
        if not filial.ativa:
            _conferir_versao(filial, dados.atualizado_em_esperado)
            filial.ativa = True
            filial.agenda_publica = False
            _registrar_alteracao(filial)
    recarregar_confirmado(db, filial)
    return filial


def _aplicar_agenda_publica(db, filial, dados):
    if dados.agenda_publica:
        from app.services.horarios_filial import _dias
        if not filial.ativa:
            raise ConflitoGestaoFilial('Reative a filial antes de habilitar o agendamento online.')
        dias = _dias(db, filial.id)
        if {dia.dia_semana for dia in dias} != set(range(7)) or all(dia.fechado for dia in dias):
            raise ConflitoGestaoFilial('Configure o expediente semanal com pelo menos um dia aberto.')
    filial.endereco = dados.endereco or None
    filial.agenda_publica = dados.agenda_publica


def editar_filial(db, ator, filial_id, dados):
    with transacao_escrita(db):
        filial = _filial_exclusiva(db, ator, filial_id, exigir_empresa_ativa=True)
        if (filial.nome, filial.endereco, filial.agenda_publica) != (
            dados.nome, dados.endereco or None, dados.agenda_publica,
        ):
            _conferir_versao(filial, dados.atualizado_em_esperado)
            _aplicar_agenda_publica(db, filial, dados)
            filial.nome = dados.nome
            _registrar_alteracao(filial)
    recarregar_confirmado(db, filial)
    return filial


def configurar_agenda_publica(db, ator, filial_id, dados):
    with transacao_escrita(db):
        filial = _filial_exclusiva(db, ator, filial_id, exigir_empresa_ativa=True)
        if not filial.ativa:
            raise ConflitoGestaoFilial('Selecione uma filial ativa para configurar o agendamento online.')
        if (filial.endereco, filial.agenda_publica) != (dados.endereco or None, dados.agenda_publica):
            _conferir_versao(filial, dados.atualizado_em_esperado)
            _aplicar_agenda_publica(db, filial, dados)
            _registrar_alteracao(filial)
    recarregar_confirmado(db, filial)
    return filial


def consultar_vinculos(db, ator, filial_id):
    ator = filiais.usuario_atual(db, ator)
    if ator.perfil != PerfilEnum.ADMIN:
        raise SemPermissao('Sem permissão')
    if db.get(Filial, filial_id) is None:
        raise RecursoNaoEncontrado('Filial não encontrada')
    return db.scalars(select(UsuarioFilial).where(UsuarioFilial.filial_id == filial_id).order_by(UsuarioFilial.usuario_id)).all()
