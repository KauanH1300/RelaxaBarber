export function agruparHorariosPorTurno(horarios: string[]) {
  const turnos = [
    { nome: 'Manhã', horarios: [] as string[] },
    { nome: 'Tarde', horarios: [] as string[] },
    { nome: 'Noite', horarios: [] as string[] },
  ];
  for (const horario of horarios) {
    const hora = Number(horario.slice(0, 2));
    turnos[hora < 12 ? 0 : hora < 18 ? 1 : 2].horarios.push(horario);
  }
  return turnos.filter(turno => turno.horarios.length > 0);
}
