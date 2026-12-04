"""Consultas gerenciais por filial. As operações financeiras continuam nos serviços de origem."""
import csv
import re
from collections import Counter, defaultdict
from datetime import datetime, time, timedelta
from decimal import Decimal, ROUND_HALF_UP
from io import StringIO
from zoneinfo import ZoneInfo

from sqlalchemy import case, func, select
from sqlalchemy.orm import selectinload

from app.models import Agendamento, Comanda, ItemComanda, PerfilEnum, Usuario
from app.models.comissao import ComissaoItem, EventoComissao
from app.models.financeiro import ControleFinanceiroComanda, EstornoPagamento, FechamentoFinanceiroComanda, PagamentoComanda
from app.services import filiais, repasses
from app.services.comissoes_calculo import ratear
from app.services.errors import FilialObrigatoria, SemPermissao
from app.services.financeiro_errors import AcessoFinanceiroNegado, DadosFinanceirosInconsistentes, EntradaFinanceiraInvalida
from app.services.totais_comanda import CENTAVO, ZERO, resumo_totais, subtotal_item


def contexto(db, usuario, filial_id, inicio, fim):
    try:
        ator = filiais.usuario_atual(db, usuario)
        if ator.perfil != PerfilEnum.ADMIN:
            raise SemPermissao()
        filial = filiais.resolver_filial(db, ator, filial_id)
    except (SemPermissao, FilialObrigatoria):
        raise AcessoFinanceiroNegado() from None
    if not 0 <= (fim - inicio).days <= 365 or fim.year == 9999:
        raise EntradaFinanceiraInvalida()
    return filial


def limites(filial, inicio, fim):
    fuso = ZoneInfo(filial.fuso_horario)
    return datetime.combine(inicio, time.min, fuso), datetime.combine(fim + timedelta(days=1), time.min, fuso)


def periodo(dia, granularidade):
    if granularidade == 'mes':
        return dia.replace(day=1)
    if granularidade == 'semana':
        return dia - timedelta(days=dia.weekday())
    return dia


def moeda_media(total, quantidade):
    return (total / quantidade).quantize(CENTAVO, rounding=ROUND_HALF_UP) if quantidade else None


def fatia_financeira(bruto=ZERO, faturado=ZERO, recebido=ZERO, estornos=ZERO):
    return dict(bruto=bruto, faturado=faturado, recebido=recebido, estornos=estornos,
                recebido_liquido=recebido - estornos)


def acumular(destino, valores):
    for chave, valor in valores.items():
        destino[chave] += valor


def apurar(fechamentos, caixa, agenda, fuso, granularidade):
    total = fatia_financeira()
    series = defaultdict(fatia_financeira)
    profissionais = defaultdict(lambda: dict(fatia_financeira(), concluidos=0, base_ticket=0, valor_ticket=ZERO))
    ranking = {}
    produtos = {}
    composicao = dict(servicos=ZERO, produtos=ZERO)
    valor_ticket = ZERO
    base_ticket = 0
    for fechamento, comanda in fechamentos:
        try:
            calculo = resumo_totais(comanda.itens, comanda.desconto_tipo, comanda.desconto_valor)
        except ValueError:
            raise DadosFinanceirosInconsistentes() from None
        if calculo['total'] != fechamento.total:
            raise DadosFinanceirosInconsistentes()
        valores = fatia_financeira(bruto=calculo['total_bruto'], faturado=fechamento.total)
        dia = fechamento.registrado_em.astimezone(fuso).date()
        acumular(total, valores)
        acumular(series[periodo(dia, granularidade)], valores)
        acumular(profissionais[comanda.barbeiro_id], valores)
        if comanda.tipo == 'agendada':
            valor_ticket += fechamento.total
            base_ticket += 1
            profissionais[comanda.barbeiro_id]['valor_ticket'] += fechamento.total
            profissionais[comanda.barbeiro_id]['base_ticket'] += 1

        ativos = [item for item in comanda.itens if item.ativo]
        bases = {item.id: subtotal_item(item) for item in ativos}
        abatimentos = ratear(calculo['desconto_geral'], bases)
        for item in ativos:
            destino = ranking if item.tipo == 'servico' else produtos
            composicao['servicos' if item.tipo == 'servico' else 'produtos'] += bases[item.id] - abatimentos[item.id]
            chave = getattr(item, 'servico_id', None) or getattr(item, 'produto_id', None) or item.descricao
            linha = destino.setdefault(chave, dict(id=str(chave), nome=item.descricao, quantidade=0, faturado=ZERO))
            linha['quantidade'] += item.quantidade
            linha['faturado'] += bases[item.id] - abatimentos[item.id]

    for profissional, dia, recebido, estornos in caixa:
        valores = fatia_financeira(recebido=recebido, estornos=estornos)
        acumular(total, valores)
        acumular(series[periodo(dia, granularidade)], valores)
        acumular(profissionais[profissional], valores)

    estados = Counter(a.status for a in agenda)
    concluidos = [a for a in agenda if a.status == 'concluido']
    for atendimento in concluidos:
        profissionais[atendimento.barbeiro_id]['concluidos'] += 1
    return {
        'indicadores': dict(total, concluidos=len(concluidos), clientes=len({a.cliente_id for a in concluidos}),
                            cancelados=estados['cancelado'], faltas=estados['nao_compareceu'], agendamentos=len(agenda),
                            taxa_cancelamento=moeda_media(Decimal(estados['cancelado'] * 100), len(agenda)),
                            taxa_falta=moeda_media(Decimal(estados['nao_compareceu'] * 100), len(agenda)),
                            ticket_medio=moeda_media(valor_ticket, base_ticket), base_ticket=base_ticket),
        'periodos': [dict(valores, periodo=dia) for dia, valores in sorted(series.items())],
        'dias': dict(sorted(Counter(a.data.weekday() for a in concluidos).items())),
        'horarios': dict(sorted(Counter(a.hora_inicio.hour for a in concluidos).items())),
        'desempenho': {
            'servicos_realizados': None,
            'produtos_vendidos': sum(p['quantidade'] for p in produtos.values()),
            'movimento': [dict(dia_semana=dia, hora=hora, quantidade=qtd) for (dia, hora), qtd in
                          sorted(Counter((a.data.weekday(), a.hora_inicio.hour) for a in concluidos).items())],
            'estados_agenda': dict(sorted(estados.items())),
        },
        'servicos': list(ranking.values()),
        'produtos': list(produtos.values()),
        'composicao': composicao,
        'profissionais': profissionais,
    }


