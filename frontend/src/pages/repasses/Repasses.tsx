import { Fragment, useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import { useFilial } from '../../services/filialEstado';
import { useUsuario } from '../../services/usuario';
import { AlertasEstoque } from '../../components/AlertasEstoque';
import { Icone } from '../../components/Icone';
import { PaginacaoListagem } from '../../components/PaginacaoListagem';
import { SeletorOpcoes } from '../portal/SeletoresReagendamento';
import { dataAtendimento, diaRecife, identificarComanda, instanteRecife, moeda } from '../../services/comandas';
import { erroFinanceiro } from '../../services/financeiro';
import { mensagemErro } from '../../services/erros';
import '../unidade/ListagemClientes.css';
import './Repasses.css';

type Pessoa = { id: string; nome: string };
type Fechamento = { id: string; inicio: string; fim: string; valor: string; registrado_em: string; registrado_por: string;
  pago: string; disponivel: string; ajuste_negativo: string };
type Alocacao = { comanda_id: string; item_id: string; descricao: string; origem: string; valor: string; estornado: string; liquido: string };
type Pagamento = { id: string; fechamento_id: string; valor: string; metodo: string; data_pagamento: string; estornado: string; registrado_por: string; itens: Alocacao[] };
type Estorno = { id: string; pagamento_id: string; valor: string; motivo: string; registrado_em: string; registrado_por: string };
type ItemComissao = { item_id: string; descricao: string; tipo: string; base: string; percentual: string; gerada: string; liberada: string };
const situacoes = {
  aguardando_cliente: 'Aguardando pagamento do cliente',
  parcialmente_liberada: 'Parcialmente liberada',
  a_pagar: 'A pagar ao profissional',
  parcialmente_repassada: 'Parcialmente repassada',
  repassada: 'Repassada',
  conciliacao: 'Requer conciliação',
  sem_comissao: 'Sem comissão',
};
type ComandaRepasse = { comanda_id: string; origem: string; cliente: string | null; gerada: string; liberada: string; situacao: keyof typeof situacoes; estorno_cliente: boolean; itens: ItemComissao[] };
type Demonstrativo = { gerada: string; pendente: string; a_pagar: string; paga: string; elegivel: string; deficit_pago: string; bloqueado: boolean; comandas: ComandaRepasse[]; fechamentos: Fechamento[]; pagamentos: Pagamento[]; estornos: Estorno[] };
type Pendente = { chave: string; caminho: string; dados: object; filial: string; profissional: string };

const abas = ['Demonstrativo', 'Fechamentos e saldo', 'Histórico'] as const;
const tamanhoPagina = 10;
const percentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 });

function mensal(deslocamento = 0) {
  const [ano, mes] = diaRecife().split('-').map(Number);
  return {
    inicio: new Date(Date.UTC(ano, mes - 1 + deslocamento, 1)).toISOString().slice(0, 10),
    fim: new Date(Date.UTC(ano, mes + deslocamento, 0)).toISOString().slice(0, 10),
  };
}

function ultimosSeteDias() {
  const fim = diaRecife();
  const inicio = new Date(fim + 'T00:00:00Z');
  inicio.setUTCDate(inicio.getUTCDate() - 6);
  return { inicio: inicio.toISOString().slice(0, 10), fim };
}

function data(valor: string) {
  return valor.length === 10 ? dataAtendimento(valor) : instanteRecife(valor);
}

function carregar(storage: string): Pendente | null {
  const raw = localStorage.getItem(storage); if (!raw) return null;
  const p = JSON.parse(raw) as Pendente;
  if (!p || !/^[0-9a-f-]{36}$/i.test(p.chave) || !/^\/repasses\/profissionais\/[0-9a-f-]{36}\/fechamentos(?:\/[0-9a-f-]{36}\/pagamentos(?:\/[0-9a-f-]{36}\/estornos)?)?$/i.test(p.caminho) || !p.dados || !p.filial || p.caminho.split('/')[3] !== p.profissional) throw new Error('Operação pendente inválida; preserve os dados e procure o administrador.');
  return p;
}

