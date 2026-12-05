from datetime import date, datetime, time
from decimal import Decimal
from types import SimpleNamespace as Registro
from uuid import uuid4
from zoneinfo import ZoneInfo
import pytest


def test_agrega_descontos_cortesia_avulsa_sem_confundir_caixa_e_faturamento():
    from app.services.gerencial import apurar

    fuso = ZoneInfo('America/Recife')
    dia = date(2026, 11, 19)
    ontem = date(2026, 11, 18)
    barbeiro, cliente = uuid4(), uuid4()
    servico = Registro(id=uuid4(), ativo=True, tipo='servico', servico_id=uuid4(),
                       descricao='Corte', quantidade=2, preco_unitario=Decimal('30.00'),
                       desconto_tipo='valor', desconto_valor=Decimal('10.00'))
    cortesia = Registro(id=uuid4(), ativo=True, tipo='servico', servico_id=uuid4(),
                        descricao='Cortesia', quantidade=1, preco_unitario=Decimal('25.00'),
                        desconto_tipo='cortesia', desconto_valor=Decimal('0.00'))
    produto = Registro(id=uuid4(), ativo=True, tipo='produto', descricao='Pomada', quantidade=1, preco_unitario=Decimal('50.00'))
    atendimento = Registro(tipo='agendada', barbeiro_id=barbeiro, itens=[servico, cortesia, produto],
                           desconto_tipo='percentual', desconto_valor=Decimal('10.00'))
    avulsa = Registro(tipo='avulsa', barbeiro_id=None, itens=[produto],
                      desconto_tipo='nenhum', desconto_valor=Decimal('0.00'))
    instante = datetime.combine(dia, time(9), fuso)
    fechamentos = [(Registro(total=Decimal('90.00'), registrado_em=instante), atendimento),
                   (Registro(total=Decimal('50.00'), registrado_em=instante), avulsa)]
    caixa = [(barbeiro, ontem, Decimal('30.00'), Decimal('0.00')),
             (barbeiro, dia, Decimal('0.00'), Decimal('5.50'))]
    agenda = [Registro(status=s, data=dia, hora_inicio=time(9), barbeiro_id=barbeiro, cliente_id=cliente)
              for s in ('concluido', 'concluido', 'cancelado', 'nao_compareceu')]
    dados = apurar(fechamentos, caixa, agenda, fuso, 'dia')
    i = dados['indicadores']
    assert (i['bruto'], i['faturado'], i['recebido_liquido']) == (Decimal('185'), Decimal('140'), Decimal('24.50'))
    assert (i['concluidos'], i['clientes'], i['base_ticket'], i['ticket_medio']) == (2, 1, 1, Decimal('90'))
    assert i['taxa_cancelamento'] == i['taxa_falta'] == Decimal('25')
    assert dados['dias'] == {dia.weekday(): 2}
    assert dados['horarios'] == {9: 2}
    assert dados['desempenho']['movimento'] == [{'dia_semana': dia.weekday(), 'hora': 9, 'quantidade': 2}]
    assert dados['desempenho']['estados_agenda'] == {'cancelado': 1, 'concluido': 2, 'nao_compareceu': 1}
    assert dados['desempenho']['produtos_vendidos'] == 2
    assert dados['profissionais'][barbeiro]['base_ticket'] == 1
    assert dados['profissionais'][barbeiro]['valor_ticket'] == Decimal('90')
    assert dados['periodos'][0]['periodo'] == ontem
    assert dados['periodos'][0]['faturado'] == 0
    assert dados['composicao'] == {'servicos': Decimal('45'), 'produtos': Decimal('95')}
    assert sum(p['faturado'] for p in dados['produtos']) == Decimal('95')
    assert {s['nome']: (s['quantidade'], s['faturado']) for s in dados['servicos']} == {
        'Corte': (2, Decimal('45')), 'Cortesia': (1, Decimal('0')),
    }


def venda_com_snapshot():
    fuso = ZoneInfo('America/Recife')
    instante = datetime(2026, 12, 4, 10, tzinfo=fuso)
    item = Registro(id=uuid4(), ativo=True, tipo='servico', servico_id=uuid4(), descricao='Corte',
                    quantidade=1, preco_unitario=Decimal('80'), desconto_tipo='valor', desconto_valor=Decimal('10'))
    cortesia = Registro(id=uuid4(), ativo=True, tipo='produto', descricao='Cortesia', quantidade=1,
                        preco_unitario=Decimal('20'), desconto_tipo='cortesia', desconto_valor=Decimal('0'))
    comanda = Registro(id=uuid4(), tipo='agendada', barbeiro_id=uuid4(), itens=[item, cortesia],
                       desconto_tipo='percentual', desconto_valor=Decimal('20'), comissoes_ativas=True)
    fechamento = Registro(total=Decimal('56'), registrado_em=instante, chave_idempotencia=uuid4())
    snapshot = Registro(comanda_id=comanda.id, item_id=item.id, profissional_id=comanda.barbeiro_id,
                        percentual=Decimal('25'))
    evento = Registro(comanda_id=comanda.id, item_id=item.id, profissional_id=snapshot.profissional_id,
                      percentual=snapshot.percentual, gerada=Decimal('14'), liberada=Decimal('7'),
                      chave_operacao=fechamento.chave_idempotencia)
    return fuso, fechamento, comanda, snapshot, evento


