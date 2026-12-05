import { useLocation, useNavigate } from 'react-router-dom';
import { SeletorOpcoes, SeletorDataReagendamento } from '../portal/SeletoresReagendamento';
import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import type { CSSProperties } from 'react';
import api from '../../services/api';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import { mensagemErro, deveConferirRegistros, escritaIncerta } from '../../services/erros';
import { consultarHorariosAgenda, dataLocal, minutoAgenda, profissionaisNaOrdemDaAgenda } from '../../services/agenda';
import type { Bloqueio } from '../../services/bloqueiosAgenda';
import { useUsuario } from '../../services/usuario';
import { useFilial } from '../../services/filialEstado';
import { podeOperarAgenda, profissionaisParaCriacao, podeCancelarAgendamento } from '../../services/permissoesAgenda';
import rodrigoImg from '../../assets/rodrigo_relaxa.png';
import higorImg from '../../assets/higor_rodrigo.png';
import './Agenda.css';
import './AgendaRedesign.css';
import { AgendaDetalhes } from './AgendaDetalhes';
import { Icone } from '../../components/Icone';
import { AlertasEstoque } from '../../components/AlertasEstoque';
import { diaRecife, moeda, statusAtendimento } from '../../services/comandas';
import { centavos, decimal } from '../../services/financeiro';
import { NovoAgendamentoModal } from './NovoAgendamentoModal';
import { BloqueiosAgenda } from './BloqueiosAgenda';
import { CancelamentoAgendamentoModal } from './CancelamentoAgendamentoModal';
import { podeReagendar } from '../../services/reagendamento';

interface Agendamento {
  id: string;
  codigoPublico?: string;
  data: string;
  barbeiroNome: string;
  horario: string;
  horarioCompleto: string;
  termino: string;
  terminoCompleto: string;
  cliente: string;
  clienteId: string;
  servicos: string[];
  valorServicos?: string;
  servico: string;
  contato: string;
  barbeiroId: string;

  versao: string | null;
  faltaMotivo: string | null;
  observacoes: string | null;
  faltaData: string | null;
  faltaAutor: string | null;
  divergenciasInsumos: DivergenciaInsumo[];
  status: string;
}
type DivergenciaInsumo = { produto_id: string; nome: string; unidade: string; nao_baixada: string };
interface AgendamentoApi {
  id: string;
  codigo_publico?: string;
  data: string;
  hora_inicio: string;
  hora_fim: string;
  atualizado_em?: string | null;
  falta_motivo?: string | null;
  observacoes?: string | null;
  falta_registrada_em?: string | null;
  falta_registrada_por?: string | null;
  divergencias_insumos?: DivergenciaInsumo[];
  status: string;
  cliente: { id: string; nome: string; telefone: string };
  barbeiro: { id: string; nome: string };
  servicos: { preco?: string | number; servico: { nome: string } }[];
}



const intervaloGrade = 15;
const formatarHora = (minuto: number) =>
  `${String(Math.floor(minuto / 60)).padStart(2, '0')}:${String(minuto % 60).padStart(2, '0')}`;

type EventoGrade =
  | { tipo: 'reserva'; inicio: number; fim: number; item: Agendamento }
  | { tipo: 'bloqueio'; inicio: number; fim: number; item: Bloqueio }
  | { tipo: 'livre'; inicio: number; fim: number; hora: string };

function posicionarEventos(eventos: EventoGrade[]) {
  const grupos: { fim: number; faixas: number[]; eventos: { evento: EventoGrade; faixa: number }[] }[] = [];
  for (const evento of eventos.sort((a, b) => a.inicio - b.inicio || b.fim - a.fim)) {
    const anterior = grupos.at(-1);
    const grupo = anterior && anterior.fim > evento.inicio ? anterior : { fim: evento.fim, faixas: [], eventos: [] };
    if (grupo !== anterior) grupos.push(grupo);
    const livre = grupo.faixas.findIndex(fim => fim <= evento.inicio);
    const faixa = livre === -1 ? grupo.faixas.length : livre;
    grupo.faixas[faixa] = evento.fim;
    grupo.fim = Math.max(grupo.fim, evento.fim);
    grupo.eventos.push({ evento, faixa });
  }
  return grupos.flatMap(grupo => grupo.eventos.map(item => ({ ...item, largura: 100 / grupo.faixas.length })));
}