def consulta_caixa(db, filtros, desde, ate, fuso):
    for modelo, instante in ((PagamentoComanda, PagamentoComanda.recebido_em),
                             (EstornoPagamento, EstornoPagamento.efetivado_em)):
        dia = func.date(func.timezone(fuso, instante))
        stmt = (select(Comanda.barbeiro_id, dia, func.sum(modelo.valor))
                .join(Comanda, (Comanda.id == modelo.comanda_id) & (Comanda.filial_id == modelo.filial_id))
                .where(*filtros, instante >= desde, instante < ate)
                .group_by(Comanda.barbeiro_id, dia))
        for profissional, data, valor in db.execute(stmt):
            yield profissional, data, valor if modelo is PagamentoComanda else ZERO, valor if modelo is EstornoPagamento else ZERO


def apurar_financeiro(resultado, fechamentos, snapshots, eventos, fuso, granularidade):
    """Comissões das mesmas vendas, pelos eventos da operação de fechamento.

    Não consulta catálogo nem usa liberação ou pagamento de comissões como despesa.
    Ausência de evidência histórica propaga indisponibilidade, nunca saldo parcial.
    """
    vinculos = defaultdict(dict)
    registros = defaultdict(dict)
    for snapshot in snapshots:
        vinculos[snapshot.comanda_id][snapshot.item_id] = snapshot
    for evento in eventos:
        registros[evento.comanda_id][evento.item_id] = evento
    comissoes = defaultdict(lambda: ZERO)
    faltantes = defaultdict(int)
    for fechamento, comanda in fechamentos:
        grupo = periodo(fechamento.registrado_em.astimezone(fuso).date(), granularidade)
        itens = {item.id: item for item in comanda.itens if item.ativo}
        esperados = {i.id for i in itens.values() if
                     (i.tipo == 'servico' and i.servico_id is not None) or
                     (i.tipo == 'produto' and getattr(i, 'comissao_profissional_id', None) is not None)}
        fixados, historico = vinculos[comanda.id], registros[comanda.id]
        if comanda.comissoes_ativas:
            valido = (esperados <= fixados.keys() and fixados.keys() == historico.keys()
                      and all(e.chave_operacao == fechamento.chave_idempotencia
                              and e.profissional_id == fixados[e.item_id].profissional_id
                              and e.percentual == fixados[e.item_id].percentual
                              and (e.item_id in itens or e.gerada == ZERO)
                              for e in historico.values()))
            valor = sum((e.gerada for e in historico.values()), ZERO)
            valido = valido and ZERO <= valor <= fechamento.total
        else:
            valido, valor = not fixados and not historico, ZERO
        if valido:
            comissoes[grupo] += valor
        else:
            faltantes[grupo] += 1

    def linha(valores, gerada, indisponiveis):
        return dict(valores, descontos_cortesias=valores['bruto'] - valores['faturado'],
                    comissoes_vendas=None if indisponiveis else gerada,
                    receita_apos_comissoes=None if indisponiveis else valores['faturado'] - gerada,
                    comandas_comissao_indisponivel=indisponiveis)
    resultado['financeiro_periodos'] = [linha(p, comissoes[p['periodo']], faltantes[p['periodo']])
                                       for p in resultado['periodos']]
    valores = {k: resultado['indicadores'][k] for k in fatia_financeira()}
    resultado['financeiro'] = linha(valores, sum(comissoes.values(), ZERO), sum(faltantes.values()))


