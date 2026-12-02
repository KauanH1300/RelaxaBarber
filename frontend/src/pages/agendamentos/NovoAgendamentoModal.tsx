import { dataAtendimento, diaRecife, moeda } from '../../services/comandas';
import { SeletorOpcoes, SeletorDataReagendamento } from '../portal/SeletoresReagendamento';
import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import api from '../../services/api';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import { mensagemErro, deveConferirRegistros, escritaAgendaIncerta } from '../../services/erros';
import { SugestoesAgenda } from './SugestoesAgenda';
import { consultarHorariosAgenda, formatarTelefone, iniciaisAgenda, minutoAgenda } from '../../services/agenda';
import { Icone } from '../../components/Icone';
import { FormCliente } from '../unidade/FormCliente';
import { consultarCliente, podeGerenciarClientes } from '../../services/clientes';
import { centavos, decimal } from '../../services/financeiro';
import type { UsuarioLogado } from '../../services/usuario';
import { DatasAgenda, HorariosAgenda, ProfissionaisAgenda } from './CamposHorarioAgenda';
import './NovoAgendamento.css';



interface Cliente {
  id: string;
  nome: string;
  telefone: string;
}
interface Barbeiro {
  id: string;
  nome: string;
}
interface Servico {
  id: string;
  nome: string;
  preco: number;
  tempo_estimado: number;
}
interface Props {
  aberto: boolean;
  imediato?: boolean;
  dataInicial: string;
  horarioGrade?: { barbeiroId: string; hora: string; unidade: string };
  onFechar: () => void;
  onSalvo: (data: string, recuperado: boolean) => void;
  onConferir?: (data: string) => void;
  barbeiros: Barbeiro[];
  pagina?: { unidade: string; usuario: UsuarioLogado };
}

