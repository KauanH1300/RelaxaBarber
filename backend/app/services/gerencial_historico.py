"""Projeção paginada dos registros originais de auditoria."""
from sqlalchemy import text

from app.services.gerencial import limites

# Cada fonte aparece uma vez. Eventos derivados de comissão continuam no detalhe da comanda.
AUDITORIAS = {
    'recebimento': ('pagamentos_comanda', 'id', 'comanda_id', 'NULL'),
    'estorno': ('estornos_pagamento', 'id', 'comanda_id', 'motivo'),
    'fechamento': ('fechamentos_financeiros_comanda', 'comanda_id', 'comanda_id', 'motivo'),
    'habilitacao': ('controles_financeiros_comanda', 'comanda_id', 'comanda_id', 'motivo'),
    'beneficio': ('beneficios_comanda', 'id', 'comanda_id', 'motivo'),
    'inclusao_servico': ('inclusoes_servicos_comanda', 'id', 'comanda_id', 'NULL'),
    'alteracao_item': ('alteracoes_itens_comanda', 'id', 'comanda_id', 'motivo'),
    'cancelamento_comanda': ('cancelamentos_comanda', 'comanda_id', 'comanda_id', 'motivo'),
    'estoque': ('movimentos_estoque', 'id', 'produto_id', 'motivo'),
    'repasse_fechamento': ('fechamentos_repasse', 'id', 'profissional_id', 'NULL'),
    'repasse_pagamento': ('pagamentos_repasse', 'id', 'profissional_id', 'NULL'),
}

# Somente informações de auditoria pertinentes; nunca serializar tabelas inteiras,
# fingerprints, senhas ou respostas que contenham tokens de conferência.
CAMPOS = {
    'recebimento': ('valor', 'forma', 'recebido_em', 'comanda_id'),
    'estorno': ('valor', 'efetivado_em', 'pagamento_id', 'comanda_id'),
    'fechamento': ('total', 'recebido_liquido', 'comanda_id'),
    'habilitacao': ('comanda_id',),
    'beneficio': ('comanda_id', 'item_id'),
    'inclusao_servico': ('comanda_id', 'item_id', 'total_resultante'),
    'alteracao_item': ('comanda_id', 'item_id'),
    'cancelamento_comanda': ('comanda_id',),
    'estoque': ('tipo', 'quantidade', 'saldo_apos', 'produto_id', 'comanda_id', 'item_comanda_id'),
    'repasse_fechamento': ('valor', 'inicio', 'fim', 'profissional_id'),
    'repasse_pagamento': ('valor', 'metodo', 'data_pagamento', 'profissional_id', 'fechamento_id'),
}
ROTULOS = {
    'recebimento': 'Recebimento', 'estorno': 'Estorno de recebimento', 'fechamento': 'Fechamento financeiro',
    'habilitacao': 'Habilitação financeira', 'beneficio': 'Benefício', 'inclusao_servico': 'Inclusão de serviço',
    'alteracao_item': 'Alteração de item', 'cancelamento_comanda': 'Cancelamento de comanda',
    'estoque': 'Movimento de estoque', 'repasse_fechamento': 'Fechamento de repasse',
    'repasse_pagamento': 'Pagamento de repasse', 'repasse_estorno': 'Estorno de repasse',
    'cancelamento_agendamento': 'Cancelamento de agenda', 'reagendamento': 'Reagendamento', 'nao_comparecimento': 'Não comparecimento',
}


def contexto_fonte(tipo):
    campos = ','.join(f"'{c}',CAST(s.{c} AS text)" for c in CAMPOS[tipo])
    if tipo == 'beneficio':
        campos += ",'total_anterior',s.resultado#>>'{anterior,total}','total',s.resultado#>>'{posterior,total}','acao',s.resultado->>'acao'"
    if tipo == 'alteracao_item':
        campos += ",'total_anterior',s.resultado->>'total_anterior','total',s.resultado->>'total','acao',s.resultado->>'acao'"
    if tipo == 'fechamento':
        # Este vínculo é gravado pela quitação automática em registrar_recebimentos.
        # O autor da operação continua sendo o usuário que confirmou o recebimento.
        campos += """,'execucao_automatica',EXISTS (SELECT 1 FROM public.pagamentos_comanda p
            WHERE p.comanda_id=s.comanda_id AND p.filial_id=s.filial_id
            AND p.fingerprint=s.fingerprint AND p.registrado_por=s.registrado_por)"""
    return f'jsonb_build_object({campos})'

