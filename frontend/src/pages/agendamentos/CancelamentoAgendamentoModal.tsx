import { useEffect, useId, useRef, useState } from 'react';
import axios from 'axios';
import { Icone } from '../../components/Icone';
import { dataAtendimento, statusAtendimento } from '../../services/comandas';
import api from '../../services/api';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import { consultarReservaReagendamento, type ReservaReagendamento } from '../../services/reagendamento';
import { podeOperarAgenda, type UsuarioAgenda } from '../../services/permissoesAgenda';
import { mensagemErro, escritaIncerta } from '../../services/erros';
import './CancelamentoAgendamento.css';

type Reserva = ReservaReagendamento & {
  cancelado_em?: string | null; cancelado_por?: string | null;
  cancelado_por_cliente?: string | null; motivo_cancelamento?: string | null;
};
interface Props {
  agendamentoId: string; historico: boolean; usuario: UsuarioAgenda;
  onFechar: () => void; onSalvo: () => void; onConferir: () => void;
}

export function CancelamentoAgendamentoModal({ agendamentoId, historico: somenteHistorico, usuario, onFechar, onSalvo, onConferir }: Props) {
  const [marca] = useState(contextoAtual);
  const [reserva, setReserva] = useState<Reserva | null>(null);
  const [motivo, setMotivo] = useState('');
  const [confirmado, setConfirmado] = useState(false);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [bloqueado, setBloqueado] = useState(false);
  const trava = useRef(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const formulario = useId();
  const tituloId = useId();
  useEffect(() => {
    const modal = dialogo.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    consultarReservaReagendamento(agendamentoId, marca, controller.signal).then(dados => {
      if (!controller.signal.aborted && contextoValido(marca)) {
        setReserva(dados);
      }
    }).catch(falha => {
      if (!controller.signal.aborted && contextoValido(marca)) setErro(mensagemErro(falha, 'Não foi possível consultar o agendamento.'));
    });
    return () => controller.abort();
  }, [agendamentoId, marca]);
  const permitido = reserva && !somenteHistorico && ['pendente', 'aguardando'].includes(reserva.status)
    && podeOperarAgenda(usuario, reserva.barbeiro_id) && !!reserva.atualizado_em;
  async function cancelar(event: React.FormEvent) {
    event.preventDefault();
    if (trava.current || bloqueado || !permitido || !confirmado || !motivo.trim()) return;
    if (!contextoValido(marca)) { setBloqueado(true); setErro('A sessão ou filial mudou. Reabra o agendamento.'); return; }
    trava.current = true; setOcupado(true); setErro('');
    try {
      const resposta = await api.patch<Reserva>(`/agendamentos/${encodeURIComponent(reserva.id)}/status`, {
        status: 'cancelado', atualizado_em_esperado: reserva.atualizado_em,
        motivo_cancelamento: motivo.trim(), confirmado: true,
      }, { params: { filial_id: marca.filialId } });
      if (!contextoValido(marca)) return;
      if (resposta.data.id !== reserva.id || resposta.data.filial_id !== marca.filialId || resposta.data.status !== 'cancelado') {
        throw new Error('Resposta incompatível. Feche e consulte o agendamento antes de repetir.');
      }
      onSalvo();
    } catch (falha) {
      if (!contextoValido(marca)) return;
      const incerto = escritaIncerta(falha) || !axios.isAxiosError(falha);
      const status = axios.isAxiosError(falha) ? falha.response?.status : undefined;
      setBloqueado(incerto || [403, 404, 409].includes(status ?? 0));
      setErro(mensagemErro(falha, 'Não foi possível cancelar o agendamento.') +
        (incerto ? ' Resultado não confirmado. Feche e consulte o histórico antes de reenviar.' : ''));
      if (incerto || status === 409) onConferir();
    } finally { trava.current = false; setOcupado(false); }
  }
  const titulo = somenteHistorico ? 'Histórico do agendamento' : 'Cancelar agendamento';
  return <dialog ref={dialogo} className="agenda-cancelamento-dialogo" aria-labelledby={tituloId}
    onCancel={event => { event.preventDefault(); if (!trava.current) onFechar(); }}>
    <header className="agenda-cancelamento-cabecalho">
      <span className="agenda-cancelamento-icone"><Icone nome="event_busy" /></span>
      <div><h2 id={tituloId}>{titulo}</h2><p>{somenteHistorico
        ? 'Consulte o registro de cancelamento.' : 'Revise os dados antes de confirmar.'}</p></div>
      <button type="button" aria-label="Fechar modal" disabled={ocupado} onClick={onFechar}><Icone nome="close" /></button>
    </header>
    <div className="agenda-cancelamento-corpo">
      {erro && <p className="agenda-cancelamento-erro" role="alert">{erro}</p>}
      {!reserva && !erro && <p role="status">Consultando agendamento…</p>}
      {reserva && <>
        <section className="agenda-cancelamento-reserva" aria-label="Dados do agendamento">
          <div><strong><Icone nome="person" /> {reserva.cliente.nome}</strong>
            <span className="agenda-status" data-status={reserva.status}>{statusAtendimento[reserva.status] ?? reserva.status}</span>
          </div>
          <dl>
            <div><dt><Icone nome="badge" /> Profissional</dt><dd>{reserva.barbeiro.nome}</dd></div>
            <div><dt><Icone nome="calendar_today" /> Data</dt><dd>{dataAtendimento(reserva.data)}</dd></div>
            <div><dt><Icone nome="schedule" /> Horário</dt><dd>{reserva.hora_inicio.slice(0, 5)}–{reserva.hora_fim.slice(0, 5)}</dd></div>
          </dl>
        </section>
        {reserva.status === 'cancelado' && <dl className="agenda-cancelamento-auditoria">
          <dt>Motivo do cancelamento</dt><dd>{reserva.motivo_cancelamento || 'Não informado no registro histórico'}</dd>
          <dt>Data e horário</dt><dd>{reserva.cancelado_em ? new Date(reserva.cancelado_em).toLocaleString('pt-BR') : 'Não informado'}</dd>
          <dt>Autor do cancelamento</dt><dd>{reserva.cancelado_por || reserva.cancelado_por_cliente || 'Não informado'}{reserva.cancelado_por_cliente ? ' (cliente)' : ''}</dd>
        </dl>}
        {!somenteHistorico && <>
          <p className="agenda-cancelamento-aviso"><Icone nome="info" />
            <span>O horário será liberado. Registros e histórico serão preservados. Pagamentos e fechamentos existentes podem impedir o cancelamento.</span>
          </p>
          <form id={formulario} onSubmit={event => void cancelar(event)}>
            <fieldset disabled={!permitido || ocupado || bloqueado} aria-label="Confirme o cancelamento desta reserva">
              <label className="agenda-cancelamento-motivo">Motivo do cancelamento
                <textarea autoFocus required maxLength={1000} rows={3} value={motivo}
                  onChange={event => { setMotivo(event.target.value); setConfirmado(false); }} />
              </label>
              <label className="agenda-cancelamento-check">
                <input type="checkbox" checked={confirmado} onChange={event => setConfirmado(event.target.checked)} />
                Confirmo o cancelamento deste agendamento.
              </label>
            </fieldset>
          </form>
        </>}
      </>}
      {bloqueado && <p role="status">Feche e consulte o agendamento atualizado antes de tentar novamente.</p>}
    </div>
    <footer className="agenda-cancelamento-rodape">
      <button type="button" disabled={ocupado} onClick={onFechar}>Voltar</button>
      {!somenteHistorico && <button type="submit" form={formulario} className="agenda-cancelamento-confirmar"
        disabled={!permitido || ocupado || bloqueado || !confirmado || !motivo.trim()}>
        {ocupado ? 'Cancelando…' : 'Confirmar cancelamento'}
      </button>}
    </footer>
  </dialog>;
}
