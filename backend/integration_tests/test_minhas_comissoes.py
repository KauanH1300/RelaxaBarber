from datetime import datetime, timedelta, timezone
from decimal import Decimal
from urllib.parse import urlencode
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.orm import Session

from test_complementos_agenda import cabecalhos_sessao
from test_financeiro_persistencia import data, financeiro, legado
from test_repasses import INICIO, FIM, api, caso, caso_base, pronto, usuario
from test_seguranca_horarios import chamar


def consultar(api, caso, perfil='barbeiro', **filtros):
    from app.core.security import criar_token

    params = {'filial_id': caso['filial'], 'inicio': INICIO, 'fim': FIM} | filtros
    headers = cabecalhos_sessao(criar_token(caso['atores'][perfil])) if perfil else []
    return chamar(api, f'/repasses/minhas-comissoes?{urlencode(params)}', cabecalhos=headers)


def adicionar_venda(db, caso, profissional, descricao):
    from app.models import Comanda, ItemComanda
    from app.services import comissoes

    comanda_id, produto_id, item_id = uuid4(), uuid4(), uuid4()
    params = {'filial': caso['filial'], 'profissional': profissional,
              'comanda': comanda_id, 'produto': produto_id, 'item': item_id, 'descricao': descricao}
    db.execute(text("""INSERT INTO produtos_estoque
        (id, filial_id, nome, unidade, venda, consumo, custo, preco_venda, estoque_minimo)
        VALUES (:produto, :filial, :descricao, 'un', true, false, 1, 10, 0)"""), params)
    db.execute(text("""INSERT INTO comandas
        (id, filial_id, barbeiro_id, tipo, status, data_abertura, comissoes_ativas, valor_total)
        VALUES (:comanda, :filial, :profissional, 'avulsa', 'aberta', '2099-01-15T12:00:00Z', true, 10)"""), params)
    db.execute(text("""INSERT INTO itens_comanda
        (id, comanda_id, comanda_tipo, filial_id, produto_id, tipo, descricao,
         quantidade, preco_unitario, custo_snapshot, comissao_percentual_snapshot)
        VALUES (:item, :comanda, 'avulsa', :filial, :produto, 'produto', :descricao, 1, 10, 1, 20)"""), params)
    comanda, item = db.get(Comanda, comanda_id), db.get(ItemComanda, item_id)
    comissoes.fixar(db, comanda, item, profissional)
    comissoes.registrar(db, comanda, Decimal('0'), 'inclusao')
    return item_id


def test_consulta_servicos_produtos_paginacao_e_escopo(api, pg, pronto):
    with Session(pg) as db, db.begin():
        propria = adicionar_venda(db, pronto, pronto['user'], 'Produto próprio')
        alheia = adicionar_venda(db, pronto, pronto['other'], 'Produto de outro barbeiro')

    status, primeira = consultar(api, pronto, limite=1)
    assert status == 200
    assert primeira['total'] == 2
    assert {campo: Decimal(primeira[campo]) for campo in ('gerada', 'disponivel', 'paga')} == {
        'gerada': Decimal('8.10'), 'disponivel': Decimal('2'), 'paga': Decimal('0'),
    }
    status, segunda = consultar(api, pronto, limite=1, pagina=2)
    assert status == 200
    itens = primeira['itens'] + segunda['itens']
    assert {item['tipo'] for item in itens} == {'servico', 'produto'}
    assert str(propria) in {item['id'] for item in itens}
    assert str(alheia) not in {item['id'] for item in itens}
    status, outro = consultar(api, pronto, perfil='outro')
    assert status == 200
    assert [item['id'] for item in outro['itens']] == [str(alheia)]

    status, filtrada = consultar(api, pronto, situacao='aguardando_cliente')
    assert status == 200
    assert filtrada['total'] == 1
    assert filtrada['itens'][0]['id'] == str(propria)
    assert filtrada['gerada'] == primeira['gerada']
    status, vazia = consultar(api, pronto, inicio='2099-02-01', fim='2099-02-28')
    assert status == 200 and vazia['total'] == 0 and vazia['itens'] == []