FONTES = {
    tipo: f"""SELECT '{tipo}' tipo, s.{id_} id, s.{referencia} referencia, s.registrado_em,
                     s.registrado_por autor, false autor_cliente, CAST({motivo} AS text) motivo,
                     {contexto_fonte(tipo)} contexto
              FROM public.{tabela} s WHERE s.filial_id=:filial AND s.registrado_em>=:desde AND s.registrado_em<:ate"""
    for tipo, (tabela, id_, referencia, motivo) in AUDITORIAS.items()
}
FONTES.update({
    'nao_comparecimento': """SELECT 'nao_comparecimento', id, id, falta_registrada_em,
           falta_registrada_por, false, falta_motivo,
           jsonb_build_object('agendamento_id',id::text,'data_atendimento',data::text,'hora_inicio',hora_inicio::text)
           FROM public.agendamentos
           WHERE filial_id=:filial AND falta_registrada_em>=:desde AND falta_registrada_em<:ate""",
    'repasse_estorno': """SELECT 'repasse_estorno', e.id, f.profissional_id, e.registrado_em,
           e.registrado_por, false, e.motivo,
           jsonb_build_object('valor',e.valor::text,'pagamento_id',e.pagamento_id::text,
                             'fechamento_id',e.fechamento_id::text,'profissional_id',f.profissional_id::text)
           FROM public.estornos_repasse e
           JOIN public.fechamentos_repasse f ON f.id=e.fechamento_id
           WHERE f.filial_id=:filial AND e.registrado_em>=:desde AND e.registrado_em<:ate""",
    'cancelamento_agendamento': """SELECT 'cancelamento_agendamento', id, id, cancelado_em,
           COALESCE(cancelado_por,cancelado_por_cliente), cancelado_por_cliente IS NOT NULL, motivo_cancelamento
           ,jsonb_build_object('agendamento_id',id::text,'data_atendimento',data::text,'hora_inicio',hora_inicio::text)
           FROM public.agendamentos WHERE filial_id=:filial AND cancelado_em>=:desde AND cancelado_em<:ate""",
    'reagendamento': """SELECT 'reagendamento', r.id, r.agendamento_id, r.registrado_em,
           COALESCE(r.registrado_por,r.registrado_por_cliente), r.registrado_por_cliente IS NOT NULL, r.motivo
           ,jsonb_build_object('agendamento_id',r.agendamento_id::text,'data_anterior',r.data_anterior::text,
             'hora_inicio_anterior',r.hora_inicio_anterior::text,'data_nova',r.data_nova::text,
             'hora_inicio_nova',r.hora_inicio_nova::text,'profissional_anterior_id',r.barbeiro_id_anterior::text,
             'profissional_novo_id',r.barbeiro_id_novo::text)
           FROM public.reagendamentos r JOIN public.agendamentos a ON a.id=r.agendamento_id
           WHERE a.filial_id=:filial AND r.registrado_em>=:desde AND r.registrado_em<:ate""",
})


