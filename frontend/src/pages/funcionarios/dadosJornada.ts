import { DIAS_SEMANA, serializarHorarios, type DiaHorario } from '../../services/horarios';

export interface DiaJornada extends DiaHorario { intervalos: DiaHorario[] }
export interface ExcecaoJornada extends DiaJornada { data: string }
export interface ConfigJornada { dias: DiaJornada[]; excecoes: ExcecaoJornada[] }
export interface RespostaJornada extends ConfigJornada { configurado: boolean }

export const folga = (dia_semana: number): DiaJornada => ({
  dia_semana, fechado: true, hora_inicio: null, hora_fim: null, intervalos: [],
});

export function diaDaData(data: string) {
  return (new Date(data + 'T12:00:00Z').getUTCDay() + 6) % 7;
}

function segundos(hora: string | null) {
  if (!hora || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/.test(hora)) return NaN;
  const [h, m, s = '0'] = hora.split(':');
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

export function validarJornada(config: ConfigJornada) {
  serializarHorarios(config.dias);
  function validarDia(dia: DiaJornada, rotulo: string) {
    if (dia.fechado) return;
    const fim = segundos(dia.hora_fim);
    let anterior = segundos(dia.hora_inicio);
    if (!(anterior < fim)) throw new Error(rotulo + ': o horário inicial deve ser anterior ao final.');
    for (const intervalo of dia.intervalos) {
      const inicio = segundos(intervalo.hora_inicio);
      const fechamento = segundos(intervalo.hora_fim);
      if (!(anterior <= inicio && inicio < fechamento && fechamento <= fim)) {
        throw new Error(rotulo + ': os intervalos devem estar em ordem, dentro da jornada e sem sobreposição.');
      }
      anterior = fechamento;
    }
  }
  config.dias.forEach(dia => validarDia(dia, DIAS_SEMANA[dia.dia_semana]));
  config.excecoes.forEach(dia => validarDia(dia, formatarDataJornada(dia.data)));
}

export function formatarHoraJornada(hora: string | null) {
  return hora?.replace(/^(\d{2}:\d{2}):00(?:\.0+)?$/, '$1') ?? null;
}

function prepararHorario<T extends DiaHorario>(dia: T): T {
  return { ...dia, hora_inicio: formatarHoraJornada(dia.hora_inicio), hora_fim: formatarHoraJornada(dia.hora_fim) };
}

export function prepararDiaJornada<T extends DiaJornada>(dia: T): T {
  return { ...prepararHorario(dia), intervalos: dia.intervalos.map(prepararHorario) };
}

export function compararJornada(config: ConfigJornada) {
  const periodo = (dia: DiaHorario) => [dia.fechado, formatarHoraJornada(dia.hora_inicio), formatarHoraJornada(dia.hora_fim)];
  const dia = (d: DiaJornada) => [d.dia_semana, periodo(d), d.intervalos.map(periodo)];
  return JSON.stringify([
    [...config.dias].sort((a, b) => a.dia_semana - b.dia_semana).map(dia),
    [...config.excecoes].sort((a, b) => a.data.localeCompare(b.data)).map(d => [d.data, dia(d)]),
  ]);
}

const formatoData = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });
export function formatarDataJornada(data: string) {
  return formatoData.format(new Date(data + 'T12:00:00Z'));
}

export function resumoDia(dia: DiaJornada) {
  if (dia.fechado) return 'Sem atendimento';
  let inicio = dia.hora_inicio;
  const periodos: string[] = [];
  function incluir(fim: string | null) {
    if (inicio && fim && segundos(inicio) < segundos(fim)) periodos.push(inicio.slice(0, 5) + '–' + fim.slice(0, 5));
  }
  for (const intervalo of dia.intervalos) {
    incluir(intervalo.hora_inicio);
    inicio = intervalo.hora_fim;
  }
  incluir(dia.hora_fim);
  return periodos.join(' · ') || 'Sem período de atendimento';
}