export function Repasses() {
  const usuario = useUsuario(), { filialId, filiais } = useFilial();
  const permitido = usuario.perfil === 'admin';
  const filial = filiais.find(item => item.id === filialId);
  const [aba, setAba] = useState<typeof abas[number]>('Demonstrativo');
  const [pagina, setPagina] = useState(1);
  const [comandaAberta, setComandaAberta] = useState<string | null>(null);
  const [repasseAberto, setRepasseAberto] = useState<string | null>(null);
  const [profissionais,setProfissionais] = useState<Pessoa[]>([]), [profissional,setProfissional] = useState('');
  const [periodo,setPeriodo] = useState(() => mensal()), [resultado,setDados] = useState<Demonstrativo | null>(null);
  const [contextoDados,setContextoDados] = useState('');
  const contexto = `${filialId}:${profissional}:${periodo.inicio}:${periodo.fim}`;
  const dados = contextoDados === contexto ? resultado : null;
  const [erro,setErro] = useState(''), [ocupado,setOcupado] = useState(false), [revisao,setRevisao] = useState(0);
  const [erroProfissionais, setErroProfissionais] = useState('');
  const [carregandoProfissionais, setCarregandoProfissionais] = useState(true);
  const [revisaoProfissionais, setRevisaoProfissionais] = useState(0);
  const [consultaConcluida, setConsultaConcluida] = useState('');
  const [falhaConsulta, setFalhaConsulta] = useState<{ chave: string; mensagem: string } | null>(null);
  const periodoValido = Boolean(periodo.inicio && periodo.fim && periodo.inicio <= periodo.fim);
  const chaveConsulta = contexto + ':' + revisao;
  const erroConsulta = falhaConsulta?.chave === chaveConsulta ? falhaConsulta.mensagem : '';
  const consultando = Boolean(filialId && profissional && periodoValido && consultaConcluida !== chaveConsulta);
  const [sucesso, setSucesso] = useState('');
  const [conferencia, setConferencia] = useState('');
  const [fechamento,setFechamento] = useState(''), [pagamento,setPagamento] = useState(''), [valor,setValor] = useState('');
  const [metodo,setMetodo] = useState('pix'), [motivo,setMotivo] = useState('');
  const storage = `relaxabarber:repasse:${usuario.id}`;
  const [inicial] = useState(() => { try { return { pendente: carregar(storage), erro: '' }; } catch { return { pendente: null, erro: 'Operação pendente inválida; preserve os dados e procure o administrador.' }; } });
  const [pendente,setPendente] = useState<Pendente | null>(inicial.pendente);
  const trava = useRef(false);
  useEffect(() => {
    if (!filialId || !permitido) return;
    const controller = new AbortController();
    api.get<Pessoa[]>('/usuarios/barbeiros', { params: { filial_id: filialId }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setProfissionais(data); })
      .catch(falha => {
        if (!controller.signal.aborted) setErroProfissionais(mensagemErro(falha, 'Não foi possível consultar profissionais.'));
      })
      .finally(() => { if (!controller.signal.aborted) setCarregandoProfissionais(false); });
    return () => controller.abort();
  }, [filialId, permitido, revisaoProfissionais]);

  const { inicio, fim } = periodo;
  useEffect(() => {
    if (!filialId || !profissional || !permitido || !periodoValido) return;
    const controller = new AbortController();
    const params = { filial_id: filialId, inicio, fim };
    api.get<Demonstrativo>(`/repasses/profissionais/${profissional}`, { params, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setDados(data);
        setContextoDados(contexto);
        setFalhaConsulta(null);
      })
      .catch(falha => {
        if (!controller.signal.aborted) setFalhaConsulta({ chave: chaveConsulta,
          mensagem: mensagemErro(falha, 'Não foi possível consultar o demonstrativo.') });
      })
      .finally(() => { if (!controller.signal.aborted) setConsultaConcluida(chaveConsulta); });
    return () => controller.abort();
  }, [filialId, profissional, permitido, periodoValido, inicio, fim, contexto, chaveConsulta]);
  if (!permitido) return <main><p>Consulta restrita à gestão.</p></main>;
  function confirmar(op: Pendente) {
    setSucesso(op.caminho.endsWith('/estornos') ? 'Estorno de repasse confirmado.' :
      op.caminho.endsWith('/pagamentos') ? 'Pagamento do repasse confirmado.' : 'Fechamento do período confirmado.');
    try {
      if (JSON.stringify(carregar(storage)) === JSON.stringify(op)) localStorage.removeItem(storage);
      setPendente(carregar(storage));
    } catch { setErro('Operação confirmada. A chave de recuperação ainda está guardada.'); }
    setFechamento('');setPagamento('');setValor('');setMotivo('');setRevisao(n=>n+1);
  }
  async function conferir(op: Pendente) {
    if (trava.current || op.filial !== filialId || op.profissional !== profissional) return;
    trava.current = true; setOcupado(true);setConferencia('');
    const partes = op.caminho.split('/');
    try {
      const { data } = await api.get<{ id: string | null }>(`/repasses/profissionais/${op.profissional}/operacao`, {
        headers: { 'Idempotency-Key': op.chave },
        params: { filial_id: op.filial, fechamento_id: partes[5], pagamento_id: partes[7] },
      });
      if (data.id) { setErro(''); confirmar(op); }
      else setConferencia('A operação ainda não foi localizada. A chave original continua guardada.');
    } catch (e) { setConferencia(mensagemErro(e, 'Não foi possível conferir a operação. A chave original foi preservada.')); }
    finally { trava.current = false; setOcupado(false); }
  }
  async function executar(op: Pendente, recuperar = false) {
    if (trava.current || ocupado || op.filial !== filialId || op.profissional !== profissional) return;
    trava.current = true;
    setOcupado(true);setErro('');setSucesso('');setConferencia('');
    try {
      const anterior=carregar(storage);if(anterior && JSON.stringify(anterior)!==JSON.stringify(op)) throw new Error('Recupere a operação pendente.');
      localStorage.setItem(storage,JSON.stringify(op));setPendente(op);
      const { data } = await api.post<{ id: string }>(op.caminho,op.dados,{params:{filial_id:op.filial},headers:{'Idempotency-Key':op.chave}});
      if (!data?.id) throw new Error('Confirmação incompleta');
      confirmar(op);
    } catch(e) {
      const status=(e as {response?:{status?:number}})?.response?.status;
      const codigo=(e as {response?:{data?:{detail?:{codigo?:string}}}})?.response?.data?.detail?.codigo;
      if(!recuperar && status && status>=400 && status<500 && status!==408 && status!==429 && codigo!=='conflito_idempotencia'){
        try { if (JSON.stringify(carregar(storage)) === JSON.stringify(op)) localStorage.removeItem(storage); setPendente(carregar(storage)); }
        catch { setErro('Não foi possível atualizar a pendência. Preserve a chave original.'); return; }
      }
      setErro(erroFinanceiro(e));
    } finally { trava.current = false; setOcupado(false); }
  }
  function enviar(caminho: string, corpo: object) {
    if (!filialId || !profissional || pendente || ocupado || inicial.erro || consultando || erroConsulta) return;
    void executar({chave:crypto.randomUUID(),caminho,dados:corpo,filial:filialId,profissional});
  }

  function aplicarPeriodo(novo: typeof periodo) {
    if (novo.inicio === inicio && novo.fim === fim) return;
    setPeriodo(novo);
    setPagina(1);
    setComandaAberta(null);
    setConsultaConcluida('');
  }

  function selecionarProfissional(id: string) {
    setProfissional(id);
    setPagina(1);
    setComandaAberta(null);
    setRepasseAberto(null);
    setConsultaConcluida('');
    setFechamento('');
    setPagamento('');
  }

  const base = `/repasses/profissionais/${profissional}/fechamentos`;
  const bloqueada = ocupado || Boolean(pendente || inicial.erro || erroConsulta) || consultando;
  const motivoFechamento = ocupado ? 'Aguarde a operação em andamento.'
    : pendente || inicial.erro ? 'Resolva a operação pendente para fechar o período.'
    : consultando || erroConsulta ? 'Aguarde uma consulta atualizada para fechar o período.'
    : dados?.bloqueado ? 'Concilie o saldo negativo antes de fechar o período.'
    : dados && Number(dados.elegivel) <= 0 ? 'Sem comissão disponível para fechamento neste período.' : '';
  const totalItens = dados?.comandas.length ?? 0;
  const paginas = Math.max(1, Math.ceil(totalItens / tamanhoPagina));
  const paginaAtual = Math.min(pagina, paginas);
  const primeiroItem = (paginaAtual - 1) * tamanhoPagina;
  const comandasVisiveis = dados?.comandas.slice(primeiroItem, primeiroItem + tamanhoPagina) ?? [];
  const metodos: Record<string, string> = { pix: 'Pix', dinheiro: 'Dinheiro', transferencia: 'Transferência' };

  return <section className="clientes-unidade clientes-pagina repasse-pagina" aria-labelledby="repasses-titulo">
    <header className="clientes-topo">
      <div>
        <h1 id="repasses-titulo">Repasses</h1>
        <p>Gerencie as comissões e os pagamentos da equipe.</p>
        {filial && <p className="clientes-unidade-ativa"><Icone nome="location_on" />{filial.nome}</p>}
      </div>
      <div className="clientes-topo-acoes">
        {filialId && <AlertasEstoque key={filialId} filialId={filialId} compacto />}
      </div>
    </header>

    <section className="clientes-painel repasse-filtros" aria-label="Filtros de repasses">
      <div className="repasse-profissional">
        <SeletorOpcoes rotulo="Profissional" selecionado={profissional} pesquisar="Buscar profissional pelo nome"
          desabilitado={carregandoProfissionais || ocupado} alterar={selecionarProfissional}
          opcoes={[{ id: '', nome: carregandoProfissionais ? 'Carregando profissionais…' : 'Selecione um profissional' }, ...profissionais]} />
      </div>
      <label>Data inicial<input type="date" value={inicio} disabled={ocupado}
        onChange={e => aplicarPeriodo({ inicio: e.target.value, fim })} /></label>
      <label>Data final<input type="date" value={fim} disabled={ocupado}
        onChange={e => aplicarPeriodo({ inicio, fim: e.target.value })} /></label>
      <div className="repasse-atalhos" role="group" aria-label="Atalhos de período">
        <button type="button" disabled={ocupado} onClick={() => aplicarPeriodo(mensal())}>Este mês</button>
        <button type="button" disabled={ocupado} onClick={() => aplicarPeriodo(mensal(-1))}>Mês anterior</button>
        <button type="button" disabled={ocupado} onClick={() => aplicarPeriodo(ultimosSeteDias())}>Últimos 7 dias</button>
      </div>
    </section>

    {erroProfissionais && <div className="clientes-painel repasse-aviso">
      <p role="alert">{erroProfissionais}</p>
      <button type="button" disabled={ocupado || carregandoProfissionais} onClick={() => {
        setErroProfissionais(''); setCarregandoProfissionais(true); setRevisaoProfissionais(n => n + 1);
      }}>Atualizar profissionais</button>
    </div>}
    {(erro || inicial.erro) && <p className="repasse-aviso repasse-erro" role="alert">{erro || inicial.erro}</p>}
    {erroConsulta && <div className="clientes-painel repasse-aviso">
      <p role="alert">{erroConsulta}</p>
      <button type="button" disabled={ocupado} onClick={() => setRevisao(n => n + 1)}>Atualizar demonstrativo</button>
    </div>}
    {sucesso && <p className="repasse-aviso" role="status">{sucesso}</p>}
    {ocupado && <p className="repasse-aviso" role="status">Verificando operação…</p>}
    {pendente && <aside className="clientes-painel repasse-aviso">
      <p role="status">Operação aguardando confirmação. Selecione a filial e o profissional originais.</p>
      <div className="repasse-atalhos">
        <button type="button" disabled={ocupado || filialId !== pendente.filial || profissional !== pendente.profissional}
          onClick={() => void conferir(pendente)}>Conferir operação</button>
        <button type="button" disabled={ocupado || filialId !== pendente.filial || profissional !== pendente.profissional}
          onClick={() => void executar(pendente, true)}>Repetir solicitação original</button>
      </div>
      {conferencia && <p role="status">{conferencia}</p>}
    </aside>}

    {(!profissional || !periodoValido) && <div className="clientes-painel clientes-estado">
      <span className="clientes-estado-icone"><Icone nome={profissional ? 'calendar_today' : 'person'} /></span>
      <p>{!profissional
        ? (!carregandoProfissionais && !erroProfissionais && !profissionais.length
          ? 'Nenhum profissional disponível nesta filial.' : 'Selecione um profissional para consultar comissões e repasses.')
        : 'Informe um período válido para consultar o demonstrativo.'}</p>
    </div>}
    {consultando && !dados && <div className="repasse-esqueleto" role="status" aria-label="Carregando demonstrativo">
      <div className="listagem-indicadores" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => <div className="clientes-painel" key={i}><span /><span /></div>)}
      </div>
      <div className="clientes-painel repasse-esqueleto-tabela" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => <div key={i}><span /><span /><span /></div>)}
      </div>
    </div>}
    {dados && periodoValido && <>
      <dl className="listagem-indicadores" aria-label="Resumo financeiro">
        {([
          ['Total de comissões', 'payments', dados.gerada, '', 'Comissões geradas pelas comandas do profissional no período selecionado.'],
          ['Aguardando pagamento do cliente', 'schedule', dados.pendente, 'pendente', 'Parte das comissões que ainda depende dos pagamentos das comandas.'],
          ['A pagar ao profissional', 'receipt_long', dados.a_pagar, 'pendente', 'Comissões liberadas e ainda não repassadas, estejam ou não em um período fechado.'],
          ['Pago ao profissional', 'check_circle', dados.paga, 'liberada', 'Repasses líquidos de estornos atribuídos às comandas do período selecionado.'],
        ] as const).map(([rotulo, icone, quantia, variante, explicacao]) => <div className="clientes-painel" key={rotulo}>
          <dt><Icone nome={icone} />{rotulo}
            <span className="repasse-info" tabIndex={0} aria-label={explicacao}>
              <Icone nome="info" /><span className="repasse-tooltip" aria-hidden="true">{explicacao}</span>
            </span>
          </dt><dd data-variante={variante}>{moeda(quantia)}</dd>
        </div>)}
      </dl>
      {consultando && <p className="repasse-aviso" role="status">Atualizando demonstrativo…</p>}
      {dados.bloqueado && <p className="repasse-aviso repasse-erro" role="alert">
        Há {moeda(dados.deficit_pago)} de repasses acima da comissão atualmente liberada. Novos fechamentos e pagamentos estão bloqueados até a conciliação.
      </p>}

      <section className="clientes-painel" aria-label="Dados de repasses">
        <div className="repasse-abas" role="group" aria-label="Seções de repasses">
          {abas.map(item => <button type="button" key={item} aria-pressed={aba === item} onClick={() => setAba(item)}>{item}</button>)}
        </div>

        {aba === 'Demonstrativo' && <section aria-labelledby="repasse-demonstrativo">
          <header className="repasse-secao-cabecalho">
            <div><h2 id="repasse-demonstrativo">Demonstrativo por comanda</h2><p>Comissões do profissional pela data do atendimento.</p></div>
            <button className="repasse-primario" type="button" disabled={Boolean(motivoFechamento)}
              aria-describedby={motivoFechamento ? 'motivo-fechamento' : undefined}
              onClick={() => enviar(base, periodo)}>Fechar período</button>
          </header>
          {motivoFechamento && <p id="motivo-fechamento" className="repasse-nota">{motivoFechamento}</p>}
          {comandasVisiveis.length ? <>
            <div className="repasse-tabela-scroll" role="region" aria-label="Comandas do demonstrativo" tabIndex={0}>
              <table className="repasse-tabela">
                <thead><tr><th scope="col">Comanda</th><th scope="col">Atendimento</th><th scope="col">Cliente</th>
                  <th scope="col">Comissão total</th><th scope="col">Liberada</th><th scope="col">Situação</th><th scope="col">Detalhes</th></tr></thead>
                <tbody>{comandasVisiveis.map(comanda => {
                  const aberta = comandaAberta === comanda.comanda_id;
                  const codigo = identificarComanda(comanda.comanda_id);
                  return <Fragment key={comanda.comanda_id}>
                    <tr>
                      <th scope="row">{codigo}</th><td>{data(comanda.origem)}</td><td>{comanda.cliente ?? 'Sem cliente vinculado'}</td>
                      <td>{moeda(comanda.gerada)}</td><td>{moeda(comanda.liberada)}</td>
                      <td><span className="clientes-badge" data-vinculada={comanda.situacao === 'repassada'}>{situacoes[comanda.situacao]}</span>
                        {comanda.estorno_cliente && <small>Com ajuste de estorno do cliente</small>}</td>
                      <td><button type="button" className="clientes-icone" aria-expanded={aberta}
                        aria-label={(aberta ? 'Recolher ' : 'Expandir ') + codigo}
                        aria-controls={aberta ? `repasse-comanda-${comanda.comanda_id}` : undefined}
                        onClick={() => setComandaAberta(aberta ? null : comanda.comanda_id)}>
                        <Icone nome="expand_more" />
                      </button></td>
                    </tr>
                    {aberta && <tr><td colSpan={7} className="repasse-detalhes" id={`repasse-comanda-${comanda.comanda_id}`}>
                      <table className="repasse-tabela repasse-tabela-interna" aria-label={`Itens de ${codigo}`}>
                        <thead><tr><th scope="col">Item</th><th scope="col">Base de cálculo</th><th scope="col">Percentual aplicado</th>
                          <th scope="col">Comissão gerada</th><th scope="col">Liberada</th></tr></thead>
                        <tbody>{comanda.itens.map(item => <tr key={item.item_id}>
                          <th scope="row">{item.descricao}<small>{item.tipo === 'servico' ? 'Serviço' : 'Produto'}</small></th>
                          <td>{moeda(item.base)}</td><td>{percentual.format(Number(item.percentual) / 100)}</td>
                          <td>{moeda(item.gerada)}</td><td>{moeda(item.liberada)}</td>
                        </tr>)}</tbody>
                        <tfoot><tr><th scope="row" colSpan={3}>Total da comissão</th>
                          <td>{moeda(comanda.gerada)}</td><td>{moeda(comanda.liberada)}</td></tr></tfoot>
                      </table>
                    </td></tr>}
                  </Fragment>;
                })}</tbody>
              </table>
            </div>
            <footer className="clientes-rodape listagem-paginacao">
              <span role="status">Mostrando {primeiroItem + 1}–{primeiroItem + comandasVisiveis.length} de {totalItens} comandas</span>
              {paginas > 1 && <PaginacaoListagem rotulo="Paginação do demonstrativo" pagina={paginaAtual} total={paginas} mudar={setPagina} />}
            </footer>
          </> : <p className="clientes-estado">Nenhuma comissão no período selecionado.</p>}
        </section>}

        {aba === 'Fechamentos e saldo' && <section aria-labelledby="repasse-fechamentos">
          <header className="repasse-secao-cabecalho"><h2 id="repasse-fechamentos">Fechamentos e saldo</h2></header>
          {dados.fechamentos.length ? <div className="repasse-tabela-scroll" role="region" aria-label="Fechamentos e saldo" tabIndex={0}>
            <table className="repasse-tabela">
              <thead><tr><th scope="col">Período fechado</th><th scope="col">Consolidado</th><th scope="col">Pago líquido</th>
                <th scope="col">Ajustes</th><th scope="col">Saldo a pagar</th><th scope="col">Ações</th></tr></thead>
              <tbody>{dados.fechamentos.map(f => <tr key={f.id}>
                  <th scope="row">{data(f.inicio)} a {data(f.fim)}
                    <small>Registrado em {data(f.registrado_em)}</small><small>Responsável: {f.registrado_por}</small>
                  </th>
                  <td>{moeda(f.valor)}</td><td>{moeda(f.pago)}</td><td>{moeda(f.ajuste_negativo)}</td>
                  <td>{moeda(f.disponivel)}</td>
                  <td><button type="button" disabled={bloqueada || dados.bloqueado || Number(f.disponivel) <= 0}
                    onClick={() => { setFechamento(f.id); setPagamento(''); setValor(''); }}>Registrar repasse</button></td>
                </tr>)}</tbody>
            </table>
          </div> : <p className="clientes-estado">Nenhum fechamento registrado para este profissional na filial.</p>}
          {fechamento && !pagamento && <form className="repasse-form" onSubmit={e => {
            e.preventDefault();
            enviar(`${base}/${fechamento}/pagamentos`, { valor: valor.replace(',', '.'), metodo, data_pagamento: new Date().toISOString() });
          }}>
            <h3>Registrar repasse confirmado</h3>
            <p>Registre um pagamento já confirmado externamente. O sistema não realiza transferências.</p>
            <div className="repasse-campos">
              <label>Valor (R$)<input required inputMode="decimal" value={valor} onChange={e => setValor(e.target.value)} /></label>
              <label>Método<select value={metodo} onChange={e => setMetodo(e.target.value)}>
                <option value="pix">Pix</option><option value="dinheiro">Dinheiro</option><option value="transferencia">Transferência</option>
              </select></label>
            </div>
            <div className="repasse-acoes-form">
              <button type="button" disabled={ocupado} onClick={() => setFechamento('')}>Cancelar</button>
              <button className="repasse-primario" type="submit" disabled={bloqueada || dados.bloqueado}>Confirmar repasse</button>
            </div>
          </form>}
        </section>}

        {aba === 'Histórico' && <section aria-labelledby="repasse-historico">
          <header className="repasse-secao-cabecalho"><h2 id="repasse-historico">Histórico</h2></header>
          <h3 className="repasse-nota">Repasses registrados</h3>
          {dados.pagamentos.length ? <div className="repasse-tabela-scroll" role="region" aria-label="Repasses registrados" tabIndex={0}>
            <table className="repasse-tabela">
              <thead><tr><th scope="col">Data do pagamento</th><th scope="col">Método</th><th scope="col">Valor</th>
                <th scope="col">Estornado</th><th scope="col">Ações</th></tr></thead>
              <tbody>{dados.pagamentos.map(p => <Fragment key={p.id}><tr>
                <th scope="row">{data(p.data_pagamento)}<small>Responsável: {p.registrado_por}</small></th>
                <td>{metodos[p.metodo] ?? p.metodo}</td><td>{moeda(p.valor)}</td><td>{moeda(p.estornado)}</td>
                <td><div className="repasse-atalhos">
                  <button type="button" aria-expanded={repasseAberto === p.id}
                    aria-controls={repasseAberto === p.id ? `origens-repasse-${p.id}` : undefined}
                    onClick={() => setRepasseAberto(repasseAberto === p.id ? null : p.id)}>Ver origens</button>
                  <button type="button" disabled={bloqueada || Number(p.estornado) >= Number(p.valor)}
                    onClick={() => { setFechamento(p.fechamento_id); setPagamento(p.id); setValor(''); setMotivo(''); }}>Estornar repasse</button>
                </div></td>
              </tr>
              {repasseAberto === p.id && <tr><td colSpan={5} className="repasse-detalhes" id={`origens-repasse-${p.id}`}>
                {p.itens.length ? <table className="repasse-tabela repasse-tabela-interna" aria-label="Comandas e itens deste repasse">
                  <thead><tr><th scope="col">Comanda</th><th scope="col">Item</th><th scope="col">Repassado</th>
                    <th scope="col">Estornado</th><th scope="col">Líquido</th></tr></thead>
                  <tbody>{p.itens.map(item => <tr key={item.item_id}>
                    <th scope="row">{identificarComanda(item.comanda_id)}<small>{data(item.origem)}</small></th>
                    <td>{item.descricao}</td><td>{moeda(item.valor)}</td><td>{moeda(item.estornado)}</td><td>{moeda(item.liquido)}</td>
                  </tr>)}</tbody>
                </table> : <p>Nenhum item rastreável para este repasse.</p>}
              </td></tr>}
              </Fragment>)}</tbody>
            </table>
          </div> : <p className="clientes-estado">Nenhum repasse registrado.</p>}
          <h3 className="repasse-nota">Estornos</h3>
          {dados.estornos.length ? <div className="repasse-tabela-scroll" role="region" aria-label="Estornos" tabIndex={0}>
            <table className="repasse-tabela">
              <thead><tr><th scope="col">Data</th><th scope="col">Motivo</th><th scope="col">Valor estornado</th></tr></thead>
              <tbody>{dados.estornos.map(e => <tr key={e.id}>
                <th scope="row">{data(e.registrado_em)}<small>Responsável: {e.registrado_por}</small></th>
                <td>{e.motivo}</td><td>{moeda(e.valor)}</td>
              </tr>)}</tbody>
            </table>
          </div> : <p className="clientes-estado">Nenhum estorno registrado.</p>}
          {fechamento && pagamento && <form className="repasse-form" onSubmit={e => {
            e.preventDefault();
            enviar(`${base}/${fechamento}/pagamentos/${pagamento}/estornos`, { valor: valor.replace(',', '.'), motivo });
          }}>
            <h3>Estorno administrativo</h3>
            <div className="repasse-campos">
              <label>Valor (R$)<input required inputMode="decimal" value={valor} onChange={e => setValor(e.target.value)} /></label>
              <label>Motivo<textarea required value={motivo} onChange={e => setMotivo(e.target.value)} /></label>
            </div>
            <div className="repasse-acoes-form">
              <button type="button" disabled={ocupado} onClick={() => { setFechamento(''); setPagamento(''); }}>Cancelar</button>
              <button className="repasse-primario" type="submit" disabled={bloqueada}>Confirmar estorno</button>
            </div>
          </form>}
        </section>}
      </section>
    </>}
  </section>;
}