export function Agenda() {
  const navegar = useNavigate();
  const { state } = useLocation();
  const [dataAtual, setDataAtual] = useState(() => new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(state?.dia ?? '') ? state.dia + 'T12:00:00' : diaRecife() + 'T12:00:00',
  ));
  const [agora, setAgora] = useState(() => new Date());
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [profissional, setProfissional] = useState('');
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');
  const incluirCancelados = filtroStatus === 'cancelado' || filtroStatus === 'todos-com-cancelados';
  const botaoSelecionado = useRef<HTMLButtonElement>(null);
  const gradeRolavel = useRef<HTMLDivElement>(null);
  const indicadorAgora = useRef<HTMLDivElement>(null);
  const rolagemInicialFeita = useRef(false);
  useEffect(() => {
    const timer = window.setInterval(() => setAgora(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const [modalAberto, setModalAberto] = useState(false);

  const [bloqueando, setBloqueando] = useState(false);
  const [bloqueioSelecionado, setBloqueioSelecionado] = useState<{ data: string; id: string }>();
  const [listaBloqueios, setListaBloqueios] = useState<{ data: string; itens: Bloqueio[] }>();
  const [consultaGrade, setConsultaGrade] = useState<{ data: string; revisao: number; lista: typeof listaBloqueios; horarios: Record<string, string[]>; falhou: boolean }>();
  const receberBloqueios = useCallback((data: string, itens: Bloqueio[]) => setListaBloqueios({ data, itens }), []);
  const [cancelamento, setCancelamento] = useState<{ id: string; historico: boolean } | null>(null);
  const [nota, setNota] = useState<{ id: string; texto: string } | null>(null);


  const [codigoBuscado, setCodigoBuscado] = useState('');
  const [sucesso, setSucesso] = useState(typeof state?.sucesso === 'string' ? state.sucesso : '');
  const [falta, setFalta] = useState<{ id: string; motivo: string } | null>(null);
  const usuario = useUsuario();
  const { filialId, filiais } = useFilial();
  const [carregandoAgenda, setCarregandoAgenda] = useState(true);
  const [erroProfissionais, setErroProfissionais] = useState('');
  const [tentativaProfissionais, setTentativaProfissionais] = useState(0);
  const [erroAgenda, setErroAgenda] = useState('');
  const [erroAcao, setErroAcao] = useState('');
  const [alterando, setAlterando] = useState(false);
  const atualizando = useRef(false);
  const [recarregar, setRecarregar] = useState(0);
  interface Barbeiro {
  id: string;
  nome: string;
}

const FOTOS: Record<string, string> = {
  'Rodrigo Relaxa': rodrigoImg,
  'Higor Rodrigo': higorImg,
};
const [barbeiros, setBarbeiros] = useState<Barbeiro[]>([]);

useEffect(() => {
  let ativo = true;
  api.get<Barbeiro[]>('/usuarios/barbeiros', { params: { priorizar_chefes: true } }).then((profissionais) => {
    if (!ativo) return;
    setBarbeiros(profissionais.data);
    setErroProfissionais('');
  }).catch((falha: unknown) => {
    if (!ativo) return;
    setBarbeiros([]);
    setErroProfissionais(mensagemErro(falha, 'Não foi possível carregar os profissionais'));
  });
  return () => { ativo = false; };
}, [tentativaProfissionais]);

  const barbeirosCriacao = profissionaisParaCriacao(usuario, barbeiros);

  const [agendamentos, setAgendamentos] = useState<Agendamento[]>([]);

useEffect(() => {
  let ativo = true;
  const dia = dataLocal(dataAtual); // formato AAAA-MM-DD

  api
    .get<AgendamentoApi[]>('/agendamentos', { params: { data: dia, incluir_cancelados: incluirCancelados, codigo_publico: codigoBuscado || undefined } })
    .then((resposta) => {
      if (!ativo) return;
      setErroAgenda('');
      setAgendamentos(
        resposta.data.filter(a => !codigoBuscado || a.codigo_publico === codigoBuscado).map((a) => ({
          id: a.id,
          codigoPublico: a.codigo_publico,
          data: a.data,
          barbeiroNome: a.barbeiro.nome,
          horario: a.hora_inicio.slice(0, 5),
          horarioCompleto: a.hora_inicio,
          termino: a.hora_fim.slice(0, 5),
          terminoCompleto: a.hora_fim,
          cliente: a.cliente.nome,
          clienteId: a.cliente.id,
          servicos: a.servicos.map(({ servico }) => servico.nome),
          valorServicos: a.servicos.length && a.servicos.every(s => s.preco != null)
            ? decimal(a.servicos.reduce((total, s) => total + centavos(String(s.preco)), 0)) : undefined,
          servico:
            a.servicos.length > 1
              ? `${a.servicos[0].servico.nome} + ${a.servicos.length - 1} Serviços`
              : a.servicos[0]?.servico.nome ?? '',
          contato: a.cliente.telefone,
          barbeiroId: a.barbeiro.id,
          status: a.status,
          versao: a.atualizado_em ?? null,
          faltaMotivo: a.falta_motivo ?? null,
          observacoes: a.observacoes ?? null,
          faltaData: a.falta_registrada_em ?? null,
          faltaAutor: a.falta_registrada_por ?? null,
          divergenciasInsumos: a.divergencias_insumos ?? [],

        }))
      );
    })
    .catch((falha: unknown) => {
      if (!ativo) return;
      setAgendamentos([]);
      setErroAgenda(mensagemErro(falha, 'Não foi possível carregar os agendamentos'));
    }).finally(() => { if (ativo) setCarregandoAgenda(false); });
  return () => { ativo = false; };
}, [dataAtual, recarregar, incluirCancelados, codigoBuscado, filialId]);

  const dia = dataLocal(dataAtual);
  useEffect(() => {
    if (!filialId || codigoBuscado || !barbeiros.length) return;
    const controller = new AbortController();
    const { signal } = controller;
    const elegiveis = profissionaisParaCriacao({ id: usuario.id, perfil: usuario.perfil }, barbeiros);
    void Promise.allSettled(elegiveis.map(async p =>
      [p.id, await consultarHorariosAgenda(filialId, p.id, dia, 1, signal, true)] as const
    )).then(resultados => {
      if (signal.aborted) return;
      setConsultaGrade({
        data: dia, revisao: recarregar, lista: listaBloqueios,
        horarios: Object.fromEntries(resultados.flatMap(r => r.status === 'fulfilled' ? [r.value] : [])),
        falhou: resultados.some(r => r.status === 'rejected'),
      });
    });
    return () => controller.abort();
  }, [filialId, dia, codigoBuscado, barbeiros, usuario.id, usuario.perfil, recarregar, listaBloqueios]);
  const consultaAtual = consultaGrade?.data === dia && consultaGrade.revisao === recarregar && consultaGrade.lista === listaBloqueios
    ? consultaGrade : undefined;
  const horariosLivres = !codigoBuscado && !erroAgenda && !carregandoAgenda ? consultaAtual?.horarios : undefined;
  const bloqueiosAtuais = !codigoBuscado && listaBloqueios?.data === dia ? listaBloqueios.itens : [];
  const todosProfissionais = profissionaisNaOrdemDaAgenda(
    barbeiros,
    agendamentos.map(item => ({ id: item.barbeiroId, nome: item.barbeiroNome })),
    bloqueiosAtuais.map(item => item.barbeiro_id),
  );
  const profissionaisVisiveis = todosProfissionais.filter(p =>
    codigoBuscado ? agendamentos.some(item => item.barbeiroId === p.id) : !profissional || p.id === profissional);
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  const telefoneBusca = termo.replace(/\D/g, '');
  const visiveis = agendamentos.filter(item =>
    codigoBuscado ? item.codigoPublico === codigoBuscado : item.data === dia &&
    (!profissional || item.barbeiroId === profissional) &&
    (!termo || item.cliente.toLocaleLowerCase('pt-BR').includes(termo) ||
      (telefoneBusca && item.contato?.replace(/\D/g, '').includes(telefoneBusca))) &&
    (!filtroStatus || filtroStatus === 'todos-com-cancelados' || filtroStatus === item.status));
  const item = agendamentos.find(reserva => reserva.id === selecionado);
  const podeRemarcar = !!item && podeReagendar(usuario, item.barbeiroId, item.status);
  const podeCancelar = !!item && podeOperarAgenda(usuario, item.barbeiroId) &&
    podeCancelarAgendamento(item.status);
  const podeRegistrarFalta = item?.status === 'pendente' && !!item.versao && ['admin', 'recepcao'].includes(usuario.perfil) &&
    Date.parse(`${item.data}T${item.terminoCompleto}-03:00`) <= agora.getTime();
  const horaAtual = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Recife', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(agora);
  const agoraEmMinutos = minutoAgenda(horaAtual);
  const diaAtual = diaRecife(agora);
  const unidade = filiais.find(f => f.id === filialId)?.nome ?? 'Unidade atual';

  const colunas = profissionaisVisiveis.map(p => {
    const ocupados: EventoGrade[] = [
      ...visiveis.filter(a => a.barbeiroId === p.id).map((item): EventoGrade => ({
        tipo: 'reserva', item, inicio: minutoAgenda(item.horarioCompleto), fim: minutoAgenda(item.terminoCompleto),
      })),
      ...bloqueiosAtuais.filter(b => b.barbeiro_id === p.id).map((item): EventoGrade => ({
        tipo: 'bloqueio', item, inicio: minutoAgenda(item.hora_inicio), fim: minutoAgenda(item.hora_fim),
      })),
    ];
    const limites = ocupados.filter(evento => evento.tipo === 'bloqueio' ||
      (evento.tipo === 'reserva' && !['cancelado', 'nao_compareceu'].includes(evento.item.status)));
    const livres = (horariosLivres?.[p.id] ?? []).flatMap((hora): EventoGrade[] => {
      const inicio = minutoAgenda(hora);
      if (dia < diaAtual || (dia === diaAtual && inicio <= agoraEmMinutos)) return [];
      if (limites.some(evento => evento.inicio <= inicio && evento.fim > inicio)) return [];
      const proximaMarcacao = (Math.floor(inicio / intervaloGrade) + 1) * intervaloGrade;
      const fim = Math.min(proximaMarcacao, ...limites.filter(evento => evento.inicio > inicio).map(evento => evento.inicio));
      return [{ tipo: 'livre', hora, inicio, fim }];
    });
    return { ...p, eventos: posicionarEventos([...ocupados, ...livres]) };
  });
  const eventos = colunas.flatMap(p => p.eventos.map(({ evento }) => evento));
  const inicioGrade = Math.floor(Math.min(8 * 60, ...eventos.map(e => e.inicio)) / intervaloGrade) * intervaloGrade;
  const fimGrade = Math.ceil(Math.max(18 * 60 + intervaloGrade, ...eventos.map(e => e.fim)) / intervaloGrade) * intervaloGrade;
  const marcacoes = Array.from({ length: (fimGrade - inicioGrade) / intervaloGrade }, (_, i) => inicioGrade + i * intervaloGrade);
  const linhaAgora = !codigoBuscado && dia === diaAtual && agoraEmMinutos >= inicioGrade && agoraEmMinutos < fimGrade;
  const posicaoGrade = (minuto: number) => `calc(var(--agenda-passo) * ${(minuto - inicioGrade) / intervaloGrade})`;

  useLayoutEffect(() => {
    const grade = gradeRolavel.current;
    const indicador = indicadorAgora.current;
    if (rolagemInicialFeita.current || carregandoAgenda || !grade || !indicador) return;
    const cabecalho = grade.querySelector('.agenda-grade-cabecalho');
    const alturaCabecalho = cabecalho?.getBoundingClientRect().height ?? 0;
    const distancia = indicador.getBoundingClientRect().top - grade.getBoundingClientRect().top;
    grade.scrollTop += distancia - alturaCabecalho - 24;
    rolagemInicialFeita.current = true;
  }, [carregandoAgenda, colunas.length, linhaAgora, inicioGrade]);

  function abrirNovoHorario(barbeiroId?: string, hora?: string) {
    navegar('/agendamentos/novo', { state: { dia, filialId, barbeiroId, hora } });
  }

  function fecharDetalhes(restaurarFoco = false) {
    setSelecionado(null);
    setBloqueioSelecionado(undefined);
    setNota(null);
    setFalta(null);
    setErroAcao('');
    if (restaurarFoco) botaoSelecionado.current?.focus();
  }

  const formatarDataExibicao = (date: Date) =>
    date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });

  const MudarDia = (dias: number) => {
    const novaData = new Date(dataAtual);
    novaData.setDate(novaData.getDate() + dias);
    setCarregandoAgenda(true);
    fecharDetalhes();
    if (codigoBuscado) { setCodigoBuscado(''); setBusca(''); }
    setDataAtual(novaData);
  };

  const PROXIMO_STATUS: Record<string, string> = {
  pendente: 'aguardando',
  aguardando: 'em_atendimento',
  em_atendimento: 'concluido',
};

function recarregarAgenda(dia?: string) {
  if (dia && dia !== dataLocal(dataAtual)) {
    const [ano, mes, data] = dia.split('-').map(Number);
    setDataAtual(new Date(ano, mes - 1, data, 12));
  }
  setCarregandoAgenda(true);
  setRecarregar((n) => n + 1);
}

async function salvarObservacoes(item: Agendamento, texto: string) {
  if (atualizando.current || carregandoAgenda || !podeOperarAgenda(usuario, item.barbeiroId)) return;
  const marca = contextoAtual();
  atualizando.current = true;
  setAlterando(true); setErroAcao('');
  try {
    await api.patch(`/agendamentos/${item.id}/observacoes`, {
      observacoes: texto.trim() || null, atualizado_em_esperado: item.versao,
    }, { params: { filial_id: marca.filialId } });
    if (contextoValido(marca)) {
      setNota(null); setSucesso('Observações salvas.'); recarregarAgenda();
    }
  } catch (falha) {
    if (contextoValido(marca)) setErroAcao(mensagemErro(falha, 'Não foi possível salvar as observações.'));
  } finally { atualizando.current = false; setAlterando(false); }
}

const trocarStatus = async (item: Agendamento, motivoFalta?: string) => {
  const novo = motivoFalta === undefined ? PROXIMO_STATUS[item.status] : 'nao_compareceu';
  if (!podeOperarAgenda(usuario, item.barbeiroId) || !novo || atualizando.current || carregandoAgenda) return;
  const contexto = contextoAtual();
  atualizando.current = true;
  setAlterando(true);
  setErroAcao('');
  try {
    const dados = motivoFalta === undefined ? { status: novo } : {
      status: novo, falta_motivo: motivoFalta, confirmado: true, atualizado_em_esperado: item.versao,
    };
    await api.patch(`/agendamentos/${item.id}/status`, dados, { params: { filial_id: contexto.filialId } });
    if (!contextoValido(contexto)) return;
    if (motivoFalta !== undefined) { setFalta(null); setSucesso('Não comparecimento registrado.'); }
    if (novo === 'concluido') setSucesso('Atendimento concluído.');
    recarregarAgenda();
  } catch (e: unknown) {
    if (!contextoValido(contexto)) return;
    setErroAcao(mensagemErro(e, 'Erro ao alterar agendamento') + (escritaIncerta(e) ? ' Confira a agenda antes de repetir a operação.' : ''));
    if (deveConferirRegistros(e)) recarregarAgenda();
  } finally {
    atualizando.current = false;
    setAlterando(false);
  }
};
  return (
    <div className="agenda-content">
      <header className="agenda-top-bar">
        <div>
          <h1 className="agenda-title">Agendamentos do dia</h1>
          <p className="agenda-subtitle">{unidade} · {formatarDataExibicao(dataAtual)}</p>
        </div>
        {filialId && ['admin', 'recepcao'].includes(usuario.perfil) && <AlertasEstoque filialId={filialId} compacto />}
      </header>
      <div className="agenda-barras">
        <div className="agenda-periodo" role="group" aria-label="Navegação por data">
          <button type="button" className="agenda-controle" onClick={() => {
            fecharDetalhes(); setCodigoBuscado(''); setBusca(''); recarregarAgenda(diaRecife());
          }}>Hoje</button>
          <button type="button" className="agenda-controle" onClick={() => {
            const amanha = new Date(diaRecife() + 'T12:00:00');
            amanha.setDate(amanha.getDate() + 1);
            fecharDetalhes(); setCodigoBuscado(''); setBusca(''); recarregarAgenda(dataLocal(amanha));
          }}>Amanhã</button>
          <button type="button" className="agenda-controle agenda-icone" onClick={() => MudarDia(-1)} aria-label="Dia anterior"><Icone nome="chevron_left" /></button>
          <SeletorDataReagendamento rotulo="Data da agenda" valor={dia} hoje={diaAtual} compacto limpar={false} alterar={valor => {
            fecharDetalhes(); setCodigoBuscado(''); setBusca(''); recarregarAgenda(valor);
          }} />
          <button type="button" className="agenda-controle agenda-icone" onClick={() => MudarDia(1)} aria-label="Próximo dia"><Icone nome="chevron_right" /></button>
        </div>
        <div className="agenda-actions">
          {usuario.perfil !== 'recepcao' && <button className="agenda-controle agenda-controle-bloquear" disabled={!barbeirosCriacao.length}
            onClick={() => setBloqueando(true)}><Icone nome="lock" />Bloquear horários</button>}
          {['admin', 'recepcao'].includes(usuario.perfil) && <button className="agenda-controle" disabled={!barbeirosCriacao.length}
            onClick={() => { setSucesso(''); setModalAberto(true); }}>Atender agora</button>}
          <button className="agenda-controle agenda-controle-primario" disabled={!barbeirosCriacao.length}
            onClick={() => abrirNovoHorario()}>Novo agendamento</button>
        </div>
      </div>

      <form className="agenda-filtros" role="search" onSubmit={evento => {
        evento.preventDefault();
        const codigo = busca.trim().toUpperCase();
        if (!/^RB-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(codigo)) return;
        fecharDetalhes();
        setCodigoBuscado(codigo);
        recarregarAgenda();
      }}>
        <div className="agenda-busca-unificada">
          <Icone nome="search" />
          <input className="agenda-controle" aria-label="Buscar por nome, telefone ou código" type="search"
            placeholder="Nome, telefone ou código RB" value={busca} onChange={e => {
              setBusca(e.target.value);
              if (codigoBuscado) { fecharDetalhes(); setCarregandoAgenda(true); setCodigoBuscado(''); }
            }} />
          <button className="agenda-controle" type="submit" title="Pressione Enter para buscar um código RB"
            disabled={!/^RB-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/i.test(busca.trim())}>Buscar</button>
        </div>
        <SeletorOpcoes rotulo="Profissional" compacto selecionado={profissional} desabilitado={!!codigoBuscado}
          opcoes={[{ id: '', nome: 'Todos os profissionais' }, ...todosProfissionais]} alterar={setProfissional} />
        <SeletorOpcoes rotulo="Status" compacto selecionado={filtroStatus} desabilitado={alterando}
          opcoes={[{ id: '', nome: 'Todos os ativos' }, { id: 'todos-com-cancelados', nome: 'Todos, incluindo cancelados' },
            ...Object.entries(statusAtendimento).map(([id, nome]) => ({ id, nome }))]} alterar={valor => {
          if ((valor === 'cancelado' || valor === 'todos-com-cancelados') !== incluirCancelados) setCarregandoAgenda(true);
          setFiltroStatus(valor);
        }} />
        <button className="agenda-controle agenda-icone" type="button" title="Atualizar agenda" aria-label="Atualizar agenda"
          disabled={carregandoAgenda || alterando} onClick={() => recarregarAgenda()}><Icone nome="refresh" /></button>
      </form>
      {filialId && <BloqueiosAgenda key={`${usuario.id}:${filialId}:${dia}`} data={dia}
        filialId={filialId} profissionais={barbeiros} usuario={usuario} formulario={bloqueando} onFechar={() => setBloqueando(false)}
        bloqueioSelecionado={bloqueioSelecionado?.data === dia ? bloqueioSelecionado.id : undefined}
        onFecharDetalhe={() => setBloqueioSelecionado(undefined)} onLista={receberBloqueios} atualizacao={recarregar} />}
      {carregandoAgenda && <p className="agenda-mensagem" role="status">Carregando agenda…</p>}
      {erroProfissionais && <p className="agenda-mensagem" role="alert">{erroProfissionais} <button type="button"
        onClick={() => setTentativaProfissionais(n => n + 1)}>Recarregar profissionais</button></p>}
      {erroAgenda && <p className="agenda-mensagem" role="alert">{erroAgenda}</p>}
      {!codigoBuscado && consultaAtual?.falhou && <p className="agenda-mensagem" role="status">
        Não foi possível consultar todos os horários livres. Use Atualizar agenda para tentar novamente.
      </p>}
      {sucesso && <p className="agenda-mensagem" role="status">{sucesso}</p>}
      {!carregandoAgenda && !erroAgenda && !visiveis.length && <p className="agenda-mensagem" role="status">
        {codigoBuscado ? 'Nenhum agendamento encontrado para este código na unidade atual.' : 'Nenhum agendamento para os filtros selecionados.'}
      </p>}
      {!!colunas.length && <div ref={gradeRolavel} className="agenda-grade-scroll" tabIndex={0} role="region" aria-label="Grade de agendamentos por horário e profissional">
        <div className="agenda-grade" style={{ gridTemplateColumns: `4.25rem repeat(${colunas.length}, minmax(11rem, 17rem))` }}>
          <div className="agenda-grade-cabecalho agenda-hora">Horário</div>
          {colunas.map(p => <div className="agenda-grade-cabecalho" key={p.id}>
            <span className="agenda-avatar">{FOTOS[p.nome] ? <img src={FOTOS[p.nome]} alt="" /> : p.nome[0]}</span>
            <strong>{p.nome}</strong>
          </div>)}
          <div className="agenda-grade-marcacoes agenda-hora">
            {marcacoes.map(minuto => <time className="agenda-grade-marcacao" key={minuto}>{formatarHora(minuto)}</time>)}
          </div>
          {colunas.map(p => <div className="agenda-grade-profissional" key={p.id} aria-label={p.nome}>
            {p.eventos.map(({ evento, faixa, largura }) => {
              const { inicio, fim } = evento;
              const duracao = fim - inicio;
              const estilo: CSSProperties = {
                insetBlockStart: posicaoGrade(inicio),
                insetBlockEnd: `calc(var(--agenda-passo) * ${(fimGrade - fim) / intervaloGrade})`,
                insetInlineStart: `calc(${faixa * largura}% + 3px)`,
                inlineSize: `calc(${largura}% - 6px)`,
              };
              if (evento.tipo === 'livre') return <button type="button" key={evento.hora} className="agenda-horario-livre" style={estilo}
                data-curto={duracao < 10 || undefined}
                title={`Novo agendamento às ${evento.hora}`}
                aria-label={`Disponível, ${p.nome}, ${evento.hora}. Novo agendamento`}
                onClick={() => abrirNovoHorario(p.id, evento.hora)} />;
              if (evento.tipo === 'bloqueio') {
                const b = evento.item;
                const intervalo = `${b.hora_inicio.slice(0, 5)}–${b.hora_fim.slice(0, 5)}`;
                return <button type="button" key={b.id} className="agenda-bloqueio-grade" style={estilo}
                  data-curto={duracao < 30 || undefined} data-minimo={duracao < 10 || undefined} title={b.motivo || intervalo}
                  aria-label={`Indisponível, ${p.nome}, ${intervalo}${b.motivo ? `, ${b.motivo}` : ''}`}
                  onClick={() => { fecharDetalhes(); setBloqueioSelecionado({ data: dia, id: b.id }); }}>
                  <span className="agenda-bloqueio-titulo"><Icone nome="lock" /><strong>Indisponível</strong></span>
                  <span className="agenda-bloqueio-intervalo">{intervalo}</span>
                  {duracao >= 45 && b.motivo && <span className="agenda-bloqueio-motivo">{b.motivo}</span>}
                </button>;
              }
              const reserva = evento.item;
              const status = statusAtendimento[reserva.status] ?? reserva.status;
              const servicosCard = duracao >= 30 ? reserva.servicos.join(' · ') : reserva.servico;
              const valor = duracao >= 30 && reserva.valorServicos != null && podeOperarAgenda(usuario, reserva.barbeiroId)
                ? moeda(reserva.valorServicos) : undefined;
              return <button type="button" key={reserva.id} className="agenda-reserva" style={estilo}
                data-status={reserva.status} data-curto={duracao < 30 || undefined} data-minimo={duracao < 15 || undefined}
                data-micro={duracao < 10 || undefined}
                aria-expanded={selecionado === reserva.id}
                aria-label={`${reserva.cliente}, ${reserva.servicos.join(', ')}, ${reserva.horario} a ${reserva.termino}, ${status}`}
                title={`${reserva.cliente} · ${reserva.servicos.join(' · ')}`}
                onClick={e => {
                  botaoSelecionado.current = e.currentTarget;
                  setNota(null); setFalta(null); setErroAcao(''); setSelecionado(reserva.id);
                }}>
                <span className="agenda-reserva-topo"><strong>{reserva.cliente}</strong><span className="agenda-status">{status}</span></span>
                <span className="agenda-reserva-servico">{servicosCard}</span>
                <span className="agenda-reserva-rodape">
                  <small>{reserva.horario}–{reserva.termino}{codigoBuscado && ` · ${reserva.data.split('-').reverse().join('/')}`}{reserva.codigoPublico && ` · ${reserva.codigoPublico}`}</small>
                  {valor && <strong>{valor}</strong>}
                </span>
              </button>;
            })}
          </div>)}
          {linhaAgora && <div ref={indicadorAgora} className="agenda-linha-agora" style={{ insetBlockStart: posicaoGrade(agoraEmMinutos) }}>
            <span>Agora {horaAtual}</span>
          </div>}
        </div>
      </div>}
      {item && filialId && <AgendaDetalhes key={`detalhes:${item.id}`} item={item} usuario={usuario} filialId={filialId}
          filialNome={filiais.find(f => f.id === filialId)?.nome} revisao={recarregar}
          aoFechar={() => fecharDetalhes(true)} aoAtualizar={recarregarAgenda}
          modalAberto={!!cancelamento}
          acoesSecundarias={podeRemarcar || podeCancelar ? <>
            {podeRemarcar && <button type="button"
              disabled={alterando || carregandoAgenda} onClick={() => navegar('/agendamentos/' + encodeURIComponent(item.id) + '/reagendar', { state: { dia } })}>
              <Icone nome="calendar_today" /> Reagendar
            </button>}
            {podeCancelar && <button type="button" className="agenda-detalhes-cancelar" disabled={alterando || carregandoAgenda}
              onClick={() => { setSucesso(''); setCancelamento({ id: item.id, historico: false }); }}>
              <Icone nome="close" /> Cancelar agendamento
            </button>}
          </> : undefined}
          acaoAdicional={item.status === 'cancelado' ? (
            <button type="button" onClick={() => setCancelamento({ id: item.id, historico: true })}>
              <Icone nome="history" /> Consultar histórico
            </button>
          ) : podeRegistrarFalta && falta?.id !== item.id ? (
            <button type="button" disabled={alterando || carregandoAgenda} onClick={() => setFalta({ id: item.id, motivo: '' })}>
              <Icone nome="info" /> Registrar falta
            </button>
          ) : undefined}
          acaoPrincipal={podeOperarAgenda(usuario, item.barbeiroId) && PROXIMO_STATUS[item.status] ? (
            <button type="button" className={item.status === 'em_atendimento' ? 'agenda-acao-secundaria' : 'btn-novo'}
              disabled={alterando || carregandoAgenda} onClick={() => trocarStatus(item)}>
              <Icone nome={item.status === 'em_atendimento' ? 'check_circle' : 'arrow_forward'} />
              {item.status === 'pendente' ? 'Registrar chegada' : item.status === 'aguardando' ? 'Iniciar atendimento' : 'Concluir atendimento'}
            </button>
          ) : undefined}
          editarObservacoes={podeOperarAgenda(usuario, item.barbeiroId) && nota?.id !== item.id ? (
            <button type="button" className="agenda-editar-nota" aria-label="Editar observações" title="Editar observações"
              disabled={alterando || carregandoAgenda} onClick={() => {
                setSucesso(''); setNota({ id: item.id, texto: item.observacoes ?? '' });
              }}><Icone nome="edit" /></button>
          ) : undefined}
          formularioObservacoes={podeOperarAgenda(usuario, item.barbeiroId) && nota?.id === item.id ? (
            <form className="agenda-detalhes-acoes" onSubmit={e => { e.preventDefault(); void salvarObservacoes(item, nota.texto); }}>
              <label className="acesso-sr" htmlFor="agenda-nota">Observações do atendimento</label>
              <textarea id="agenda-nota" rows={3} maxLength={1000} value={nota.texto} disabled={alterando}
                onChange={e => setNota({ id: item.id, texto: e.target.value })} />
              <button type="submit" disabled={alterando || carregandoAgenda}><Icone nome="check" /> Salvar observações</button>
              <button type="button" disabled={alterando} onClick={() => setNota(null)}><Icone nome="close" /> Fechar edição</button>
            </form>
          ) : undefined}>
          {erroAcao && <p role="alert">{erroAcao}</p>}
          {item.status === 'cancelado' && <p>Cancelado</p>}
          {item.status === 'nao_compareceu' && <details><summary>Não compareceu</summary>
            <p>{item.faltaMotivo}</p>
            <p>{item.faltaData && new Date(item.faltaData).toLocaleString('pt-BR', { timeZone: 'America/Recife' })}</p>
            <p>Responsável: {item.faltaAutor}</p>
          </details>}
          {podeRegistrarFalta && falta?.id === item.id &&
            <form onSubmit={e => { e.preventDefault(); if (falta.motivo.trim()) void trocarStatus(item, falta.motivo.trim()); }}>
              <label>Motivo do não comparecimento<input required maxLength={1000} value={falta.motivo}
                onChange={e => setFalta({ id: item.id, motivo: e.target.value })} /></label>
              <button disabled={alterando || carregandoAgenda}><Icone nome="check" /> Confirmar falta</button>
              <button type="button" onClick={() => setFalta(null)}><Icone nome="arrow_back" /> Voltar</button>
            </form>}
          {!!item.divergenciasInsumos.length && <div role="status">
            <strong>Baixa incompleta de insumos. Confira o estoque para ajuste manual.</strong>
            <ul>{item.divergenciasInsumos.map(i => <li key={i.produto_id}>
              {i.nome}: {Number(i.nao_baixada).toLocaleString('pt-BR')} {i.unidade} sem baixa
            </li>)}</ul>
          </div>}
      </AgendaDetalhes>}
      {cancelamento && <CancelamentoAgendamentoModal key={`cancelamento:${cancelamento.id}`} agendamentoId={cancelamento.id} historico={cancelamento.historico} usuario={usuario}
        onFechar={() => { setCancelamento(null); recarregarAgenda(); }} onConferir={() => recarregarAgenda()}
        onSalvo={() => {
          const id = cancelamento.id;
          setCancelamento(null);
          fecharDetalhes();
          setAgendamentos(atuais => incluirCancelados
            ? atuais.map(reserva => reserva.id === id ? { ...reserva, status: 'cancelado' } : reserva)
            : atuais.filter(reserva => reserva.id !== id));
          if (codigoBuscado && !incluirCancelados) { setCodigoBuscado(''); setBusca(''); }
          setSucesso('Agendamento cancelado. O histórico foi preservado.');
          recarregarAgenda();
        }} />}

       {modalAberto && <NovoAgendamentoModal imediato dataInicial={dataLocal(dataAtual)} aberto={modalAberto} onFechar={() => { setModalAberto(false); recarregarAgenda(); }} onConferir={recarregarAgenda} onSalvo={(dia, recuperado) => {
    setModalAberto(false);
    setSucesso(recuperado ? 'Solicitação confirmada. Confira o atendimento na agenda.' : 'Atendimento iniciado.');
    recarregarAgenda(dia);
  }}barbeiros={barbeirosCriacao} />}
    </div>
  );
}

export default Agenda;
