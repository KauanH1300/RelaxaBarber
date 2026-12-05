import { SeletorOpcoes } from '../portal/SeletoresReagendamento';
import { moeda } from '../../services/comandas';

type ProdutoInclusao = { id: string; nome: string; saldo: string; preco_venda: string | null };
type ProfissionalInclusao = { id: string; nome: string };

export function InclusaoProdutoDetalhe({ produtos, profissionais, produto, quantidade, profissional, bloqueado,
  selecionarProduto, atualizarQuantidade, selecionarProfissional, aoCancelar, aoAdicionar }: {
  produtos: ProdutoInclusao[]; profissionais: ProfissionalInclusao[]; produto: string;
  quantidade: number; profissional: string; bloqueado: boolean;
  selecionarProduto: (id: string) => void; atualizarQuantidade: (quantidade: number) => void;
  selecionarProfissional: (id: string) => void; aoCancelar: () => void; aoAdicionar: () => void;
}) {
  const item = produtos.find(opcao => opcao.id === produto);
  const preco = item?.preco_venda ?? null;
  const subtotal = preco === null || !Number.isInteger(quantidade) || quantidade < 1
    ? null : String(Math.round(Number(preco) * 100) * quantidade / 100);
  return <div className="comanda-pdv-inclusao">
    <form className="pdv-form-produto" onSubmit={evento => { evento.preventDefault(); if (produto && !bloqueado) aoAdicionar(); }}>
      <div className="pdv-form-produto-linha">
        <SeletorOpcoes rotulo="Produto" selecionado={produto} painelFixo desabilitado={bloqueado}
          opcoes={[{ id: '', nome: 'Selecione um produto' }, ...produtos.map(p => ({ id: p.id, nome: p.nome }))]}
          alterar={selecionarProduto} />
        <label>Quantidade<input type="number" min="1" max="999" required value={quantidade || ''} disabled={bloqueado}
          onChange={e => atualizarQuantidade(Number(e.target.value))} /></label>
      </div>
      <SeletorOpcoes rotulo="Profissional para comissão" selecionado={profissional} painelFixo desabilitado={bloqueado}
        opcoes={[{ id: '', nome: 'Sem comissão' }, ...profissionais]} alterar={selecionarProfissional} />
      {item && <dl className="pdv-form-produto-previa" aria-live="polite">
        <div><dt>Valor unitário</dt><dd>{preco === null ? 'Sem preço' : moeda(preco)}</dd></div>
        <div><dt>Estoque disponível</dt><dd>{Number(item.saldo).toLocaleString('pt-BR')}</dd></div>
        <div><dt>Subtotal</dt><dd>{subtotal === null ? '—' : moeda(subtotal)}</dd></div>
      </dl>}
      <div className="pdv-form-acoes">
        <button type="button" onClick={aoCancelar}>Cancelar</button>
        <button type="submit" className="pdv-form-primario" disabled={bloqueado || !produto}>Adicionar à comanda</button>
      </div>
    </form>
  </div>;
}
