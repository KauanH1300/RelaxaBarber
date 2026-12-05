from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import event, text
from sqlalchemy.orm import Session

from test_gerencial_dashboard import api, pronto, caso, caso_base, data, financeiro, legado, cabecalhos_sessao
from test_financeiro_http import preparar_pagamento
from test_repasses import usuario
from test_seguranca_horarios import chamar


def test_historico_enriquece_filtra_pagina_e_preserva_autoria(api, pg, runtime_pg, pronto):
    from app.core.security import criar_token
    from app.models import Filial
    from app.services import financeiro as f, gerencial_historico as h
    from zoneinfo import ZoneInfo
    s = pronto
    for _ in range(8):
        preparar_pagamento(pg, s, valor='1.00')
    with pg.begin() as conn:
        conn.execute(text("UPDATE agendamentos SET status='em_atendimento' WHERE id=:agendamento"), s)
        conn.execute(text("UPDATE comandas SET status='aberta',data_fechamento=NULL WHERE id=:comanda"), s)
    with Session(runtime_pg) as db:
        f.registrar_recebimentos(s['comanda'], db=db, usuario=usuario(db, s), filial_id=s['filial'],
            chave_idempotencia=uuid4(), pagamentos=[dict(valor=Decimal('22.50'), forma='pix', confirmado=True,
                recebido_em=datetime.now(timezone.utc) - timedelta(seconds=5))])
    hoje = datetime.now(ZoneInfo('America/Recife')).date()
    base = f"/gerencial/historico?filial_id={s['filial']}&inicio={hoje}&fim={hoje}&tamanho=7"
    headers = cabecalhos_sessao(criar_token(s['atores']['admin']))
    status, dados = chamar(api, base, cabecalhos=headers)
    assert status == 200, dados
    assert len(dados['itens']) == 7 and dados['total'] >= 10
    assert all(e['autor_nome'] and e['referencia_nome'].startswith('Atendimento ') for e in dados['itens'])
    assert [e['registrado_em'] for e in dados['itens']] == sorted((e['registrado_em'] for e in dados['itens']), reverse=True)
    status, segunda = chamar(api, base + '&pagina=2', cabecalhos=headers)
    assert status == 200
    assert not ({(e['tipo'], e['id']) for e in dados['itens']} & {(e['tipo'], e['id']) for e in segunda['itens']})
    status, fechamento = chamar(api, base + '&tipo=fechamento', cabecalhos=headers)
    assert status == 200, fechamento
    registro, = fechamento['itens']
    assert registro['autor_nome'] == 'admin'
    assert registro['autor_perfil'] == 'admin'
    assert registro['autor_categoria'] == 'usuario'
    assert registro['contexto']['execucao_automatica'] is True
    assert registro['contexto']['total'] == '30.50'
    assert 'fingerprint' not in registro['contexto']
    status, filtrado = chamar(api, base + f"&responsavel=usuario:{s['atores']['recepcao']}&busca=recebimento", cabecalhos=headers)
    assert status == 200, filtrado
    assert filtrado['total'] == 8
    assert all(e['autor_nome'] == 'recepcao' and e['tipo'] == 'recebimento' for e in filtrado['itens'])
    assert chamar(api, base + '&responsavel=admin', cabecalhos=headers)[0] == 422
    assert chamar(api, base.replace(str(s['filial']), str(uuid4())), cabecalhos=headers)[0] == 403
    assert chamar(api, base, cabecalhos=cabecalhos_sessao(criar_token(s['atores']['recepcao'])))[0] == 403
    # Fontes de cliente, legado sem autor e produto, sempre na filial autorizada.
    from test_concorrencia import insert
    produto = uuid4()
    with pg.begin() as conn:
        cliente_cancelou = insert(conn, s, day='2099-01-02', status='cancelado')
        sem_autor = insert(conn, s, day='2099-01-03', status='cancelado')
        conn.execute(text('UPDATE agendamentos SET cancelado_em=now(),cancelado_por_cliente=:cliente WHERE id=:id'),
                     {'cliente': s['client'], 'id': cliente_cancelou})
        conn.execute(text('UPDATE agendamentos SET cancelado_em=now() WHERE id=:id'), {'id': sem_autor})
        conn.execute(text("""INSERT INTO produtos_estoque(id,filial_id,nome,unidade,venda,consumo,custo,preco_venda,estoque_minimo,saldo)
          VALUES (:id,:filial,'Pomada de teste','un',true,false,10,20,1,5)"""), {'id': produto, 'filial': s['filial']})
        conn.execute(text("""INSERT INTO movimentos_estoque(id,filial_id,produto_id,tipo,quantidade,saldo_apos,motivo,registrado_por,chave_idempotencia)
          VALUES (:id,:filial,:produto,'entrada',5,5,'Reposição de teste',:autor,:chave)"""),
                     {'id': uuid4(), 'filial': s['filial'], 'produto': produto, 'autor': s['atores']['admin'], 'chave': uuid4()})
    status, cliente = chamar(api, base + f"&responsavel=cliente:{s['client']}", cabecalhos=headers)
    assert status == 200, cliente
    assert cliente['total'] == 1
    assert cliente['itens'][0]['autor_nome'] == 'Cliente fictício'
    assert cliente['itens'][0]['autor_perfil'] == 'cliente'
    status, desconhecido = chamar(api, base + '&responsavel=nao_identificado', cabecalhos=headers)
    assert status == 200, desconhecido
    assert desconhecido['itens'][0]['autor_nome'] is None
    assert desconhecido['itens'][0]['autor_categoria'] == 'nao_identificado'
    assert not desconhecido['itens'][0]['contexto'].get('execucao_automatica', False)
    status, estoque = chamar(api, base + '&tipo=estoque&busca=Pomada', cabecalhos=headers)
    assert status == 200, estoque
    assert estoque['total'] == 1
    assert estoque['itens'][0]['referencia_nome'] == 'Pomada de teste'
    assert estoque['itens'][0]['contexto']['quantidade'] == '5.000'
    # Uma única consulta de projeção, independentemente dos autores e referências.
    consultas = []
    def contar(*args): consultas.append(1)
    with Session(runtime_pg) as db:
        filial = db.get(Filial, s['filial'])
        event.listen(runtime_pg, 'before_cursor_execute', contar)
        try:
            h.consultar(db, filial, hoje, hoje, None, 1, 7)
        finally:
            event.remove(runtime_pg, 'before_cursor_execute', contar)
    assert len(consultas) == 1
