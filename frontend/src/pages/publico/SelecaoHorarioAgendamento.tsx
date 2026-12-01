import { useRef, useState } from 'react';
import { SimboloAgendamento } from './EstruturaAgendamento';
import { dataSelecionavel, diaUTC, formatarDataAgendamento } from './datasAgendamento';
import './selecaoHorarioAgendamento.css';

const diasPorPeriodo = 6;
const ultimoDiaRepresentavel = '9999-12-31';
const mesAno = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const diaSemana = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' });
const turnos = ['Manhã', 'Tarde', 'Noite'];

function somarDias(data: string, dias: number) {
  const dia = diaUTC(data);
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.getUTCFullYear() > 9999 ? ultimoDiaRepresentavel : dia.toISOString().slice(0, 10);
}

export function SelecaoHorarioAgendamento({ hoje, data, hora, agenda, selecionarData, selecionarHora }: {
  hoje: string;
  data: string;
  hora: string;
  agenda: { horarios: string[]; recomendados: string[]; erro?: string } | null;
  selecionarData: (data: string) => void;
  selecionarHora: (hora: string) => void;
}) {
  const [inicio, setInicio] = useState(data || hoje);
  const calendario = useRef<HTMLInputElement>(null);
  const primeiroDia = inicio < hoje ? hoje : inicio;
  const dias = [...new Set(Array.from({ length: diasPorPeriodo }, (_, indice) => somarDias(primeiroDia, indice)))];
  const fim = dias[dias.length - 1];
  const periodo = mesAno.formatRange(diaUTC(primeiroDia), diaUTC(fim));
  const semHorarios = agenda && !agenda.erro && !agenda.horarios.length;
  const horariosPorTurno: string[][] = [[], [], []];
  for (const horario of agenda?.horarios ?? []) {
    const horas = Number(horario.slice(0, 2));
    horariosPorTurno[horas < 12 ? 0 : horas < 18 ? 1 : 2].push(horario);
  }

  function escolherNoCalendario(valor: string) {
    if (!dataSelecionavel(valor, hoje)) return;
    setInicio(valor);
    selecionarData(valor);
  }

  return <>
    <section className="agendar-data-painel" aria-labelledby="agendar-data-titulo">
      <div className="agendar-data-cabecalho">
        <h2 id="agendar-data-titulo"><SimboloAgendamento nome="calendar_today" /> Data do atendimento</h2>
        <div className="agendar-data-navegacao">
          <button type="button" aria-label="Período anterior" disabled={primeiroDia === hoje} onClick={() => {
            const anterior = somarDias(primeiroDia, -diasPorPeriodo);
            setInicio(anterior < hoje ? hoje : anterior);
          }}><SimboloAgendamento nome="chevron_left" /></button>
          <button type="button" aria-label="Próximo período" disabled={fim === ultimoDiaRepresentavel}
            onClick={() => setInicio(somarDias(primeiroDia, diasPorPeriodo))}>
            <SimboloAgendamento nome="chevron_right" />
          </button>
        </div>
      </div>
      <p className="agendar-data-periodo" aria-live="polite">{periodo}</p>
      <div className="agendar-data-dias" role="group" aria-label="Dias do período">
        {dias.map(dia => {
          const selecionado = dia === data;
          const indisponivel = selecionado && !!semHorarios;
          const situacao = indisponivel ? 'Sem horários' : selecionado && !!agenda?.horarios.length ? 'Disponível' : '';
          return <button type="button" key={dia} aria-label={situacao ? `${formatarDataAgendamento(dia)}, ${situacao.toLowerCase()}` : formatarDataAgendamento(dia)}
            aria-pressed={selecionado} aria-disabled={indisponivel || undefined}
            onClick={() => { if (!selecionado) selecionarData(dia); }}>
            <span>{dia === hoje ? 'Hoje' : diaSemana.format(diaUTC(dia)).replace('.', '')}</span>
            <strong>{dia.slice(-2)}</strong>
            {situacao && <small>{situacao}</small>}
          </button>;
        })}
      </div>
      <details className="agendar-data-calendario">
        <summary onClick={evento => {
          const detalhes = evento.currentTarget.parentElement as HTMLDetailsElement;
          if (detalhes.open || !calendario.current?.showPicker || !evento.nativeEvent.isTrusted) return;
          evento.preventDefault();
          detalhes.open = true;
          calendario.current.focus();
          calendario.current.showPicker();
        }}><SimboloAgendamento nome="calendar_today" /> Abrir calendário</summary>
        <label>Escolher outra data
          <input ref={calendario} type="date" min={hoje} max={ultimoDiaRepresentavel} value={data}
            onChange={evento => escolherNoCalendario(evento.target.value)} />
        </label>
      </details>
    </section>
    <section className="agendar-data-painel" aria-labelledby="agendar-horarios-titulo">
      <h2 id="agendar-horarios-titulo"><SimboloAgendamento nome="schedule" /> Horários disponíveis</h2>
      {data ? <p className="agendar-data-periodo">{formatarDataAgendamento(data)}</p> : <p>Escolha uma data para consultar os horários.</p>}
      {data && !agenda && <p role="status">Consultando horários…</p>}
      {agenda?.erro && <p role="alert">{agenda.erro}</p>}
      {semHorarios && <p role="status">Nenhum horário disponível nesta data. Escolha outro dia ou profissional.</p>}
      {!!agenda?.horarios.length && <fieldset className="agendar-horarios">
        <legend className="publico-sr">Horários disponíveis</legend>
        {horariosPorTurno.map((horarios, indice) => !!horarios.length && <div key={turnos[indice]} className="agendar-horarios-turno">
          <h3>{turnos[indice]}</h3>
          <div className="agendar-horarios-grade">
            {horarios.map(horario => <label key={horario} className="agendar-horario-card">
              <input className="publico-sr" type="radio" name="horario" checked={hora === horario} onChange={() => selecionarHora(horario)} />
              <strong>{horario}</strong>
              {agenda.recomendados.includes(horario) && <small>Recomendado</small>}
            </label>)}
          </div>
        </div>)}
      </fieldset>}
    </section>
  </>;
}
