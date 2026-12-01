const dataCompleta = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeZone: 'UTC' });

export function diaUTC(data: string) {
  return new Date(`${data}T00:00:00Z`);
}

export function formatarDataAgendamento(data: string) {
  return dataCompleta.format(diaUTC(data));
}

export function dataSelecionavel(data: string, hoje: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data < hoje) return false;
  const dia = diaUTC(data);
  return Number.isFinite(dia.getTime()) && dia.toISOString().slice(0, 10) === data;
}
