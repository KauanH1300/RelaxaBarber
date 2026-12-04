from decimal import Decimal
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4
from sqlalchemy.orm import Session

from test_financeiro_http import api, preparar_pagamento
from test_repasses import caso, pronto, usuario
from test_financeiro_servicos import caso as caso_base
from test_financeiro_persistencia import data, financeiro, legado
from test_complementos_agenda import cabecalhos_sessao
from test_seguranca_horarios import chamar


def test_dashboard_saldos_por_origem_sem_confundir_caixa(api, pg, runtime_pg, pronto):
    from app.core.security import criar_token
    s = pronto
    headers = cabecalhos_sessao(criar_token(s['atores']['admin']))
    rota = f"/gerencial/resumo?filial_id={s['filial']}&inicio=2099-01-01&fim=2099-01-03"
    status, dados = chamar(api, rota, cabecalhos=headers)
    assert status == 200, dados
    assert Decimal(dados['a_receber_clientes']) == Decimal('30.50')
    assert Decimal(dados['comissoes_a_pagar']) == Decimal('2')
    assert Decimal(dados['comissoes_aguardando_cliente']) == Decimal('4.10')
    assert len(dados['periodos']) == 3
    assert all(Decimal(p['faturado']) == 0 for p in dados['periodos'])
    assert dados['formas_pagamento'] == []
    assert dados['composicao'] == {'servicos': '0.00', 'produtos': '0.00'}
    assert dados['desempenho']['servicos_realizados'] == 1
    assert dados['desempenho']['produtos_vendidos'] == 0
    assert sum(c['quantidade'] for c in dados['desempenho']['movimento']) == dados['indicadores']['concluidos']
    assert dados['desempenho']['estados_agenda'] == {'concluido': 1}
    status, filtrado = chamar(api, rota + f"&profissional_id={s['other']}", cabecalhos=headers)
    assert status == 200
    assert Decimal(filtrado['a_receber_clientes']) == 0
    assert Decimal(filtrado['comissoes_a_pagar']) == 0

    from app.services import repasses
    from datetime import date
    with Session(runtime_pg, expire_on_commit=False) as db:
        ator = usuario(db, s)
        fechamento = UUID(repasses.fechar(db, ator, s['filial'], s['user'],
                                         date(2099, 1, 1), date(2099, 1, 3), uuid4())['id'])
        pagamento = repasses.pagar(db, ator, s['filial'], s['user'], fechamento, Decimal('1'), 'pix',
                                  datetime.now(timezone.utc) - timedelta(seconds=5), uuid4())
        repasses.estornar(db, ator, s['filial'], s['user'], fechamento, UUID(pagamento['id']),
                          Decimal('0.50'), 'Correção de teste', uuid4())
    status, consolidado = chamar(api, rota, cabecalhos=headers)
    assert status == 200, consolidado
    assert Decimal(consolidado['comissoes_a_pagar']) == Decimal('1.50')
    assert Decimal(consolidado['comissoes']['paga']) == Decimal('0.50')

    efetiva = datetime.now(timezone.utc) - timedelta(seconds=10)
    preparar_pagamento(pg, s, valor='10.00', forma='pix', recebido_em=efetiva.isoformat())
    from zoneinfo import ZoneInfo
    dia = efetiva.astimezone(ZoneInfo('America/Recife')).date()
    rota_caixa = f"/gerencial/resumo?filial_id={s['filial']}&inicio={dia}&fim={dia}"
    status, caixa = chamar(api, rota_caixa, cabecalhos=headers)
    assert status == 200, caixa
    assert caixa['formas_pagamento'] == [{'forma': 'pix', 'recebido': '10.00'}]
    assert Decimal(caixa['indicadores']['recebido']) == Decimal('10')
    from test_concorrencia import insert
    with pg.begin() as conn:
        insert(conn, s, day='2099-01-02', status='concluido', professional=s['other'])
    status, sem_comanda = chamar(api, rota + f"&profissional_id={s['other']}", cabecalhos=headers)
    assert status == 200, sem_comanda
    assert sem_comanda['desempenho']['servicos_realizados'] is None
    assert sem_comanda['desempenho']['atendimentos_sem_base_servicos'] == 1
    assert sem_comanda['indicadores']['concluidos'] == 1


def test_financeiro_vendas_usa_snapshot_historico_e_mesmo_fechamento(api, pg, runtime_pg, pronto):
    from app.core.security import criar_token
    from app.services import financeiro as service
    from sqlalchemy import text
    from zoneinfo import ZoneInfo
    s = pronto
    # O snapshot de 20% permanece válido, mesmo com o catálogo alterado depois.
    with pg.begin() as conn:
        conn.execute(text('UPDATE servicos SET comissao_padrao=80 WHERE id=:service'), s)
        conn.execute(text("UPDATE agendamentos SET status='em_atendimento' WHERE id=:agendamento"), s)
        conn.execute(text("UPDATE comandas SET status='aberta',data_fechamento=NULL WHERE id=:comanda"), s)
    with Session(runtime_pg) as db:
        resultado = service.fechar_comanda(s['comanda'], db=db, usuario=usuario(db, s), filial_id=s['filial'],
            chave_idempotencia=uuid4(), pagamentos=[dict(valor=Decimal('30.50'), forma='pix', confirmado=True,
                recebido_em=datetime.now(timezone.utc) - timedelta(seconds=5))])
        dia = resultado.registrado_em.astimezone(ZoneInfo('America/Recife')).date()
    headers = cabecalhos_sessao(criar_token(s['atores']['admin']))
    rota = f"/gerencial/resumo?filial_id={s['filial']}&inicio={dia}&fim={dia}"
    status, dados = chamar(api, rota, cabecalhos=headers)
    assert status == 200, dados
    valores = dados['financeiro']
    assert Decimal(valores['faturado']) == Decimal('30.50')
    assert Decimal(valores['comissoes_vendas']) == Decimal('6.10')
    assert Decimal(valores['receita_apos_comissoes']) == Decimal('24.40')
    assert Decimal(dados['comissoes']['gerada']) == 0  # Origem em 2099, não no fechamento atual.
    assert dados['financeiro_periodos'][0]['comissoes_vendas'] == valores['comissoes_vendas']
    assert dados['financeiro_periodos'][0]['receita_apos_comissoes'] == valores['receita_apos_comissoes']
    profissional = next(p for p in dados['profissionais'] if p['id'] == str(s['user']))
    assert profissional['ticket_medio'] == '30.50'
    assert profissional['base_ticket'] == 1
    assert profissional['concluidos'] == 0  # Ticket não divide pelo número de concluídos em outra base.
    status, outro = chamar(api, rota + f"&profissional_id={s['other']}", cabecalhos=headers)
    assert status == 200, outro
    assert Decimal(outro['financeiro']['comissoes_vendas']) == 0
    assert Decimal(outro['financeiro']['faturado']) == 0
    status, _, corpo = chamar(api, rota + '&formato=csv', cabecalhos=headers, resposta_bruta=True)
    assert status == 200
    assert 'financeiro_periodos' in corpo.decode('utf-8-sig')
    assert 'receita_apos_comissoes' in corpo.decode('utf-8-sig')
    rota_hist = rota.replace('/resumo?', '/historico?') + '&tipo=fechamento'
    status, historico = chamar(api, rota_hist, cabecalhos=headers)
    assert status == 200, historico
    assert historico['itens'][0]['autor_nome'] == 'admin'
    assert historico['itens'][0]['contexto']['execucao_automatica'] is False
