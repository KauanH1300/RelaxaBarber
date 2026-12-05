import axios from 'axios';

function lerDetalhe(detail: unknown): string | undefined {
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const mensagens = detail.flatMap((item: unknown) => {
      if (typeof item === 'string') return [item];
      if (item && typeof item === 'object' && 'msg' in item && typeof item.msg === 'string') return [item.msg];
      return [];
    });
    if (mensagens.length) return mensagens.join('; ');
  }
}

export function mensagemErro(erro: unknown, fallback: string): string {
  if (!axios.isAxiosError(erro)) return fallback;
  if (erro.response?.status === 401 && erro.config?.url !== '/auth/login') return 'Sessão expirada. Entre novamente.';
  const detalhe = lerDetalhe(erro.response?.data?.detail);
  if (detalhe) return detalhe;
  if (erro.response?.status === 403) return 'Sem permissão para esta operação.';
  if (!erro.response) return `${fallback}. Verifique sua conexão.`;
  return fallback;
}

export function escritaIncerta(erro: unknown): boolean {
  return axios.isAxiosError(erro) && (!erro.response || erro.response.status === 408 || erro.response.status >= 500);
}

export function pedidoCodigoIncerto(falha: unknown) {
  if (!axios.isAxiosError(falha) || (falha.response && falha.response.status < 500)) return false;
  const detalhe = falha.response?.data?.detail;
  return !(falha.response?.status === 503 && typeof detalhe === 'string' && detalhe.includes('envio de códigos'));
}

export const avisoPedidoCodigoIncerto = 'O resultado não foi confirmado. Confira seu e-mail ou tente entrar antes de reiniciar o pedido.';

export function escritaAgendaIncerta(erro: unknown): boolean {
  return escritaIncerta(erro);
}

export function deveConferirRegistros(erro: unknown): boolean {
  return axios.isAxiosError(erro) && (erro.response?.status === 409 || escritaIncerta(erro));
}
