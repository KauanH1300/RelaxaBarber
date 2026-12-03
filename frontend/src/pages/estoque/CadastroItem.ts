import api from '../../services/api';
import { mensagemErro } from '../../services/erros';
import type { DadosProduto } from './FormularioProduto';
import type { Produto } from './estoqueUtils';

export const formatosFotoProduto = ['image/jpeg', 'image/png', 'image/webp'];
export const erroFormatoFotoProduto = 'Selecione uma foto JPEG, PNG ou WebP de até 8 MB.';
export const fotoProdutoValida = (arquivo: File) => formatosFotoProduto.includes(arquivo.type) && arquivo.size <= 8 * 1024 * 1024;

export async function hashFotoProduto(arquivo: File): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', await arquivo.arrayBuffer());
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export type CadastroItem = {
  chave: string;
  dados: DadosProduto;
  produto?: Pick<Produto, 'id' | 'nome'>;
  entrada?: { chave: string; quantidade: string; motivo: string; confirmada?: boolean };
  foto?: { chave: string; hash: string; tipo: string; confirmada?: boolean };
};

export function lerCadastroItem(storage: string): CadastroItem | null {
  const salvo = localStorage.getItem(storage);
  if (!salvo) return null;
  const registro = JSON.parse(salvo) as CadastroItem;
  if (!registro?.chave || !registro.dados || (registro.produto && !registro.produto.id)
    || (registro.entrada && (!registro.entrada.chave || !registro.entrada.quantidade || !registro.entrada.motivo))
    || (registro.foto && (!registro.foto.chave || !registro.foto.hash || !registro.foto.tipo))) {
    throw new Error('Registro de recuperação inválido');
  }
  return registro;
}

export async function concluirCadastroItem(
  registro: CadastroItem & { produto: NonNullable<CadastroItem['produto']> },
  arquivo: File | null,
  persistir: (atual: CadastroItem) => void,
  contextoValido: () => boolean,
  somente?: 'entrada' | 'foto',
): Promise<{ registro: CadastroItem; erros: { entrada?: string; foto?: string } }> {
  let atual: CadastroItem = registro;
  const url = '/estoque/produtos/' + registro.produto.id;
  const erros: { entrada?: string; foto?: string } = {};
  const entrada = registro.entrada;
  if (contextoValido() && somente !== 'foto' && entrada && !entrada.confirmada) {
    try {
      const resposta = await api.post<{ id: string }>(url + '/movimentos',
        { tipo: 'entrada', quantidade: entrada.quantidade, motivo: entrada.motivo },
        { headers: { 'Idempotency-Key': entrada.chave } });
      if (!resposta.data?.id) throw new Error('Confirmação incompleta');
      if (contextoValido()) {
        const confirmado = { ...atual, entrada: { ...entrada, confirmada: true } };
        persistir(confirmado);
        atual = confirmado;
      }
    } catch (erro) {
      erros.entrada = mensagemErro(erro, 'Não foi possível confirmar a entrada inicial.');
    }
  }
  const foto = registro.foto;
  if (contextoValido() && somente !== 'entrada' && foto && !foto.confirmada) {
    try {
      const headers = { 'Idempotency-Key': foto.chave };
      const arquivoCorresponde = arquivo && foto.tipo === arquivo.type && foto.hash === await hashFotoProduto(arquivo);
      if (!contextoValido()) return { registro: atual, erros };
      const resposta = arquivoCorresponde
        ? await api.put<{ confirmado: boolean }>(url + '/foto', arquivo, {
            headers: { ...headers, 'Content-Type': foto.tipo, 'X-Foto-Esperada': '-' },
          })
        : await api.get<{ confirmado: boolean }>(url + '/foto/operacao', { headers });
      if (!resposta.data?.confirmado) {
        erros.foto = 'Selecione o arquivo original para repetir o envio.';
      } else if (contextoValido()) {
        const confirmado = { ...atual, foto: { ...foto, confirmada: true } };
        persistir(confirmado);
        atual = confirmado;
      }
    } catch (erro) {
      erros.foto = mensagemErro(erro, 'Não foi possível confirmar o envio da foto.');
    }
  }
  return { registro: atual, erros };
}
