"""Projeções de leitura sobre eventos e alocações já registrados."""
from collections import defaultdict
from decimal import Decimal

from sqlalchemy import text


ZERO = Decimal('0.00')


def situacao_comissao(saldo):
    if saldo['requer_conciliacao']:
        return 'conciliacao'
    gerada, liberada, paga = (saldo[campo] for campo in ('gerada', 'liberada', 'paga'))
    if not gerada:
        return 'sem_comissao'
    if paga:
        return 'repassada' if paga == gerada else 'parcialmente_repassada'
    if not liberada:
        return 'aguardando_cliente'
    return 'parcialmente_liberada' if liberada < gerada else 'a_pagar'


def detalhes_por_evento(db, estados, filial, profissional):
    linhas = db.execute(text('''
        SELECT e.id, c.id comanda_id, cliente.nome cliente, i.descricao, i.tipo,
               e.base, e.percentual, e.operacao
        FROM public.eventos_comissao e
        JOIN public.comandas c ON c.id=e.comanda_id AND c.filial_id=e.filial_id
        JOIN public.itens_comanda i ON i.id=e.item_id AND i.comanda_id=c.id
        LEFT JOIN public.clientes cliente ON cliente.id=c.cliente_id
        WHERE e.id=ANY(CAST(:eventos AS uuid[]))
          AND e.filial_id=:filial AND e.profissional_id=:profissional
    '''), {'eventos': [str(estado.evento_id) for estado in estados],
           'filial': filial, 'profissional': profissional}).mappings().all()
    return {linha['id']: linha for linha in linhas}


def detalhar_comandas(db, estados, pago_por_item, filial, profissional):
    detalhes = detalhes_por_evento(db, estados, filial, profissional)
    comandas = {}
    for estado in estados:
        linha = detalhes[estado.evento_id]
        comanda = comandas.setdefault(linha['comanda_id'], {
            'comanda_id': linha['comanda_id'], 'origem': estado.origem, 'cliente': linha['cliente'],
            'gerada': ZERO, 'liberada': ZERO, 'paga': ZERO, 'a_pagar': ZERO,
            'requer_conciliacao': False, 'estorno_cliente': False, 'itens': [],
        })
        pago = pago_por_item.get(estado.item_id, ZERO)
        comanda['gerada'] += estado.gerada
        comanda['liberada'] += estado.liberada
        comanda['paga'] += pago
        comanda['a_pagar'] += max(ZERO, estado.liberada - pago)
        comanda['requer_conciliacao'] |= pago > estado.liberada
        comanda['estorno_cliente'] |= linha['operacao'] == 'estorno'
        comanda['itens'].append({
            'item_id': estado.item_id, 'descricao': linha['descricao'], 'tipo': linha['tipo'],
            'base': linha['base'], 'percentual': linha['percentual'],
            'gerada': estado.gerada, 'liberada': estado.liberada,
        })
    for comanda in comandas.values():
        comanda['situacao'] = situacao_comissao(comanda)
    return sorted(comandas.values(), key=lambda item: (item['origem'], item['comanda_id']), reverse=True)


def alocacoes_por_pagamento(db, filial, profissional):
    linhas = db.execute(text('''
        SELECT a.pagamento_id, p.item_id, e.comanda_id, i.descricao, p.origem, a.valor,
               COALESCE((SELECT sum(x.valor) FROM public.alocacoes_estorno_repasse x
                         WHERE x.pagamento_id=a.pagamento_id AND x.parcela_id=a.parcela_id),0) estornado
        FROM public.alocacoes_repasse a
        JOIN public.parcelas_repasse p ON p.id=a.parcela_id AND p.fechamento_id=a.fechamento_id
        JOIN public.eventos_comissao e ON e.id=p.evento_id AND e.item_id=p.item_id
          AND e.filial_id=p.filial_id AND e.profissional_id=p.profissional_id
        JOIN public.itens_comanda i ON i.id=p.item_id AND i.comanda_id=e.comanda_id
        WHERE p.filial_id=:filial AND p.profissional_id=:profissional
        ORDER BY p.origem DESC, e.comanda_id, p.item_id
    '''), {'filial': filial, 'profissional': profissional}).mappings()
    por_pagamento = defaultdict(list)
    for linha in linhas:
        item = dict(linha)
        pagamento_id = item.pop('pagamento_id')
        item['liquido'] = item['valor'] - item['estornado']
        por_pagamento[pagamento_id].append(item)
    return por_pagamento