def consultar(db, filial, inicio, fim, tipo, pagina, tamanho, busca='', responsavel=''):
    desde, ate = limites(filial, inicio, fim)
    uniao = ' UNION ALL '.join(FONTES.values())
    parametros = dict(filial=filial.id, desde=desde, ate=ate, limite=tamanho, deslocamento=(pagina - 1) * tamanho,
                      tipo=tipo or '', busca=busca.strip(), responsavel=responsavel)
    rotulo_tipo = 'CASE e.tipo ' + ' '.join(f"WHEN '{t}' THEN '{nome}'" for t, nome in ROTULOS.items()) + ' END'
    consulta = text(f"""
        WITH eventos(tipo,id,referencia,registrado_em,autor,autor_cliente,motivo,contexto) AS ({uniao}),
        enriquecidos AS (
          SELECT e.*, {rotulo_tipo} tipo_nome, COALESCE(ua.nome,ac.nome) autor_nome,
            CASE WHEN e.autor_cliente THEN 'cliente' ELSE lower(ua.perfil::text) END autor_perfil,
            CASE WHEN e.autor IS NULL THEN 'nao_identificado' WHEN e.autor_cliente THEN 'cliente' ELSE 'usuario' END autor_categoria,
            CASE WHEN e.tipo='estoque' THEN COALESCE(p.nome,'Produto não identificado')
                 WHEN e.tipo LIKE 'repasse_%' THEN 'Repasse · '||COALESCE(prof.nome,'Profissional não identificado')
                 WHEN c.tipo='avulsa' THEN 'Venda avulsa'
                 WHEN a.codigo_publico IS NOT NULL THEN 'Atendimento '||a.codigo_publico
                 ELSE 'Comanda vinculada' END referencia_nome,
            concat_ws(' · ',cl.nome,CASE WHEN e.tipo LIKE 'repasse_%' THEN NULL ELSE agp.nome END,
                       CASE WHEN e.tipo='estoque' THEN p.unidade END) referencia_descricao,
            a.codigo_publico codigo_atendimento, cl.nome cliente_nome, agp.nome profissional_nome,
            prof.nome profissional_repasse, p.unidade produto_unidade,
            to_char(c.data_abertura AT TIME ZONE :fuso,'DD/MM/YYYY HH24:MI') abertura_avulsa
          FROM eventos e
          LEFT JOIN public.usuarios ua ON ua.id=e.autor AND NOT e.autor_cliente
          LEFT JOIN public.clientes ac ON ac.id=e.autor AND e.autor_cliente
          LEFT JOIN public.comandas c ON c.id=e.referencia AND c.filial_id=:filial
            AND e.tipo IN ('recebimento','estorno','fechamento','habilitacao','beneficio','inclusao_servico','alteracao_item','cancelamento_comanda')
          LEFT JOIN public.agendamentos a ON a.id=COALESCE(c.agendamento_id,
            CASE WHEN e.tipo IN ('cancelamento_agendamento','reagendamento','nao_comparecimento') THEN e.referencia END)
            AND a.filial_id=:filial
          LEFT JOIN public.clientes cl ON cl.id=COALESCE(c.cliente_id,a.cliente_id)
          LEFT JOIN public.usuarios agp ON agp.id=COALESCE(c.barbeiro_id,a.barbeiro_id)
          LEFT JOIN public.produtos_estoque p ON p.id=e.referencia AND p.filial_id=:filial AND e.tipo='estoque'
          LEFT JOIN public.usuarios prof ON prof.id=e.referencia AND e.tipo LIKE 'repasse_%'
        ),
        filtrados AS (
          SELECT * FROM enriquecidos WHERE (:tipo='' OR tipo=:tipo)
            AND (:busca='' OR strpos(lower(concat_ws(' ',tipo,tipo_nome,referencia_nome,referencia_descricao,autor_nome,motivo,profissional_repasse)),lower(:busca))>0)
            AND (:responsavel='' OR CASE WHEN autor IS NULL THEN 'nao_identificado' ELSE autor_categoria||':'||autor::text END=:responsavel)
        ),
        responsaveis AS (
          SELECT COALESCE(jsonb_agg(x ORDER BY x->>'nome',x->>'valor'),'[]'::jsonb) opcoes
          FROM (SELECT DISTINCT jsonb_build_object('valor',CASE WHEN autor IS NULL THEN 'nao_identificado' ELSE autor_categoria||':'||autor::text END,
            'nome',COALESCE(autor_nome,'Responsável não identificado'),'perfil',autor_perfil) x FROM enriquecidos) r
        ),
        pagina AS (
            SELECT * FROM filtrados ORDER BY registrado_em DESC,tipo,id
            LIMIT :limite OFFSET :deslocamento
        )
        SELECT pagina.*, contagem.total, responsaveis.opcoes FROM (SELECT count(*) total FROM filtrados) contagem CROSS JOIN responsaveis
        LEFT JOIN pagina ON true ORDER BY registrado_em DESC,tipo,id
    """)
    linhas = db.execute(consulta, parametros | {'fuso': filial.fuso_horario}).mappings().all()
    return dict(total=linhas[0]['total'], pagina=pagina, tamanho=tamanho, responsaveis=linhas[0]['opcoes'],
                itens=[{k: v for k, v in linha.items() if k not in ('total', 'opcoes')} for linha in linhas if linha['id']])

