import { dataAtendimento, moeda } from '../../services/comandas';
import { consultarHorariosAgenda, formatarTelefone, iniciaisAgenda, minutoAgenda } from '../../services/agenda';
import { Icone } from '../../components/Icone';
import { DatasAgenda, HorariosAgenda, ProfissionaisAgenda } from './CamposHorarioAgenda';
import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import { consultarReagendamento, salvarReagendamento, podeReagendar, localizarReagendamentoConfirmado } from '../../services/reagendamento';
import type { DadosReagendamento, ReservaReagendamento, HistoricoReagendamento } from '../../services/reagendamento';
import type { ProfissionalAgenda, UsuarioAgenda } from '../../services/permissoesAgenda';
import { mensagemErro, escritaAgendaIncerta } from '../../services/erros';
import { SugestoesAgenda } from './SugestoesAgenda';

interface Props {
  agendamentoId: string; usuario: UsuarioAgenda; barbeiros: ProfissionalAgenda[];
  unidade: string; onFechar: () => void; onSalvo: (data: string) => void;
}

export function ReagendamentoModal({ agendamentoId, usuario, barbeiros, unidade, onFechar, onSalvo }: Props) {
  const [marca] = useState(contextoAtual);
  const [reserva, setReserva] = useState<ReservaReagendamento | null>(null);
  const [historico, setHistorico] = useState<HistoricoReagendamento[]>([]);
  const [data, setData] = useState(''); const [hora, setHora] = useState('');
  const [duracao, setDuracao] = useState('');
  const [barbeiroId, setBarbeiroId] = useState(''); const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState(''); const [salvando, setSalvando] = useState(false);
  const [pendente, setPendente] = useState<DadosReagendamento | null>(null);
  const [revisao, setRevisao] = useState<ReservaReagendamento | null>(null);
  const [revalidar, setRevalidar] = useState(false);
  const [tentativaCarga, setTentativaCarga] = useState(0);
  const enviando = useRef(false);
  const [personalizar, setPersonalizar] = useState(false);
  const [consultaHorarios, setConsultaHorarios] = useState<{ chave: string; horarios: string[]; erro?: string }>();
  const [atualizacaoHorarios, setAtualizacaoHorarios] = useState(0);
  const permitido = !!reserva && podeReagendar(usuario, reserva.barbeiro_id, reserva.status);
  const duracaoAtual = reserva ? Math.floor(minutoAgenda(reserva.hora_fim) - minutoAgenda(reserva.hora_inicio)) : 0;
  const totalMin = duracao ? Number(duracao) : duracaoAtual;
  const chaveHorarios = JSON.stringify([data, barbeiroId, totalMin, atualizacaoHorarios, reserva?.atualizado_em]);
  const consultaValida = permitido && !!data && barbeiros.some(b => b.id === barbeiroId) && Number.isInteger(totalMin) && totalMin >= 1 && totalMin <= 480;
  const disponibilidade = consultaValida && consultaHorarios?.chave === chaveHorarios ? consultaHorarios : undefined;

  useEffect(() => {
    if (!consultaValida || !marca.filialId) return;
    const controller = new AbortController();
    consultarHorariosAgenda(marca.filialId, barbeiroId, data, totalMin, controller.signal)
      .then(horarios => { if (!controller.signal.aborted && contextoValido(marca)) setConsultaHorarios({ chave: chaveHorarios, horarios }); })
      .catch(falha => {
        if (!controller.signal.aborted && contextoValido(marca)) setConsultaHorarios({
          chave: chaveHorarios, horarios: [], erro: mensagemErro(falha, 'Não foi possível consultar os horários.'),
        });
      });
    return () => controller.abort();
  }, [consultaValida, marca, barbeiroId, data, totalMin, chaveHorarios]);

  useEffect(() => {
    if (!salvando && !pendente) return;
    const proteger = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', proteger);
    return () => window.removeEventListener('beforeunload', proteger);
  }, [salvando, pendente]);
  useEffect(() => {
    const controller = new AbortController();
    consultarReagendamento(agendamentoId, marca, controller.signal).then(({ reserva: r, historico: h }) => {
      if (!controller.signal.aborted && contextoValido(marca)) {
        setReserva(r); setHistorico(h); setData(r.data); setHora(r.hora_inicio); setBarbeiroId(r.barbeiro_id);
      }
    }).catch(e => { if (!controller.signal.aborted && contextoValido(marca)) setErro(mensagemErro(e, 'Não foi possível consultar o atendimento')); });
    return () => controller.abort();
  }, [agendamentoId, marca, tentativaCarga]);

  async function conferir(antes: ReservaReagendamento, dados: DadosReagendamento | null) {
    try {
      const atual = await consultarReagendamento(agendamentoId, marca);
      if (!contextoValido(marca)) return;
      if (dados && localizarReagendamentoConfirmado(atual.historico, historico, antes, dados, usuario)) {
        onSalvo(atual.reserva.data);
        return;
      }
      setRevalidar(false);
      setPendente(null);
      setHistorico(atual.historico);
      if (atual.reserva.atualizado_em !== antes.atualizado_em || atual.reserva.status !== antes.status) {
        setRevisao(atual.reserva);
      }
    } catch (falha) {
      if (contextoValido(marca)) setErro(mensagemErro(falha, 'Não foi possível conferir o atendimento'));
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando.current || revisao || revalidar || !reserva) return;
    const dados = pendente ?? { data, hora_inicio: hora, barbeiro_id: barbeiroId, motivo,
      duracao_min: duracao ? Number(duracao) : undefined };
    enviando.current = true; setSalvando(true); setErro('');
    try {
      const resultado = await salvarReagendamento(reserva, dados, usuario, marca);
      if (contextoValido(marca)) onSalvo(resultado.data);
    } catch (falha) {
      if (!contextoValido(marca)) return;
      const incerto = escritaAgendaIncerta(falha);
      const status = axios.isAxiosError(falha) ? falha.response?.status : undefined;
      if (incerto) setPendente(dados);
      else setErro(!axios.isAxiosError(falha) && falha instanceof Error ? falha.message :
        mensagemErro(falha, 'O reagendamento foi rejeitado. Revise data, horário e barbeiro.'));
      if (incerto || status === 409) setAtualizacaoHorarios(n => n + 1);
      if (status === 409 || (pendente && status === 422)) {
        setRevalidar(true);
        await conferir(reserva, pendente);
      }
    } finally { enviando.current = false; setSalvando(false); }
  }
  const profissional = (id: string) => barbeiros.find(b => b.id === id)?.nome ??
    (id === reserva?.barbeiro_id ? reserva.barbeiro.nome : id);
  const cancelar = () => {
    if (!pendente || window.confirm('O resultado continua incerto. Fechar e conferir a agenda?')) onFechar();
  };
  const novoFimMin = hora && totalMin > 0 ? minutoAgenda(hora) + totalMin : 0;
  const novoFim = novoFimMin && novoFimMin < 1440 && Number.isFinite(novoFimMin)
    ? `${String(Math.floor(novoFimMin / 60)).padStart(2, '0')}:${String(Math.floor(novoFimMin % 60)).padStart(2, '0')}` : '';
  const servicos = reserva?.servicos ?? [];
  const exibeValores = permitido && servicos.length > 0;
  const total = exibeValores ? servicos.reduce((soma, item) => soma + Math.round(Number(item.preco) * 100), 0) / 100 : null;

  return <div className="novo-agendamento agenda-content">
    <header className="novo-agendamento-cabecalho">
      <div><p className="agenda-identidade">{reserva?.codigo_publico}</p><h1>Reagendar atendimento</h1><p>{unidade}</p></div>
      <button type="button" disabled={salvando} onClick={cancelar}><Icone nome="arrow_back" /> Voltar à agenda</button>
    </header>
    {!reserva && (erro ? <div role="alert">{erro} <button type="button" onClick={() => {
      setErro(''); setTentativaCarga(n => n + 1);
    }}>Tentar carregar novamente</button></div> : <p role="status">Carregando atendimento…</p>)}
    {reserva && <form className="novo-agendamento-layout" onSubmit={salvar}>
      <div className="novo-agendamento-formulario">
        <section className="novo-agendamento-card">
          <h2><span>1</span> Cliente e serviços</h2>
          <div className="novo-cliente-selecionado">
            <span className="novo-avatar" aria-hidden="true">{iniciaisAgenda(reserva.cliente.nome)}</span>
            <div><strong>{reserva.cliente.nome}</strong>{reserva.cliente.telefone && <p>{formatarTelefone(reserva.cliente.telefone)}</p>}</div>
          </div>
          {!!servicos.length && <ul className="reagendamento-servicos">{servicos.map((item, i) =>
            <li key={i}><Icone nome="content_cut" />{item.servico.nome}</li>)}</ul>}
        </section>
        <fieldset className="novo-agendamento-card" disabled={salvando || !!pendente || !!revisao || revalidar || !permitido}>
          <h2><span>2</span> Profissional, data e horário</h2>
          <ProfissionaisAgenda profissionais={barbeiros} selecionado={barbeiroId} escolher={setBarbeiroId} />
          <DatasAgenda data={data} escolher={setData} />
          <div className="novo-duracao">
            <span><Icone nome="schedule" /> {duracao ? 'Duração personalizada' : 'Duração atual'} <strong>{totalMin} min</strong></span>
            <button type="button" aria-expanded={personalizar} onClick={() => setPersonalizar(aberta => !aberta)}>
              <Icone nome="edit" /> Personalizar duração
            </button>
          </div>
          {personalizar && <label className="novo-duracao">Duração em minutos
            <input type="number" min={1} max={480} step={1} placeholder={String(duracaoAtual)} value={duracao}
              onChange={e => setDuracao(e.target.value)} />
          </label>}
          {consultaValida && !disponibilidade && <p role="status">Consultando horários…</p>}
          {disponibilidade?.erro && <p role="alert">{disponibilidade.erro}{' '}
            <button type="button" onClick={() => setAtualizacaoHorarios(n => n + 1)}>Tentar novamente</button></p>}
          {disponibilidade && !disponibilidade.erro && (disponibilidade.horarios.length
            ? <HorariosAgenda horarios={disponibilidade.horarios} selecionado={hora} escolher={setHora} />
            : <p>Nenhum horário disponível na grade para esta seleção.</p>)}
          <details><summary>Informar horário manualmente</summary>
            <input aria-label="Horário manual" type="time" step="1" value={hora} onChange={e => setHora(e.target.value)} />
          </details>
          <SugestoesAgenda key={JSON.stringify([data, duracao, reserva.atualizado_em, erro])}
            marca={marca} data={data} duracao={duracao ? Number(duracao) : undefined} agendamentoId={agendamentoId}
            onEscolher={s => { setHora(s.hora_inicio); setBarbeiroId(s.barbeiro_id); setErro(''); }} />
        </fieldset>
        <fieldset className="novo-agendamento-card" disabled={salvando || !!pendente || !!revisao || revalidar || !permitido}>
          <header><h2><span>3</span> Motivo do reagendamento</h2><small>Opcional</small></header>
          <textarea aria-label="Motivo do reagendamento" rows={2} maxLength={1000} value={motivo} onChange={e => setMotivo(e.target.value)} />
        </fieldset>
        <details className="novo-agendamento-card"><summary>Histórico de reagendamentos ({historico.length})</summary>
          {!historico.length && <p>Nenhum reagendamento registrado.</p>}
          <ul>{historico.map(h => <li key={h.id}>{dataAtendimento(h.data_anterior)} {h.hora_inicio_anterior.slice(0, 5)}–{h.hora_fim_anterior?.slice(0, 5) || '—'} ({profissional(h.barbeiro_id_anterior)}) → {dataAtendimento(h.data_nova)} {h.hora_inicio_nova.slice(0, 5)}–{h.hora_fim_nova?.slice(0, 5) || '—'} ({profissional(h.barbeiro_id_novo)}). {h.motivo}</li>)}</ul>
        </details>
      </div>
      <aside className="novo-agendamento-card novo-resumo" aria-label="Resumo do reagendamento">
        <h2><Icone nome="receipt_long" /> Resumo do reagendamento</h2>
        <dl><dt>Cliente</dt><dd>{reserva.cliente.nome}</dd><dt>Unidade</dt><dd>{unidade}</dd><dt>Duração</dt><dd>{totalMin} min</dd></dl>
        <section className="reagendamento-comparacao"><h3>Agendamento atual</h3>
          <dl><dt>Profissional</dt><dd>{reserva.barbeiro.nome}</dd><dt>Data</dt><dd>{dataAtendimento(reserva.data)}</dd>
            <dt>Horário</dt><dd>{reserva.hora_inicio.slice(0, 5)}–{reserva.hora_fim.slice(0, 5)}</dd></dl>
        </section>
        <section className="reagendamento-comparacao reagendamento-novo"><h3>Novo agendamento</h3>
          <dl><dt>Profissional</dt><dd>{profissional(barbeiroId)}</dd><dt>Data</dt><dd>{data ? dataAtendimento(data) : '—'}</dd>
            <dt>Horário</dt><dd>{hora ? `${hora.slice(0, 5)}${novoFim ? `–${novoFim}` : ''}` : '—'}</dd></dl>
        </section>
        {!!servicos.length && <ul>{servicos.map((item, i) => <li key={i}><span>{item.servico.nome}</span>
          {exibeValores && <b>{moeda(String(item.preco))}</b>}</li>)}</ul>}
        {total != null && <div className="novo-total"><span>Total dos serviços</span><strong>{moeda(String(total))}</strong></div>}
        {!permitido && <p role="alert">Este atendimento não pode ser reagendado pelo seu perfil ou estado atual.</p>}
        {erro && <p className="novo-erro" role="alert">{erro}</p>}
        {salvando && <p role="status">{pendente || revalidar ? 'Conferindo reagendamento…' : 'Reagendando…'}</p>}
        {pendente && <p role="status">O resultado ainda não foi confirmado. Você pode confirmar a mesma alteração.</p>}
        {revalidar && !salvando && <button type="button" onClick={async () => {
          if (enviando.current) return;
          enviando.current = true; setSalvando(true); setErro('');
          try { await conferir(reserva, pendente); } finally { enviando.current = false; setSalvando(false); }
        }}>Consultar atendimento atualizado</button>}
        {revisao && <div role="status">
          <p>O atendimento foi alterado. Confira o horário atual antes de reenviar. Seus dados continuam preenchidos.</p>
          <p>{dataAtendimento(revisao.data)} às {revisao.hora_inicio.slice(0, 5)}–{revisao.hora_fim.slice(0, 5)}, {revisao.barbeiro.nome} ({revisao.status})</p>
          <button type="button" onClick={() => { setReserva(revisao); setRevisao(null); setErro(''); }}>Revisar meus dados</button>
        </div>}
        <button className="novo-confirmar" type="submit" disabled={salvando || !!revisao || revalidar || !permitido}>
          <Icone nome="check_circle" />{pendente ? 'Confirmar mesma alteração' : 'Confirmar reagendamento'}
        </button>
        <button type="button" disabled={salvando} onClick={cancelar}>{pendente ? 'Fechar e conferir agenda' : 'Cancelar'}</button>
      </aside>
    </form>}
  </div>;
}