def test_financeiro_mesmas_vendas_descontos_cortesias_e_caixa_independente():
    from app.services.gerencial import apurar, apurar_financeiro
    fuso, fechamento, comanda, snapshot, evento = venda_com_snapshot()
    caixa = [(comanda.barbeiro_id, date(2026, 12, 3), Decimal('10'), Decimal('2'))]
    dados = apurar([(fechamento, comanda)], caixa, [], fuso, 'dia')
    apurar_financeiro(dados, [(fechamento, comanda)], [snapshot], [evento], fuso, 'dia')
    financeiro = dados['financeiro']
    assert financeiro['bruto'] == Decimal('100')
    assert financeiro['descontos_cortesias'] == Decimal('44')
    assert financeiro['faturado'] == Decimal('56')
    assert financeiro['recebido_liquido'] == Decimal('8')
    assert financeiro['comissoes_vendas'] == Decimal('14')
    assert financeiro['receita_apos_comissoes'] == Decimal('42')
    assert dados['financeiro_periodos'][0]['comissoes_vendas'] == 0
    assert dados['financeiro_periodos'][0]['receita_apos_comissoes'] == 0
    assert sum(p['comissoes_vendas'] for p in dados['financeiro_periodos']) == financeiro['comissoes_vendas']


@pytest.mark.parametrize('falha', ['snapshot', 'evento', 'operacao', 'profissional', 'percentual', 'excesso'])
def test_financeiro_nao_mascara_lacunas_historicas_com_zero(falha):
    from app.services.gerencial import apurar, apurar_financeiro
    fuso, fechamento, comanda, snapshot, evento = venda_com_snapshot()
    if falha == 'operacao': evento.chave_operacao = uuid4()
    if falha == 'profissional': evento.profissional_id = uuid4()
    if falha == 'percentual': evento.percentual = Decimal('90')
    if falha == 'excesso': evento.gerada = Decimal('57')
    dados = apurar([(fechamento, comanda)], [], [], fuso, 'mes')
    apurar_financeiro(dados, [(fechamento, comanda)], [] if falha == 'snapshot' else [snapshot],
                     [] if falha == 'evento' else [evento], fuso, 'mes')
    assert dados['financeiro']['comissoes_vendas'] is None
    assert dados['financeiro']['receita_apos_comissoes'] is None
    assert dados['financeiro']['comandas_comissao_indisponivel'] == 1
    assert dados['financeiro_periodos'][0]['comissoes_vendas'] is None


def test_venda_sem_comissao_ativada_preserva_zero_comprovado():
    from app.services.gerencial import apurar, apurar_financeiro
    fuso, fechamento, comanda, _, _ = venda_com_snapshot()
    comanda.comissoes_ativas = False
    dados = apurar([(fechamento, comanda)], [], [], fuso, 'semana')
    apurar_financeiro(dados, [(fechamento, comanda)], [], [], fuso, 'semana')
    assert dados['financeiro']['comissoes_vendas'] == 0
    assert dados['financeiro']['receita_apos_comissoes'] == fechamento.total


def test_comissoes_das_vendas_incluem_servico_e_produto_de_profissionais_distintos():
    from app.services.gerencial import apurar, apurar_financeiro
    fuso, fechamento, comanda, snapshot, evento = venda_com_snapshot()
    produto = comanda.itens[1]
    produto.desconto_tipo = 'nenhum'
    produto.produto_id = uuid4()
    produto.comissao_profissional_id = uuid4()
    fechamento.total = Decimal('72')  # (70 + 20) menos 20% de desconto geral.
    snapshot_produto = Registro(comanda_id=comanda.id, item_id=produto.id,
                                profissional_id=produto.comissao_profissional_id, percentual=Decimal('50'))
    evento_produto = Registro(comanda_id=comanda.id, item_id=produto.id, profissional_id=produto.comissao_profissional_id,
                              percentual=Decimal('50'), gerada=Decimal('8'), chave_operacao=fechamento.chave_idempotencia)
    dados = apurar([(fechamento, comanda)], [], [], fuso, 'dia')
    apurar_financeiro(dados, [(fechamento, comanda)], [snapshot, snapshot_produto], [evento, evento_produto], fuso, 'dia')
    assert dados['financeiro']['comissoes_vendas'] == Decimal('22')
    assert dados['financeiro']['receita_apos_comissoes'] == Decimal('50')


def test_mapa_de_calor_agrupa_pares_reais_sem_combinar_totais_independentes():
    from app.services.gerencial import apurar
    profissional, cliente = uuid4(), uuid4()
    agenda = [Registro(status=status, data=date(2026, 12, dia), hora_inicio=time(hora),
                       barbeiro_id=profissional, cliente_id=cliente)
              for dia, hora, status in [(7, 9, 'concluido'), (8, 20, 'concluido'),
                                         (8, 10, 'pendente'), (8, 9, 'cancelado')]]
    dados = apurar([], [], agenda, ZoneInfo('America/Recife'), 'dia')
    assert dados['desempenho']['movimento'] == [dict(dia_semana=0, hora=9, quantidade=1),
                                               dict(dia_semana=1, hora=20, quantidade=1)]
    assert dados['indicadores']['concluidos'] == 2
    assert dados['desempenho']['estados_agenda']['pendente'] == 1
