import { useMemo, useState } from 'react';
import { Icone } from '../../components/Icone';
import type { Excecao, Item } from './ComissoesFuncionario';
import './ComissoesPerfil.css';

type Tipo = 'servico' | 'produto';
const filtros = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'servico', rotulo: 'Serviços' },
  { id: 'produto', rotulo: 'Produtos' },
  { id: 'personalizadas', rotulo: 'Personalizadas' },
] as const;
type Filtro = typeof filtros[number]['id'];

export function percentualExibido(valor: string | number | null | undefined) {
  if (valor == null || valor === '' || !Number.isFinite(Number(valor))) return null;
  return Number(valor).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
}

export function PercentualComissao({ valor }: { valor: string | number | null | undefined }) {
  const percentual = percentualExibido(valor);
  const explicacao = 'O catálogo disponível não informou este percentual.';
  return percentual ?? <abbr title={explicacao} aria-label={explicacao}>—</abbr>;
}

function buscar(texto: string) {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim();
}

export function linhasComissao(servicos: Item[], produtos: Item[], excecoes: Excecao[]) {
  const regras = new Map(excecoes.map(e => [e.servico_id ? 'servico:' + e.servico_id : 'produto:' + e.produto_id, e]));
  function linha(item: Item, tipo: Tipo) {
    const chave = tipo + ':' + item.id;
    const regra = regras.get(chave);
    return { chave, item, tipo, regra };
  }
  return [...servicos.filter(s => s.ativo).map(s => linha(s, 'servico')), ...produtos.map(p => linha(p, 'produto'))]
    .sort((a, b) => a.item.nome.localeCompare(b.item.nome, 'pt-BR'));
}

export function ComissoesPerfil({ filial, servicos, produtos, excecoes, pronto, aoEditar }: {
  filial?: string; servicos: Item[]; produtos: Item[]; excecoes: Excecao[];
  pronto: boolean; aoEditar: (chave: string) => void;
}) {
  const [termo, setTermo] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const linhas = useMemo(() => linhasComissao(servicos, produtos, excecoes), [servicos, produtos, excecoes]);
  const personalizadas = linhas.filter(linha => linha.regra?.ativo).length;
  const nomeBuscado = buscar(termo);
  const resultados = linhas.filter(linha =>
    (filtro === 'todos' || (filtro === 'personalizadas' ? linha.regra?.ativo : linha.tipo === filtro))
    && buscar(linha.item.nome).includes(nomeBuscado));
  return <>
    <header className="comissoes-perfil-topo">
      <h3>Comissões por item</h3>
      <p>Consulte o padrão do catálogo e as exceções deste profissional para itens ativos.</p>
      {filial && <span><Icone nome="location_on" />{filial}</span>}
    </header>
    {pronto && <>
      <div className="funcionario-comissao-cards comissoes-perfil-contagem">
        <div><span>Usam o padrão</span><strong>{linhas.length - personalizadas}</strong></div>
        <div><span>Exceções ativas</span><strong>{personalizadas}</strong></div>
      </div>
      <div className="comissoes-perfil-filtros">
        <label>Buscar item<input type="search" placeholder="Nome do serviço ou produto" value={termo} onChange={e => setTermo(e.target.value)} /></label>
        <div role="group" aria-label="Tipo de comissão">{filtros.map(opcao =>
          <button key={opcao.id} type="button" aria-pressed={filtro === opcao.id} onClick={() => setFiltro(opcao.id)}>{opcao.rotulo}</button>)}
        </div>
      </div>
      {resultados.length > 0 ? <div className="comissoes-perfil-tabela" tabIndex={0} role="region" aria-label="Tabela de comissões">
        <table><thead><tr><th scope="col">Item</th><th scope="col">Padrão</th><th scope="col">Aplicada</th><th scope="col">Ações</th></tr></thead>
          <tbody>{resultados.map(({ chave, item, tipo, regra }) => <tr key={chave}>
            <th scope="row">{item.nome}<small>{tipo === 'servico' ? 'Serviço' : 'Produto'}</small></th>
            <td><PercentualComissao valor={item.comissao_padrao} /></td>
            <td><span className="comissoes-perfil-percentual" data-personalizada={!!regra?.ativo}>
              <PercentualComissao valor={regra?.ativo ? regra.percentual : item.comissao_padrao} />
              <small>{regra?.ativo ? 'Personalizada' : 'Padrão'}</small>
            </span></td>
            <td><button type="button" aria-label={'Editar comissão de ' + item.nome} onClick={() => aoEditar(chave)}><Icone nome="edit" /></button></td>
          </tr>)}</tbody>
        </table>
      </div> : <p role="status">{linhas.length ? 'Nenhum item corresponde à pesquisa e aos filtros.' : 'Nenhum serviço ou produto disponível para configurar nesta filial.'}</p>}
    </>}
  </>;
}
