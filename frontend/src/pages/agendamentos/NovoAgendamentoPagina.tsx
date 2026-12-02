import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import api from '../../services/api';
import { useFilial } from '../../services/filialEstado';
import { useUsuario } from '../../services/usuario';
import { diaRecife } from '../../services/comandas';
import { mensagemErro } from '../../services/erros';
import { profissionaisParaCriacao } from '../../services/permissoesAgenda';
import { NovoAgendamentoModal } from './NovoAgendamentoModal';
import { ReagendamentoModal } from './ReagendamentoModal';

function AgendaFormularioPagina({ agendamentoId }: { agendamentoId?: string }) {
  const { state } = useLocation();
  const navegar = useNavigate();
  const usuario = useUsuario();
  const { filialId, filiais } = useFilial();
  const [profissionais, setProfissionais] = useState<{ id: string; nome: string }[]>();
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(state?.dia ?? '') ? state.dia : diaRecife();
  const unidade = filiais.find(f => f.id === filialId)?.nome ?? 'Unidade atual';
  const voltar = (data = dia, sucesso?: string) =>
    navegar('/agendamentos', { replace: true, state: { dia: data, sucesso } });

  useEffect(() => {
    const controller = new AbortController();
    api.get<{ id: string; nome: string }[]>('/usuarios/barbeiros', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setProfissionais(data); })
      .catch(falha => { if (!controller.signal.aborted) setErro(mensagemErro(falha, 'Não foi possível carregar os profissionais.')); });
    return () => controller.abort();
  }, [tentativa]);

  if (erro) return <section><p role="alert">{erro}</p>
    <button type="button" onClick={() => { setErro(''); setTentativa(n => n + 1); }}>Tentar novamente</button>
    <button type="button" onClick={() => voltar()}>Voltar à agenda</button>
  </section>;
  if (!profissionais) return <p role="status">Carregando profissionais…</p>;
  const elegiveis = profissionaisParaCriacao(usuario, profissionais);
  if (agendamentoId) return <ReagendamentoModal key={agendamentoId} agendamentoId={agendamentoId} usuario={usuario}
    barbeiros={elegiveis} unidade={unidade} onFechar={() => voltar()}
    onSalvo={data => voltar(data, 'Atendimento reagendado com sucesso.')} />;
  const horarioGrade = state?.filialId === filialId && elegiveis.some(p => p.id === state.barbeiroId)
    && /^\d{2}:\d{2}$/.test(state.hora ?? '') ? { barbeiroId: state.barbeiroId, hora: state.hora, unidade } : undefined;
  return <NovoAgendamentoModal aberto pagina={{ unidade, usuario }} dataInicial={dia} horarioGrade={horarioGrade}
    barbeiros={elegiveis} onFechar={() => voltar()} onSalvo={(data, recuperado) =>
      voltar(data, recuperado ? 'Solicitação confirmada. Confira o atendimento na agenda.' : 'Agendamento criado.')} />;
}

export function NovoAgendamentoPagina() { return <AgendaFormularioPagina />; }

export function ReagendamentoPagina() {
  const { id } = useParams<{ id: string }>();
  return id ? <AgendaFormularioPagina agendamentoId={id} /> : null;
}
