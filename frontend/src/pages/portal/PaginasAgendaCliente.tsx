import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { Icone } from '../../components/Icone';
import { meusAgendamentos, meuAgendamento } from '../../services/minhaAgenda';
import type { MeuAgendamento } from '../../services/minhaAgenda';
import { mensagemErro } from '../../services/erros';
import { formatarDataAgendamento } from '../publico/datasAgendamento';
import { AlterarAgendamento } from './AlterarAgendamento';
import { SeletorOpcoes } from './SeletoresReagendamento';
import type { ContextoCliente } from './LayoutCliente';

const situacoes: Record<string, string> = { pendente: 'Pendente', aguardando: 'Aguardando', em_atendimento: 'Em atendimento',
  concluido: 'Concluído', cancelado: 'Cancelado', nao_compareceu: 'Não compareceu' };
const opcoesSituacao = [{ id: 'todos', nome: 'Todas' }, { id: 'proximos', nome: 'Próximos' },
  ...Object.entries(situacoes).map(([id, nome]) => ({ id, nome }))];
const dinheiro = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const ordem = (a: MeuAgendamento, b: MeuAgendamento) => (a.data + a.hora_inicio).localeCompare(b.data + b.hora_inicio);

function useAgendaCliente() {
  const [itens, setItens] = useState<MeuAgendamento[]>();
  const [erro, setErro] = useState('');
  const [revisao, setRevisao] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    meusAgendamentos(controller.signal).then(dados => { if (!controller.signal.aborted) setItens(dados); })
      .catch(falha => { if (!controller.signal.aborted) setErro(mensagemErro(falha, 'Não foi possível carregar seus agendamentos.')); });
    return () => controller.abort();
  }, [revisao]);
  return { itens, erro, tentar: () => { setErro(''); setRevisao(n => n + 1); },
    atualizar: (a: MeuAgendamento) => setItens(lista => lista?.map(item => item.id === a.id ? a : item)) };
}

function NovoAgendamento() {
  return <Link className="landing-btn landing-btn-ouro" to="/agendar"><Icone nome="calendar_today" />Novo agendamento</Link>;
}

function Cabecalho({ titulo, descricao, acao }: { titulo: string; descricao?: string; acao?: ReactNode }) {
  return <div className="cliente-pagina-topo"><div><h1>{titulo}</h1>{descricao && <p>{descricao}</p>}</div>{acao}</div>;
}

function EstadoAgenda({ carregando, erro, tentar }: { carregando: boolean; erro: string; tentar: () => void }) {
  if (erro) return <div className="cliente-card"><p role="alert">{erro}</p><button type="button" onClick={tentar}>Consultar novamente</button></div>;
  return carregando ? <p role="status">Carregando agendamentos…</p> : null;
}

function Vazio({ titulo, texto }: { titulo: string; texto: string }) {
  return <section className="cliente-card cliente-vazio"><Icone nome="calendar_today" /><h2>{titulo}</h2><p>{texto}</p></section>;
}

function CodigoCopiavel({ codigo }: { codigo: string }) {
  const [status, setStatus] = useState('');
  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo);
      setStatus('Código copiado.');
    } catch {
      setStatus('Selecione o código para copiar.');
    }
  }
  return <div className="cliente-codigo-copiavel">
    <span>Código do agendamento <strong>{codigo}</strong></span>
    <button type="button" className="cliente-secundario" onClick={() => void copiar()}>Copiar código</button>
    {status && <small role="status">{status}</small>}
  </div>;
}

export function Cartao({ a, detalhes = false, mostrarCodigo = false, children }: {
  a: MeuAgendamento; detalhes?: boolean; mostrarCodigo?: boolean; children?: ReactNode;
}) {
  return <article className="cliente-card cliente-agendamento">
    <div className="cliente-card-topo"><h2>{a.servicos.map(s => s.nome).join(' + ')}</h2>
      <span className="cliente-status" data-status={a.status}>{situacoes[a.status.toLowerCase()] ?? a.status}</span></div>
    {a.codigo_publico && (detalhes ? <CodigoCopiavel codigo={a.codigo_publico} />
      : mostrarCodigo && <small className="cliente-codigo">Código {a.codigo_publico}</small>)}
    {detalhes && <>
      <ul>{a.servicos.map((s, i) => <li key={i}>{s.nome} · {s.duracao} min{s.valor != null && ` · ${dinheiro.format(Number(s.valor))}`}</li>)}</ul></>}
    <dl className="cliente-detalhes">
      <div><dt>Data</dt><dd>{formatarDataAgendamento(a.data)}</dd></div>
      <div><dt>Horário</dt><dd>{a.hora_inicio.slice(0, 5)}–{a.hora_fim.slice(0, 5)}</dd></div>
      <div><dt>Profissional</dt><dd>{a.barbeiro.nome}</dd></div>
      <div><dt>Unidade</dt><dd>{a.filial}{detalhes && a.endereco && <small>{a.endereco}</small>}</dd></div>
      <div><dt>Duração</dt><dd>{a.duracao} min</dd></div>
      <div><dt>Valor</dt><dd>{a.valor == null ? 'Não informado' : dinheiro.format(Number(a.valor))}</dd></div>
    </dl>
    {children && <div className="cliente-card-acoes">{children}</div>}
  </article>;
}

