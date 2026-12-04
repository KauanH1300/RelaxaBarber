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
