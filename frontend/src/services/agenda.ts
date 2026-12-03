import api from './api';

export function dataLocal(data: Date): string {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
}


type ProfissionalAgenda = { id: string; nome: string };

export function profissionaisNaOrdemDaAgenda(cadastro: ProfissionalAgenda[], reservas: ProfissionalAgenda[], idsBloqueados: string[]) {
  const porId = new Map(cadastro.map(p => [p.id, p]));
  const historicos = new Map<string, ProfissionalAgenda>();
  for (const id of idsBloqueados) {
    if (!porId.has(id)) historicos.set(id, { id, nome: 'Profissional' });
  }
  for (const profissional of reservas) {
    if (!porId.has(profissional.id)) historicos.set(profissional.id, profissional);
  }
  const adicionais = [...historicos.values()].sort((a, b) =>
    a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }) || a.id.localeCompare(b.id));
  return [...porId.values(), ...adicionais];
}

export function horariosAgenda(inicios: string[]): string[] {
  // Mantém a grade provisória e acrescenta os blocos das reservas fora dela.
  const minutos = new Set(Array.from({ length: 21 }, (_, i) => 8 * 60 + i * 30));
  for (const inicio of inicios) {
    const [hora, minuto] = inicio.split(':').map(Number);
    if (Number.isInteger(hora) && Number.isInteger(minuto) && hora >= 0 && hora < 24 && minuto >= 0 && minuto < 60) {
      minutos.add(Math.floor((hora * 60 + minuto) / 30) * 30);
    }
  }
  return [...minutos].sort((a, b) => a - b).map((valor) => `${String(Math.floor(valor / 60)).padStart(2, '0')}:${String(valor % 60).padStart(2, '0')}`);
}
export function minutoAgenda(hora: string): number {
  const [h, m, s = 0] = hora.split(':').map(Number);
  return h * 60 + m + s / 60;
}

export async function consultarHorariosAgenda(filialId: string, profissionalId: string, data: string,
  duracao: number, signal?: AbortSignal, incluirFins = false) {
  const { data: resultado } = await api.get<{ horarios: string[] }>(
    `/filiais/${filialId}/barbeiros/${profissionalId}/disponibilidade`,
    { params: { data, duracao, incluir_fins: incluirFins || undefined }, signal },
  );
  return resultado.horarios;
}

export const iniciaisAgenda = (nome: string) => nome.trim().split(/\s+/).slice(0, 2).map(parte => parte[0]).join('').toUpperCase();

export function formatarTelefone(telefone: string) {
  const digitos = telefone.replace(/\D/g, '');
  const nacional = /^55\d{10,11}$/.test(digitos) ? digitos.slice(2) : digitos;
  return /^(\d{2})(\d{4,5})(\d{4})$/.test(nacional)
    ? nacional.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3') : telefone;
}
