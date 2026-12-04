"""Ciclo administrativo por HTTP, com sessões e dados fictícios em memória."""
import asyncio
from datetime import time
from urllib.parse import urlencode
from uuid import UUID, uuid4

import pytest

from test_filiais import http_app, request, unidades  # noqa: F401


@pytest.fixture
def chamar(http_app, unidades):
    from app.core.security import criar_token

    def executar(rota, metodo='GET', payload=None, perfil='admin'):
        token = criar_token(unidades.users[perfil].id) if perfil else None
        return asyncio.run(request(http_app, rota, token, metodo, payload))
    return executar


def cadastrar(chamar, nome='Nova filial'):
    dados = dict(nome=nome, endereco='Rua QA', chave_idempotencia=str(uuid4()))
    status, filial = chamar('/filiais', 'POST', dados)
    assert status == 201
    return dados, filial


def versao(filial):
    return {'atualizado_em_esperado': filial['atualizado_em']}


def test_cadastro_idempotente_sem_herdar_dados(chamar, unidades):
    from app.models import Agendamento, Filial, FilialHorario, UsuarioFilial
    from app.services import reserva_publica
    dados, filial = cadastrar(chamar)
    assert filial['ativa'] and not filial['agenda_publica']
    assert chamar('/filiais', 'POST', dados) == (201, filial)
    assert chamar('/filiais', 'POST', dados | {'nome': 'Outra'})[0] == 409
    assert chamar('/filiais', 'POST', dados | {'agenda_publica': True})[0] == 422
    assert chamar('/filiais', 'POST', dados | {'chave_idempotencia': str(uuid4()), 'nome': '  '})[0] == 422
    ident = UUID(filial['id'])
    assert all(unidades.db.query(modelo).filter_by(filial_id=ident).count() == 0
               for modelo in (UsuarioFilial, FilialHorario, Agendamento))
    assert unidades.db.get(Filial, ident).empresa_id == unidades.a.empresa_id
    assert ident not in {f.id for f in reserva_publica.listar_filiais_publicas(unidades.db)}


def test_edicao_tem_versao_e_agenda_exige_expediente(chamar, unidades):
    from app.models import FilialHorario
    from app.services import reserva_publica
    _, filial = cadastrar(chamar)
    ident = filial['id']
    rota = f'/filiais/{ident}'
    dados = {'nome': 'Editada', 'endereco': 'Rua nova', 'agenda_publica': True, **versao(filial)}
    assert chamar(rota, 'PUT', dados)[0] == 409
    unidades.db.add_all([FilialHorario(filial_id=UUID(ident), dia_semana=dia, fechado=False,
                        hora_inicio=time(8), hora_fim=time(17)) for dia in range(7)])
    unidades.db.commit()
    status, editada = chamar(rota, 'PUT', dados)
    assert status == 200 and editada['nome'] == 'Editada' and editada['id'] == ident
    assert chamar(rota, 'PUT', dados) == (200, editada)
    assert chamar(rota, 'PUT', dados | {'nome': 'Sobrescrita'})[0] == 409
    assert UUID(ident) in {f.id for f in reserva_publica.listar_filiais_publicas(unidades.db)}
    assert chamar(rota + '/agenda-publica', 'PUT', {'endereco': 'Outro', 'agenda_publica': False, **versao(filial)})[0] == 409


def test_desativa_edita_e_reativa_preservando_vinculos(chamar, unidades):
    from app.models import UsuarioFilial
    _, filial = cadastrar(chamar)
    ident = filial['id']
    rota = f'/filiais/{ident}'
    vinculo = UsuarioFilial(filial_id=UUID(ident), usuario_id=unidades.users['recepcao'].id)
    unidades.db.add(vinculo)
    unidades.db.commit()
    assert chamar(rota + '?' + urlencode(versao(filial)), 'DELETE')[0] == 204
    ativas = chamar('/filiais')[1]
    assert ident not in {f['id'] for f in ativas}
    assert chamar(rota + '/horarios')[0] == 403
    inativa = next(f for f in chamar('/filiais/gestao')[1] if f['id'] == ident)
    assert not inativa['ativa']
    status, editada = chamar(rota, 'PUT', dict(nome='Renomeada', agenda_publica=False, **versao(inativa)))
    assert status == 200 and not editada['ativa']
    assert chamar(rota + '/reativacao', 'PUT', versao(inativa))[0] == 409
    status, reativada = chamar(rota + '/reativacao', 'PUT', versao(editada))
    assert status == 200 and reativada['ativa'] and not reativada['agenda_publica']
    assert chamar(rota + '/reativacao', 'PUT', versao(editada)) == (200, reativada)
    assert chamar(rota + '?' + urlencode(versao(filial)), 'DELETE')[0] == 409
    assert unidades.db.get(UsuarioFilial, vinculo.id).ativo
    assert ident in {f['id'] for f in chamar('/filiais', perfil='recepcao')[1]}


def test_desativacao_respeita_reservas_e_ultima_ativa(chamar, unidades):
    rota = f'/filiais/{unidades.a.id}'
    status, erro = chamar(rota, 'DELETE')
    assert status == 409 and 'agendamentos' in erro['detail']
    for reserva in unidades.bookings.values():
        reserva.status = 'cancelado'
    unidades.db.commit()
    assert chamar(rota, 'DELETE')[0] == 204
    status, erro = chamar(f'/filiais/{unidades.b.id}', 'DELETE')
    assert status == 409 and 'pelo menos uma' in erro['detail']


@pytest.mark.parametrize('perfil', ['recepcao', 'barbeiro', 'barbeiro_chefe', None])
def test_mutacoes_e_inativas_restritas_a_administrador(chamar, perfil, unidades):
    rota = f'/filiais/{unidades.a.id}'
    chave = str(uuid4())
    data = '2026-01-01T00:00:00Z'
    for caminho, metodo, payload in [
        ('/filiais/gestao', 'GET', None),
        ('/filiais', 'POST', dict(nome='A', chave_idempotencia=chave)),
        (rota, 'PUT', dict(nome='A', agenda_publica=False, atualizado_em_esperado=data)),
        (rota, 'DELETE', None),
        (rota + '/reativacao', 'PUT', dict(atualizado_em_esperado=data)),
    ]:
        assert chamar(caminho, metodo, payload, perfil)[0] == (403 if perfil else 401)