def consultar(db, filial, inicio, fim, profissional_id, granularidade, busca, ordem, ordem_equipe):
    desde, ate = limites(filial, inicio, fim)
    filtros = [Comanda.filial_id == filial.id]
    agenda = select(Agendamento).where(Agendamento.filial_id == filial.id, Agendamento.data.between(inicio, fim))
    eventos = select(EventoComissao.profissional_id).where(EventoComissao.filial_id == filial.id).distinct()
    if profissional_id:
        filtros.append(Comanda.barbeiro_id == profissional_id)
        agenda = agenda.where(Agendamento.barbeiro_id == profissional_id)
        eventos = eventos.where(EventoComissao.profissional_id == profissional_id)

    fechamento = FechamentoFinanceiroComanda
    stmt = (select(fechamento, Comanda)
            .join(Comanda, (Comanda.id == fechamento.comanda_id) & (Comanda.filial_id == fechamento.filial_id))
            .where(*filtros, fechamento.registrado_em >= desde, fechamento.registrado_em < ate)
            .options(selectinload(Comanda.itens))
            .order_by(fechamento.registrado_em, Comanda.id))
    fechamentos = db.execute(stmt).all()
    atendimentos = db.scalars(agenda).all()
    resultado = apurar(fechamentos, consulta_caixa(db, filtros, desde, ate, filial.fuso_horario),
                       atendimentos, desde.tzinfo, granularidade)
    ids_concluidos = {a.id for a in atendimentos if a.status == 'concluido'}
    operacionais = db.execute(select(Comanda.agendamento_id, Comanda.status,
        func.coalesce(func.sum(case(((ItemComanda.ativo.is_(True)) & (ItemComanda.tipo == 'servico'),
                                    ItemComanda.quantidade), else_=0)), 0))
        .outerjoin(ItemComanda, ItemComanda.comanda_id == Comanda.id)
        .where(Comanda.filial_id == filial.id, Comanda.agendamento_id.in_(ids_concluidos))
        .group_by(Comanda.agendamento_id, Comanda.status)).all() if ids_concluidos else []
    sem_comanda = len(ids_concluidos - {a for a, _, _ in operacionais})
    inconsistentes = sem_comanda + sum(status == 'cancelada' for _, status, _ in operacionais)
    resultado['desempenho']['servicos_realizados'] = None if inconsistentes else sum(qtd for _, _, qtd in operacionais)
    resultado['desempenho']['atendimentos_sem_base_servicos'] = inconsistentes
    series = {linha['periodo']: linha for linha in resultado['periodos']}
    dia = inicio
    while dia <= fim:
        grupo = periodo(dia, granularidade)
        series.setdefault(grupo, dict(fatia_financeira(), periodo=grupo))
        dia += timedelta(days=1)
    resultado['periodos'] = [series[grupo] for grupo in sorted(series)]
    ids_fechados = [c.id for _, c in fechamentos]
    snapshots = db.scalars(select(ComissaoItem).where(ComissaoItem.filial_id == filial.id,
                                                    ComissaoItem.comanda_id.in_(ids_fechados))).all()
    eventos_vendas = db.scalars(select(EventoComissao).join(fechamento,
        (fechamento.comanda_id == EventoComissao.comanda_id) &
        (fechamento.filial_id == EventoComissao.filial_id) &
        (fechamento.chave_idempotencia == EventoComissao.chave_operacao))
        .where(EventoComissao.filial_id == filial.id, EventoComissao.comanda_id.in_(ids_fechados),
               EventoComissao.operacao.in_(['recebimento', 'fechamento', 'beneficio', 'ajuste_item']))
        .order_by(EventoComissao.ordem)).all()
    apurar_financeiro(resultado, fechamentos, snapshots, eventos_vendas, desde.tzinfo, granularidade)
    formas = dict(db.execute(select(PagamentoComanda.forma, func.sum(PagamentoComanda.valor))
        .join(Comanda, (Comanda.id == PagamentoComanda.comanda_id) & (Comanda.filial_id == PagamentoComanda.filial_id))
        .where(*filtros, PagamentoComanda.recebido_em >= desde, PagamentoComanda.recebido_em < ate)
        .group_by(PagamentoComanda.forma)).all())
    resultado['formas_pagamento'] = [{'forma': forma, 'recebido': valor} for forma, valor in formas.items()]
    origem = func.coalesce(Agendamento.data, func.date(func.timezone(filial.fuso_horario, Comanda.data_abertura)))
    pendentes = db.scalars(select(Comanda).outerjoin(Agendamento, Agendamento.id == Comanda.agendamento_id)
        .where(*filtros, origem.between(inicio, fim), Comanda.status != 'cancelada')
        .options(selectinload(Comanda.itens))).all()
    ids = [c.id for c in pendentes]
    verificados = set(db.scalars(select(ControleFinanceiroComanda.comanda_id)
                                .where(ControleFinanceiroComanda.comanda_id.in_(ids))))
    def somas(modelo):
        return dict(db.execute(select(modelo.comanda_id, func.sum(modelo.valor))
            .where(modelo.comanda_id.in_(ids), modelo.filial_id == filial.id)
            .group_by(modelo.comanda_id)).all())
    recebidos, devolvidos = somas(PagamentoComanda), somas(EstornoPagamento)
    saldo_clientes = ZERO
    for comanda in pendentes:
        if comanda.id not in verificados:
            continue
        total = resumo_totais(comanda.itens, comanda.desconto_tipo, comanda.desconto_valor)['total']
        saldo_clientes += max(ZERO, total - recebidos.get(comanda.id, ZERO) + devolvidos.get(comanda.id, ZERO))
    resultado['a_receber_clientes'] = saldo_clientes if len(verificados) == len(ids) else None
    resultado['comandas_sem_verificacao'] = len(ids) - len(verificados)
    comissoes = dict(gerada=ZERO, liberada=ZERO, elegivel=ZERO, paga=ZERO)
    a_pagar = ZERO
    for profissional in db.scalars(eventos):
        resumo, saldo = repasses.resumo_dashboard(db, filial.id, profissional, inicio, fim)
        a_pagar += saldo
        acumular(comissoes, resumo)
        resultado['profissionais'][profissional].update(resumo)
    desempenho = resultado['profissionais']
    ids = [pid for pid in desempenho if pid is not None]
    nomes = dict(db.execute(select(Usuario.id, Usuario.nome).where(Usuario.id.in_(ids))).all()) if ids else {}
    resultado['profissionais'] = [
        dict(dict.fromkeys(comissoes, ZERO) | {k: v for k, v in linha.items() if k != 'valor_ticket'},
             ticket_medio=moeda_media(linha['valor_ticket'], linha['base_ticket']),
             id=pid, nome=nomes.get(pid, 'Sem profissional'))
        for pid, linha in desempenho.items()
    ]
    resultado['profissionais'].sort(key=lambda linha: (-linha[ordem_equipe], linha['nome'].casefold(), str(linha['id'])))
    resultado['comissoes'] = comissoes
    resultado['comissoes_a_pagar'] = a_pagar
    resultado['comissoes_aguardando_cliente'] = comissoes['gerada'] - comissoes['liberada']
    resultado['servicos'] = sorted(
        (linha for linha in resultado['servicos'] if busca.strip().casefold() in linha['nome'].casefold()),
        key=lambda linha: (-linha[ordem], linha['nome'].casefold(), linha['id']),
    )
    return resultado