export function NovoAgendamentoModal({ aberto, onFechar, onSalvo, barbeiros, dataInicial, horarioGrade, onConferir, imediato = false, pagina }: Props) {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [clienteId, setClienteId] = useState('');
  const [barbeiroId, setBarbeiroId] = useState(horarioGrade?.barbeiroId ?? '');
  const [data, setData] = useState(dataInicial);
  const [horaInicio, setHoraInicio] = useState(horarioGrade?.hora ?? '');
  const [duracao, setDuracao] = useState('');
  const [editandoDuracao, setEditandoDuracao] = useState(false);
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [servicosIds, setServicosIds] = useState<string[]>([]);
  const [buscaCliente, setBuscaCliente] = useState('');
  const [buscaServico, setBuscaServico] = useState('');
  const [cadastro, setCadastro] = useState(false);
  const dialogoCadastro = useRef<HTMLDialogElement>(null);
  const [horaManual, setHoraManual] = useState(false);
  const [observacoes, setObservacoes] = useState('');
  const [consultaHorarios, setConsultaHorarios] = useState<{ chave: string; horarios: string[]; erro?: string }>();
  const [revisaoHorarios, setRevisaoHorarios] = useState(0);
  const [erro, setErro] = useState('');
  const [erroCarga, setErroCarga] = useState('');
  const [tentativaCarga, setTentativaCarga] = useState(0);
  const [cargaConcluida, setCargaConcluida] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const enviando = useRef(false);
  const [chavePendente, setChavePendente] = useState<string | null>(null);
  const [rejeicaoConfirmada, setRejeicaoConfirmada] = useState(false);
  const [marca] = useState(contextoAtual);
  const selecionados = servicos.filter(s => servicosIds.includes(s.id));
  const estimativa = selecionados.reduce((total, s) => total + s.tempo_estimado, 0);
  const totalMinutos = duracao ? Number(duracao) : estimativa;
  const consultar = !!(pagina && data && barbeiroId && servicosIds.length && marca.filialId &&
    Number.isInteger(totalMinutos) && totalMinutos >= 1 && totalMinutos <= 480);
  const incluirFins = !!horarioGrade?.hora && minutoAgenda(horarioGrade.hora) % 15 !== 0;
  const chaveConsulta = JSON.stringify([data, barbeiroId, totalMinutos, revisaoHorarios, incluirFins]);
  const disponibilidade = consultar && consultaHorarios?.chave === chaveConsulta ? consultaHorarios : undefined;
  const foraDaGrade = horaManual && !!horaInicio && minutoAgenda(horaInicio) % 15 !== 0;
  const conflito = !!(horaInicio && disponibilidade && !disponibilidade.erro && !foraDaGrade && !disponibilidade.horarios.includes(horaInicio));
  const fechar = () => { if (!enviando.current && !chavePendente) onFechar(); };

  useEffect(() => {
    if (!cadastro) return;
    const dialogo = dialogoCadastro.current;
    dialogo?.showModal();
    dialogo?.querySelector<HTMLInputElement>('input[name="nome"]:enabled')?.focus();
    return () => dialogo?.close();
  }, [cadastro]);

  useEffect(() => {
    if (!consultar || !marca.filialId) return;
    const controller = new AbortController();
    consultarHorariosAgenda(marca.filialId, barbeiroId, data, totalMinutos, controller.signal, incluirFins)
      .then(horarios => { if (!controller.signal.aborted) setConsultaHorarios({ chave: chaveConsulta, horarios }); })
      .catch(falha => {
        if (!controller.signal.aborted) setConsultaHorarios({ chave: chaveConsulta, horarios: [],
          erro: mensagemErro(falha, 'Não foi possível carregar os horários.') });
      });
    return () => controller.abort();
  }, [consultar, marca.filialId, barbeiroId, data, totalMinutos, chaveConsulta, incluirFins]);

  useEffect(() => {
    if (!pagina || (!salvando && !chavePendente)) return;
    const proteger = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', proteger);
    return () => window.removeEventListener('beforeunload', proteger);
  }, [pagina, salvando, chavePendente]);

  useEffect(() => {
    if (!aberto) return;
    let ativo = true;
    Promise.all([api.get<Cliente[]>('/clientes/pesquisa'), api.get<Servico[]>('/servicos/')])
      .then(([listaClientes, listaServicos]) => {
        if (!ativo) return;
        setClientes(listaClientes.data);
        setServicos(listaServicos.data);
        setErroCarga('');
        setCargaConcluida(true);
      }).catch((falha: unknown) => {
        if (!ativo) return;
        setClientes([]);
        setServicos([]);
        setErroCarga(mensagemErro(falha, 'Não foi possível carregar clientes e serviços'));
      });
    return () => { ativo = false; };
  }, [aberto, tentativaCarga]);

  const alternarServico = (id: string) => {
  setServicosIds((atual) =>
    atual.includes(id) ? atual.filter((s) => s !== id) : [...atual, id]
  );
};
const salvar = async () => {
  if (enviando.current || !cargaConcluida || !contextoValido(marca)) return;
  if (!barbeiros.some((b) => b.id === barbeiroId)) {
    setErro('Selecione um profissional permitido para seu perfil');
    return;
  }
  if ((!imediato && (!data || !horaInicio)) || !clienteId || !barbeiroId || servicosIds.length === 0) {
    setErro(imediato ? 'Preencha cliente, barbeiro e pelo menos um serviço' : 'Preencha cliente, barbeiro, horário e pelo menos um serviço');
    return;
  }

  const minutos = duracao ? Number(duracao) : undefined;
  if (minutos !== undefined && (!Number.isInteger(minutos) || minutos < 1 || minutos > 480)) {
    setErro('Informe uma duração inteira entre 1 e 480 minutos');
    return;
  }
  const chave = chavePendente ?? crypto.randomUUID();
  enviando.current = true;
  setErro('');
  setRejeicaoConfirmada(false);
  setSalvando(true);
  let enviouReserva = false;
  try {
    if ((pagina || horarioGrade) && !chavePendente && marca.filialId) {
      const total = minutos ?? servicos.reduce((soma, servico) =>
        soma + (servicosIds.includes(servico.id) ? servico.tempo_estimado : 0), 0);
      if (total < 1 || total > 480) {
        setErro('A duração total deve ficar entre 1 e 480 minutos.');
        return;
      }
      // Horários manuais fora das opções consultadas são validados na criação.
      if (!foraDaGrade) {
        const horarios = await consultarHorariosAgenda(marca.filialId, barbeiroId, data, total, undefined, incluirFins);
        if (!contextoValido(marca)) return;
        if (!horarios.includes(horaInicio)) {
          setErro('Este horário não comporta a duração selecionada ou deixou de estar disponível. Escolha outro horário.');
          onConferir?.(data);
          setRevisaoHorarios(n => n + 1);
          return;
        }
      }
    }
    enviouReserva = true;
    const { data: reserva } = await api.post<{ id: string; data: string }>(imediato ? '/agendamentos/encaixes' : '/agendamentos', {
      chave_idempotencia: chave,
      filial_id: marca.filialId ?? undefined,
      cliente_id: clienteId,
      barbeiro_id: barbeiroId,
      ...(imediato ? {} : { data, hora_inicio: `${horaInicio}:00` }),
      duracao_min: minutos,
      ...(pagina ? { observacoes: observacoes.trim() || null } : {}),
      servicos: servicosIds.map((id) => ({ servico_id: id })),
    });
    if (!contextoValido(marca)) return;
    if (!reserva?.id || !reserva.data) throw new axios.AxiosError('Confirmação incompleta');
    onSalvo(reserva.data, !!chavePendente);
  } catch (e: unknown) {
    if (!contextoValido(marca)) return;
    if (!enviouReserva) {
      setErro(mensagemErro(e, 'Não foi possível verificar a disponibilidade. Tente novamente.'));
      return;
    }
    const incerto = escritaAgendaIncerta(e);
    if (incerto) setChavePendente(chave);
    const status = axios.isAxiosError(e) ? e.response?.status : undefined;
    const rejeitado = [400, 409, 422].includes(status ?? 0);
    setRejeicaoConfirmada(!!chavePendente && rejeitado);
    setErro(incerto ? '' : mensagemErro(e, chavePendente
      ? 'Não foi possível confirmar a solicitação anterior.'
      : 'O agendamento foi rejeitado. Revise os dados e tente novamente.'));
    if (incerto || deveConferirRegistros(e)) {
      onConferir?.(imediato ? diaRecife() : data);
      setRevisaoHorarios(n => n + 1);
    }
  } finally {
    enviando.current = false;
    setSalvando(false);
  }
};
  if (!aberto) return null;

  if (pagina) {
    const cliente = clientes.find(c => c.id === clienteId);
    const profissional = barbeiros.find(b => b.id === barbeiroId);
    const normalizar = (texto: string) => texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
    const termoCliente = normalizar(buscaCliente.trim());
    const telefoneBusca = /^\+?[\d\s().-]+$/.test(termoCliente) ? termoCliente.replace(/\D/g, '') : '';
    const clientesVisiveis = clientes.filter(c => normalizar(c.nome).includes(termoCliente) ||
      (telefoneBusca && c.telefone?.replace(/\D/g, '').includes(telefoneBusca)));
    const servicosVisiveis = servicos.filter(s => normalizar(s.nome).includes(normalizar(buscaServico.trim())));
    const totalValor = moeda(decimal(selecionados.reduce((total, s) => total + centavos(String(s.preco)), 0)));
    const fim = horaInicio && totalMinutos > 0 ? minutoAgenda(horaInicio) + totalMinutos : 0;
    const termino = fim && fim < 1440 ? `${String(Math.floor(fim / 60)).padStart(2, '0')}:${String(fim % 60).padStart(2, '0')}` : '';
    const bloqueado = !cargaConcluida || salvando || (!!chavePendente && !rejeicaoConfirmada);
    const pronto = !!(cliente && profissional && data && /^\d{2}:\d{2}$/.test(horaInicio) && consultar &&
      (disponibilidade?.horarios.includes(horaInicio) || foraDaGrade));
    const cancelar = () => {
      if (!chavePendente || window.confirm('O resultado continua incerto. Confira a agenda antes de criar outro atendimento. Fechar este formulário?')) onFechar();
    };

    return <div className="novo-agendamento agenda-content">
      <header className="novo-agendamento-cabecalho">
        <div><h1>Novo agendamento</h1><p>{pagina.unidade}</p></div>
        <button type="button" disabled={salvando || cadastro} onClick={cancelar}><Icone nome="arrow_back" /> Voltar à agenda</button>
      </header>
      <div className="novo-agendamento-layout">
        <fieldset disabled={bloqueado} className="novo-agendamento-formulario">
          <section className="novo-agendamento-card">
            <header><h2><span>1</span> Identificação do cliente</h2>
              {podeGerenciarClientes(pagina.usuario) && <button type="button" aria-haspopup="dialog" onClick={() => setCadastro(true)}>
                <Icone nome="add" /> Cadastrar cliente
              </button>}
            </header>
            {cadastro && <dialog ref={dialogoCadastro} className="novo-cadastro-dialogo" aria-label="Cadastro rápido para agendamento"
              onCancel={e => {
                e.preventDefault();
                e.currentTarget.querySelector<HTMLButtonElement>('.clientes-acoes button[type="button"]:enabled')?.click();
              }}>
              <FormCliente rapido usuarioId={pagina.usuario.id} aoCancelar={() => setCadastro(false)}
              aoSelecionar={id => {
                if (!marca.filialId) return;
                void consultarCliente(id, marca.filialId).then(existente => {
                  if (!contextoValido(marca)) return;
                  setClientes(atuais => [...atuais.filter(c => c.id !== existente.id), existente]);
                  setClienteId(existente.id); setCadastro(false); setErro('');
                }).catch(falha => {
                  if (contextoValido(marca)) setErro(mensagemErro(falha, 'Não foi possível selecionar o cliente.'));
                });
              }} aoSalvar={novo => {
              setClientes(atuais => [...atuais.filter(c => c.id !== novo.id), novo]);
              setClienteId(novo.id); setCadastro(false);
            }} /></dialog>}
            {cliente ? <div className="novo-cliente-selecionado">
              <span className="novo-avatar" aria-hidden="true">{iniciaisAgenda(cliente.nome)}</span>
              <div><strong>{cliente.nome}</strong><p>{formatarTelefone(cliente.telefone ?? '')}</p></div>
              <button type="button" onClick={() => { setClienteId(''); setBuscaCliente(''); }}>Alterar</button>
            </div> : <>
              <input type="search" aria-label="Buscar cliente" placeholder="Buscar por nome ou telefone" value={buscaCliente}
                onChange={e => setBuscaCliente(e.target.value)} />
              {!!clientesVisiveis.length && <div className="novo-clientes-lista">
                {clientesVisiveis.map(c => <button type="button" key={c.id} onClick={() => setClienteId(c.id)}>
                  <strong>{c.nome}</strong><span>{formatarTelefone(c.telefone ?? '')}</span>
                </button>)}
              </div>}
              {cargaConcluida && !clientesVisiveis.length && <p>Nenhum cliente encontrado.</p>}
            </>}
          </section>
          <section className="novo-agendamento-card">
            <header><h2><span>2</span> Seleção de serviços</h2><small>{selecionados.length} selecionado(s)</small></header>
            <input type="search" aria-label="Buscar serviço" placeholder="Buscar serviço" value={buscaServico}
              onChange={e => setBuscaServico(e.target.value)} />
            <div className="novo-servicos">{servicosVisiveis.map(s => <label key={s.id}>
              <input type="checkbox" checked={servicosIds.includes(s.id)} onChange={() => alternarServico(s.id)} />
              <span><strong>{s.nome}</strong><small><Icone nome="schedule" /> {s.tempo_estimado} min</small></span><b>{moeda(String(s.preco))}</b>
            </label>)}</div>
            {cargaConcluida && !servicosVisiveis.length && <p>Nenhum serviço encontrado.</p>}
          </section>
          <section className="novo-agendamento-card">
            <header><h2><span>3</span> Profissional, data e horário</h2></header>
            <ProfissionaisAgenda profissionais={barbeiros} selecionado={barbeiroId} escolher={setBarbeiroId} />
            {!barbeiros.length && <p>Nenhum profissional disponível para seu perfil nesta unidade.</p>}
            <DatasAgenda data={data} escolher={setData} />
            <div className="novo-duracao">
              <span><Icone nome="schedule" /> {duracao ? 'Duração personalizada' : 'Duração estimada'} <strong>{totalMinutos > 0 ? `${totalMinutos} min` : '—'}</strong></span>
              <button type="button" aria-expanded={editandoDuracao} onClick={() => setEditandoDuracao(aberta => !aberta)}>
                <Icone nome="edit" /> Personalizar duração
              </button>
            </div>
            {editandoDuracao && <label className="novo-duracao">Duração em minutos
              <input type="number" min={1} max={480} step={1} placeholder={estimativa > 0 ? String(estimativa) : undefined}
                value={duracao} onChange={e => setDuracao(e.target.value)} />
            </label>}
            {!consultar && <p>{selecionados.length && (totalMinutos < 1 || totalMinutos > 480 || !Number.isInteger(totalMinutos))
              ? 'Informe uma duração inteira entre 1 e 480 minutos.' : 'Selecione os serviços e o profissional para ver os horários.'}</p>}
            {consultar && !disponibilidade && <p role="status">Consultando horários…</p>}
            {disponibilidade?.erro && <p role="alert">{disponibilidade.erro}{' '}
              <button type="button" onClick={() => setRevisaoHorarios(n => n + 1)}>Tentar novamente</button></p>}
            {conflito &&
              <p className="novo-erro" role="alert">O horário {horaInicio} está indisponível para esta seleção. Escolha outro horário.</p>}
            {disponibilidade && !disponibilidade.erro && (!disponibilidade.horarios.length ? <p>Nenhum horário disponível para esta duração.</p> :
              <HorariosAgenda horarios={disponibilidade.horarios} selecionado={horaInicio} escolher={h => { setHoraManual(false); setHoraInicio(h); setErro(''); }} />)}
            <details><summary>Informar horário manualmente</summary>
              <input aria-label="Horário manual" type="time" value={horaInicio} onChange={e => {
                setHoraManual(true); setHoraInicio(e.target.value); setErro('');
              }} />
            </details>
            {termino && !conflito && <p><Icone nome="schedule" /> Término previsto às {termino}</p>}
            <SugestoesAgenda key={JSON.stringify([data, duracao, servicosIds, erro])} marca={marca} data={data}
              duracao={duracao ? Number(duracao) : undefined} servicos={servicosIds}
              onEscolher={s => { setHoraManual(false); setHoraInicio(s.hora_inicio); setBarbeiroId(s.barbeiro_id); setErro(''); }} />
          </section>
          <section className="novo-agendamento-card">
            <header><h2><span>4</span> Observações</h2><small>Opcional</small></header>
            <textarea aria-label="Observações do atendimento" rows={3} maxLength={1000} value={observacoes}
              onChange={e => setObservacoes(e.target.value)} />
          </section>
        </fieldset>
        <aside className="novo-agendamento-card novo-resumo" aria-label="Resumo do agendamento">
          <h2><Icone nome="receipt_long" /> Resumo do agendamento</h2>
          <dl><dt><Icone nome="badge" /> Cliente</dt><dd>{cliente?.nome ?? 'Selecione um cliente'}</dd>
            <dt><Icone nome="location_on" /> Unidade</dt><dd>{pagina.unidade}</dd><dt><Icone nome="person" /> Profissional</dt><dd>{profissional?.nome ?? 'Selecione um profissional'}</dd>
            <dt><Icone nome="calendar_today" /> Data</dt><dd>{data ? dataAtendimento(data) : '—'}</dd>
            <dt><Icone nome="schedule" /> Horário</dt><dd>{horaInicio && !conflito ? `${horaInicio}${termino ? `–${termino}` : ''}` : '—'}</dd>
            <dt>Duração</dt><dd>{totalMinutos > 0 ? `${totalMinutos} min` : '—'}</dd></dl>
          {!!selecionados.length && <ul>{selecionados.map(s => <li key={s.id}><span>{s.nome}</span><b>{moeda(String(s.preco))}</b></li>)}</ul>}
          <div className="novo-total"><span>Total</span><strong>{totalValor}</strong></div>
          {!cargaConcluida && !erroCarga && <p role="status">Carregando clientes e serviços…</p>}
          {erroCarga && <><p className="novo-erro" role="alert">{erroCarga}</p>
            <button type="button" onClick={() => { setErroCarga(''); setTentativaCarga(n => n + 1); }}>Tentar novamente</button></>}
          {erro && <p className="novo-erro" role="alert">{erro}</p>}
          {chavePendente && <p role="status">{rejeicaoConfirmada
            ? 'O último envio foi rejeitado. Revise os dados antes de tentar novamente.'
            : 'O resultado ainda não foi confirmado. Tente confirmar a mesma solicitação.'}</p>}
          {salvando && <p role="status">Verificando agendamento…</p>}
          <button className="novo-confirmar" type="button" disabled={salvando || !cargaConcluida || cadastro || (!chavePendente && !pronto)}
            onClick={() => void salvar()}><Icone nome="check_circle" />
            {rejeicaoConfirmada ? 'Tentar com os dados revisados' : chavePendente ? 'Confirmar mesma solicitação' : 'Confirmar agendamento'}
          </button>
          <button type="button" disabled={salvando || cadastro} onClick={cancelar}>{chavePendente ? 'Fechar e conferir agenda' : 'Cancelar'}</button>
        </aside>
      </div>
    </div>;
  }

    return (
    <div className="modal-overlay" onClick={fechar}>
      <div className="modal-box" role="dialog" aria-modal="true" aria-labelledby="novo-agendamento-titulo" onClick={(e) => e.stopPropagation()}>
        <h2 id="novo-agendamento-titulo" className="modal-titulo">{imediato ? 'Iniciar atendimento agora' : 'Novo agendamento'}</h2>
        {horarioGrade && <p>Unidade: {horarioGrade.unidade}</p>}

        <fieldset disabled={!cargaConcluida || salvando || (!!chavePendente && !rejeicaoConfirmada)} className="agenda-formulario-campos">
        <legend>Dados do atendimento</legend>
        <SeletorOpcoes rotulo="Cliente" selecionado={clienteId}
          opcoes={[{ id: '', nome: 'Selecione…' }, ...clientes.map(c => ({ id: c.id, nome: c.telefone ? `${c.nome} · ${c.telefone}` : c.nome }))]} alterar={setClienteId} />

        <SeletorOpcoes rotulo="Barbeiro" selecionado={barbeiroId} opcoes={[{ id: '', nome: 'Selecione…' }, ...barbeiros]} alterar={setBarbeiroId} />

        {!imediato && <div className="modal-linha">
          <SeletorDataReagendamento rotulo="Data" valor={data} hoje={diaRecife()} alterar={setData} />
          <label className="modal-campo">
            Horário
            <input
              type="time"
              step={300}
              value={horaInicio}
              onChange={(e) => setHoraInicio(e.target.value)}
            />
          </label>
        </div>}

        <fieldset className="modal-servicos">
          <legend>Serviços</legend>
          {servicos.map((s) => (
            <label key={s.id} className="modal-servico-item">
              <input
                type="checkbox"
                checked={servicosIds.includes(s.id)}
                onChange={() => alternarServico(s.id)}
              />
              <span>{s.nome}</span>
              <small>{s.tempo_estimado} min</small>
            </label>
          ))}
        </fieldset>

        <label className="modal-campo">Duração total em minutos (opcional)
          <input type="number" min={1} max={480} step={1} value={duracao} onChange={e => setDuracao(e.target.value)} />
        </label>
        {!imediato && <SugestoesAgenda key={JSON.stringify([data, duracao, servicosIds, erro])}
          marca={marca} data={data} duracao={duracao ? Number(duracao) : undefined} servicos={servicosIds}
          onEscolher={s => { setHoraInicio(s.hora_inicio); setBarbeiroId(s.barbeiro_id); setErro(''); }} />}
        </fieldset>
        {!cargaConcluida && !erroCarga && <p role="status">Carregando clientes e serviços…</p>}
        {erroCarga && <><p role="alert" className="modal-erro">{erroCarga}</p>
          <button type="button" onClick={() => { setErroCarga(''); setTentativaCarga(n => n + 1); }}>Tentar carregar novamente</button></>}
        {erro && <p role="alert" className="modal-erro">{erro}</p>}
        {chavePendente && <p role="status">{rejeicaoConfirmada
          ? 'O envio mais recente foi rejeitado. Você pode corrigir os dados. Se o primeiro envio tiver sido concluído, a Agenda exibirá esse atendimento.'
          : 'O resultado ainda não foi confirmado. Tente confirmar a mesma solicitação sem criar outro atendimento.'}</p>}
        {salvando && <p role="status">{chavePendente ? 'Verificando solicitação…' : 'Salvando atendimento…'}</p>}

        <div className="modal-acoes">
          <button type="button" className="modal-btn-cancelar" disabled={salvando} onClick={() => {
            if (!chavePendente || window.confirm('O resultado continua incerto. Confira a agenda antes de criar outro atendimento. Fechar este formulário?')) onFechar();
          }}>
            {chavePendente ? 'Fechar e conferir agenda' : 'Cancelar'}
          </button>
          <button type="button" className="modal-btn-salvar" disabled={salvando || !cargaConcluida} onClick={salvar}>
            {rejeicaoConfirmada ? 'Tentar com os dados revisados' : chavePendente ? 'Confirmar mesma solicitação' : imediato ? 'Iniciar atendimento' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  );
}
