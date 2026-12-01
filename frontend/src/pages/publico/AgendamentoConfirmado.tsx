import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReservaConfirmada } from '../../services/agendamentoPublico';
import { meuAgendamento } from '../../services/minhaAgenda';
import type { MeuAgendamento } from '../../services/minhaAgenda';
import { CabecalhoAgendamento, IndicadorAgendamento, RodapeAgendamento, SimboloAgendamento } from './EstruturaAgendamento';
import { formatarDataAgendamento } from './datasAgendamento';
import { precoPublico } from './useCatalogoPublico';
import './agendamentoConfirmado.css';

function minutosDoHorario(horario: string) {
  const [hora, minuto] = horario.split(':').map(Number);
  return hora * 60 + minuto;
}

export function AgendamentoConfirmado({ reserva }: { reserva: ReservaConfirmada }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const [detalhes, setDetalhes] = useState<MeuAgendamento | null>(null);
  const [erroDetalhes, setErroDetalhes] = useState(false);
  useEffect(() => { titulo.current?.focus(); }, []);
  useEffect(() => {
    if (!reserva.id) return;
    const controller = new AbortController();
    meuAgendamento(reserva.id, controller.signal).then(dados => {
      if (!controller.signal.aborted) setDetalhes(dados);
    }).catch(() => {
      if (!controller.signal.aborted) setErroDetalhes(true);
    });
    return () => controller.abort();
  }, [reserva.id]);

  const carregandoDetalhes = !!reserva.id && !detalhes && !erroDetalhes;
  const duracaoDoHorario = (minutosDoHorario(reserva.hora_fim) - minutosDoHorario(reserva.hora_inicio) + 1440) % 1440;
  const duracao = detalhes?.duracao ?? (duracaoDoHorario || null);

  return <div className="publico agendar-fluxo agendar-sucesso">
    <CabecalhoAgendamento />
    <IndicadorAgendamento etapa={4} maximo={4} bloqueado navegar={() => {}} finalizado />
    <main className="agendar-largura agendar-conteudo" aria-labelledby="agendar-sucesso-titulo">
      <div className="agendar-sucesso-conteudo">
        <div className="agendar-sucesso-intro">
          <span className="agendar-sucesso-icone" aria-hidden="true"><SimboloAgendamento nome="check" /></span>
          <h1 id="agendar-sucesso-titulo" ref={titulo} tabIndex={-1}>Agendamento confirmado!</h1>
          <p>Seu atendimento está reservado. Esperamos você na barbearia!</p>
          {reserva.codigo_publico && <p className="agendar-sucesso-protocolo">Código do agendamento <strong>{reserva.codigo_publico}</strong></p>}
        </div>
        <section className="agendar-sucesso-card" aria-labelledby="agendar-sucesso-detalhes">
          <h2 id="agendar-sucesso-detalhes">Detalhes do atendimento</h2>
          <dl className="agendar-sucesso-dados">
            <div><dt>Serviços</dt><dd>{detalhes?.servicos.length
              ? <ul>{detalhes.servicos.map((servico, indice) => <li key={indice}>{servico.nome}</li>)}</ul>
              : reserva.servico}</dd></div>
            <div><dt>Profissional</dt><dd>{reserva.barbeiro.nome}</dd></div>
            {detalhes?.filial && <div><dt>Unidade</dt><dd>{detalhes.filial}</dd></div>}
            <div><dt>Data</dt><dd><time dateTime={reserva.data}>{formatarDataAgendamento(reserva.data)}</time></dd></div>
            <div><dt>Horário</dt><dd>{reserva.hora_inicio.slice(0, 5)}–{reserva.hora_fim.slice(0, 5)}</dd></div>
            {duracao !== null && <div><dt>Duração</dt><dd>{duracao} min</dd></div>}
            {detalhes?.valor != null && <div><dt>Valor estimado</dt><dd>{precoPublico(Number(detalhes.valor))}</dd></div>}
          </dl>
          {carregandoDetalhes && <p role="status">Carregando os detalhes do atendimento…</p>}
          {erroDetalhes && <p role="status">Consulte os detalhes completos em Meus agendamentos.</p>}
          <p className="agendar-sucesso-pagamento">O pagamento será realizado na barbearia.</p>
        </section>
        <p className="agendar-sucesso-orientacao">Você pode gerenciar sua reserva na área Meus agendamentos.</p>
        <div className="agendar-sucesso-acoes">
          <Link className="publico-botao" to="/cliente/agendamentos">Meus agendamentos</Link>
          <Link className="agendar-sucesso-voltar" to="/">Voltar ao início</Link>
        </div>
      </div>
    </main>
    <RodapeAgendamento />
  </div>;
}