function VerDetalhes({ id }: { id: string }) {
  return <Link className="cliente-secundario" to={`/cliente/agendamentos/${id}`}>Ver detalhes <Icone nome="chevron_right" /></Link>;
}

export function VisaoGeralCliente() {
  const { cliente } = useOutletContext<ContextoCliente>();
  const { itens, erro, tentar } = useAgendaCliente();
  const proximo = itens?.filter(a => a.proximo).sort(ordem)[0];
  return <>
    <Cabecalho titulo={`Olá, ${cliente.nome.trim().split(/\s+/)[0]}`} descricao="Acompanhe seus atendimentos e gerencie sua conta." acao={<NovoAgendamento />} />
    <h2 className="cliente-secao-titulo">Próximo agendamento</h2>
    <EstadoAgenda carregando={!itens} erro={erro} tentar={tentar} />
    {proximo ? <Cartao a={proximo}><VerDetalhes id={proximo.id} /></Cartao>
      : itens && <Vazio titulo="Nenhum próximo agendamento" texto="Escolha um horário para seu próximo atendimento." />}
    <div className="cliente-atalhos">
      <Link to="/cliente/agendamentos"><Icone nome="calendar_today" />Meus agendamentos<Icone nome="chevron_right" /></Link>
      <Link to="/cliente/historico"><Icone nome="schedule" />Histórico de atendimentos<Icone nome="chevron_right" /></Link>
      <Link to="/cliente/dados"><Icone nome="badge" />Meus dados<Icone nome="chevron_right" /></Link>
    </div>
  </>;
}

export function ListaAgendamentosCliente() {
  const { itens, erro, tentar, atualizar } = useAgendaCliente();
  const [filtro, setFiltro] = useState('todos');
  const lista = itens?.filter(a => filtro === 'todos' || (filtro === 'proximos' ? a.proximo : a.status.toLowerCase() === filtro))
    .sort((a, b) => Number(b.proximo) - Number(a.proximo) || (a.proximo ? 1 : -1) * ordem(a, b));
  return <>
    <Cabecalho titulo="Meus agendamentos" descricao="Consulte os horários e faça alterações quando disponíveis." acao={<NovoAgendamento />} />
    <EstadoAgenda carregando={!itens} erro={erro} tentar={tentar} />
    {itens && <><div className="cliente-filtro">
      <SeletorOpcoes rotulo="Situação" selecionado={filtro} opcoes={opcoesSituacao} alterar={setFiltro} />
    </div>
      {lista?.length === 0 && <Vazio titulo="Nenhum agendamento encontrado" texto={filtro === 'todos' ? 'Seus agendamentos aparecerão aqui.' : 'Escolha outra situação para ampliar a lista.'} />}
      <div className="cliente-lista">{lista?.map(a => <Cartao key={a.id} a={a} mostrarCodigo>
        <VerDetalhes id={a.id} />
        {(a.pode_cancelar || a.pode_remarcar) && <AlterarAgendamento key={a.atualizado_em} a={a} atualizar={atualizar} />}
      </Cartao>)}</div></>}
  </>;
}

export function DetalhesAgendamentoCliente() {
  const { id } = useParams();
  const [resultado, setResultado] = useState<{ id: string; a?: MeuAgendamento; erro?: string }>();
  const [revisao, setRevisao] = useState(0);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    meuAgendamento(id, controller.signal).then(a => { if (!controller.signal.aborted) setResultado({ id, a }); })
      .catch(falha => { if (!controller.signal.aborted) setResultado({ id, erro: mensagemErro(falha, 'Não foi possível consultar este agendamento.') }); });
    return () => controller.abort();
  }, [id, revisao]);
  const atual = resultado?.id === id ? resultado : undefined;
  return <>
    <Link className="cliente-voltar" to="/cliente/agendamentos">← Meus agendamentos</Link>
    <Cabecalho titulo="Detalhes do agendamento" />
    <EstadoAgenda carregando={!atual} erro={atual?.erro ?? ''} tentar={() => { setResultado(undefined); setRevisao(n => n + 1); }} />
    {atual?.a && <Cartao a={atual.a} detalhes>
      <AlterarAgendamento key={atual.a.atualizado_em} a={atual.a} atualizar={a => setResultado({ id: a.id, a })} />
    </Cartao>}
  </>;
}

export function HistoricoCliente() {
  const { itens, erro, tentar } = useAgendaCliente();
  const historico = itens?.filter(a => a.status.toLowerCase() === 'concluido').sort((a, b) => ordem(b, a));
  return <>
    <Cabecalho titulo="Histórico de atendimentos" descricao="Consulte os atendimentos realizados na barbearia." />
    <EstadoAgenda carregando={!itens} erro={erro} tentar={tentar} />
    {historico?.length === 0 && <Vazio titulo="Nenhum atendimento no histórico" texto="Os atendimentos concluídos aparecerão aqui." />}
    <div className="cliente-lista">{historico?.map(a => <Cartao key={a.id} a={a}><VerDetalhes id={a.id} /></Cartao>)}</div>
  </>;
}