def exportar(resultado, *, filial, inicio, fim, profissional_id, granularidade, busca, ordem, ordem_equipe):
    arquivo = StringIO(newline='')
    escritor = csv.writer(arquivo, delimiter=';')

    def linha(valores):
        escritor.writerow([
            "'" + v if isinstance(v, str) and re.match(r'^[\s\x00-\x1f\ufeff]*[=+\-@]', v)
            else v for v in valores
        ])

    linha(['Filial', filial.nome, 'Identificador', filial.id])
    linha(['Período inicial', inicio, 'Período final', fim])
    linha(['Profissional', profissional_id or 'Todos', 'Agrupamento', granularidade])
    linha(['Busca de serviços', busca, 'Ordenação dos serviços', ordem])
    linha(['Ordenação do desempenho', ordem_equipe])
    for secao in ('indicadores', 'comissoes', 'periodos', 'servicos', 'profissionais', 'dias', 'horarios', 'financeiro', 'financeiro_periodos'):
        linha([])
        linha([secao])
        dados = resultado[secao]
        if isinstance(dados, dict):
            for chave, valor in dados.items():
                linha([chave, valor])
        elif dados:
            campos = tuple(dados[0])
            linha(campos)
            for registro in dados:
                linha([registro[campo] for campo in campos])
    return '\ufeff' + arquivo.getvalue()