def test_consulta_liquida_estorno_de_repasse(api, runtime_pg, pronto):
    from app.models import Comanda
    from app.services import comissoes, repasses

    with Session(runtime_pg, expire_on_commit=False) as db:
        admin = usuario(db, pronto)
        filial, profissional = pronto['filial'], pronto['user']
        fechamento = repasses.fechar(db, admin, filial, profissional, INICIO, FIM, uuid4())
        fechamento_id = UUID(fechamento['id'])
        data_pagamento = datetime.now(timezone.utc) - timedelta(seconds=5)
        pagamento = repasses.pagar(db, admin, filial, profissional, fechamento_id,
                                   Decimal('1'), 'pix', data_pagamento, uuid4())
        repasses.estornar(db, admin, filial, profissional, fechamento_id, UUID(pagamento['id']),
                          Decimal('.50'), 'Correção', uuid4())
    status, resumo = consultar(api, pronto)
    assert status == 200
    assert Decimal(resumo['disponivel']) == Decimal('1.50')
    assert Decimal(resumo['paga']) == Decimal('.50')
    assert resumo['itens'][0]['situacao'] == 'parcialmente_repassada'

    with Session(runtime_pg) as db, db.begin():
        comanda = db.get(Comanda, pronto['comanda'])
        comissoes.registrar(db, comanda, Decimal('0'), 'estorno', pronto['atores']['admin'], uuid4())
    status, resumo = consultar(api, pronto)
    assert status == 200
    assert resumo['bloqueado']
    assert Decimal(resumo['disponivel']) == 0
    assert Decimal(resumo['paga']) == Decimal('.50')
    assert resumo['itens'][0]['situacao'] == 'conciliacao'


def test_barbeiro_nao_pode_escolher_profissional_nem_operar_repasses(api, pronto):
    from app.core.security import criar_token

    assert consultar(api, pronto, perfil=None)[0] == 401
    for perfil in ('admin', 'recepcao', 'barbeiro_chefe'):
        assert consultar(api, pronto, perfil=perfil)[0] == 403
    assert consultar(api, pronto, filial_id=pronto['outra_filial'])[0] == 403
    assert consultar(api, pronto, profissional_id=pronto['other'])[0] == 422
    assert consultar(api, pronto, inicio=FIM, fim=INICIO)[0] == 422
    assert consultar(api, pronto, pagina=0)[0] == 422

    headers = cabecalhos_sessao(criar_token(pronto['user'])) + [('idempotency-key', str(uuid4()))]
    query = urlencode({'filial_id': pronto['filial'], 'inicio': INICIO, 'fim': FIM})
    administrativo = f"/repasses/profissionais/{pronto['other']}"
    assert chamar(api, f'{administrativo}?{query}', cabecalhos=headers)[0] == 403
    admin_headers = cabecalhos_sessao(criar_token(pronto['atores']['admin']))
    assert chamar(api, f"/repasses/profissionais/{pronto['user']}?{query}", cabecalhos=admin_headers)[0] == 200
    for caminho, metodo, corpo in (
        (f"/comissoes/comandas/{pronto['comanda']}/historico", 'GET', None),
        (f"/comissoes/profissionais/{pronto['user']}", 'PUT',
         {'servico_id': str(pronto['service']), 'percentual': '50'}),
        (f'{administrativo}/fechamentos', 'POST', {'inicio': str(INICIO), 'fim': str(FIM)}),
        (f'{administrativo}/fechamentos/{uuid4()}/pagamentos', 'POST',
         {'valor': '1', 'metodo': 'pix', 'data_pagamento': datetime.now(timezone.utc).isoformat()}),
        (f'{administrativo}/fechamentos/{uuid4()}/pagamentos/{uuid4()}/estornos', 'POST',
         {'valor': '1', 'motivo': 'Teste de autorização'}),
    ):
        assert chamar(api, f"{caminho}?filial_id={pronto['filial']}", method=metodo,
                      dados=corpo, cabecalhos=headers)[0] == 403
