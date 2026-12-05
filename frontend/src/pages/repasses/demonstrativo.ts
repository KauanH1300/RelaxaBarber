import { diaRecife } from '../../services/comandas';

export const situacoes = {
  aguardando_cliente: 'Aguardando pagamento do cliente',
  parcialmente_liberada: 'Parcialmente liberada',
  a_pagar: 'A pagar ao profissional',
  parcialmente_repassada: 'Parcialmente repassada',
  repassada: 'Repassada',
  conciliacao: 'Requer conciliação',
  sem_comissao: 'Sem comissão',
};

export function mensal(deslocamento = 0) {
  const [ano, mes] = diaRecife().split('-').map(Number);
  return {
    inicio: new Date(Date.UTC(ano, mes - 1 + deslocamento, 1)).toISOString().slice(0, 10),
    fim: new Date(Date.UTC(ano, mes + deslocamento, 0)).toISOString().slice(0, 10),
  };
}
