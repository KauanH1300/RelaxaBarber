import { useState } from 'react';
import { Icone } from '../../components/Icone';
import type { RestricoesServicos } from '../../services/funcionarios';
import { contarServicosAtivos } from './consultasPerfil';
import { CarregandoPerfil } from './CarregandoPerfil';
import './ComissoesPerfil.css';
import './ServicosPerfil.css';

const filtros = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'realiza', rotulo: 'Realiza' },
  { id: 'nao-realiza', rotulo: 'Não realiza' },
  { id: 'inativo', rotulo: 'Inativos' },
] as const;
type Filtro = typeof filtros[number]['id'];

function normalizarBusca(texto: string) {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLocaleLowerCase('pt-BR');
}

export function ServicosPerfil({ filial, config, erro, editar, tentarNovamente }: {
  filial: string; config: RestricoesServicos | null; erro: string; editar: () => void; tentarNovamente: () => void;
}) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');

  const excecoes = new Set(config?.restricoes);
  const linhas = config?.servicos.map(servico => {
    const temExcecao = excecoes.has(servico.id);
    const situacao = !servico.ativo ? 'inativo' : temExcecao ? 'nao-realiza' : 'realiza';
    return { ...servico, temExcecao, situacao };
  }) ?? [];
  const contagem = config && contarServicosAtivos(config);
  const termo = normalizarBusca(busca);
  const visiveis = linhas.filter(servico => (filtro === 'todos' || servico.situacao === filtro) &&
    normalizarBusca(servico.nome).includes(termo))
    .sort((a, b) => Number(b.ativo) - Number(a.ativo));

  return <section className="servicos-perfil" aria-label="Serviços da filial">
    <header className="servicos-perfil-topo">
      <div><h3>Serviços da filial</h3><p><Icone nome="location_on" />{filial}</p></div>
      <button type="button" className="servicos-perfil-editar" onClick={editar}><Icone nome="edit" />Editar serviços</button>
    </header>
    {!config && (erro ? <>
      <p role="alert">{erro}</p><button type="button" onClick={tentarNovamente}>Consultar serviços novamente</button>
    </> : <CarregandoPerfil rotulo="Consultando serviços" />)}
    {config && <>
      <div className="funcionario-comissao-cards servicos-perfil-resumo">
        <div><span><Icone nome="check_circle" />Serviços que realiza</span><strong>{contagem?.realiza}</strong></div>
        <div><span><Icone nome="close" />Serviços que não realiza</span><strong>{contagem?.naoRealiza}</strong></div>
      </div>
      <div className="comissoes-perfil-filtros">
        <label>Buscar serviço<input type="search" placeholder="Nome do serviço" value={busca} onChange={e => setBusca(e.target.value)} /></label>
        <div role="group" aria-label="Filtrar serviços">{filtros.map(opcao =>
          <button key={opcao.id} type="button" aria-pressed={filtro === opcao.id} onClick={() => setFiltro(opcao.id)}>{opcao.rotulo}</button>)}</div>
      </div>
      {visiveis.length ? <div className="comissoes-perfil-tabela servicos-perfil-lista">
        <table aria-label="Serviços e disponibilidade">
          <thead><tr><th scope="col">Serviço</th><th scope="col">Disponibilidade</th></tr></thead>
          <tbody>{visiveis.map(servico => <tr key={servico.id}>
            <th scope="row"><span className="servicos-perfil-nome"><Icone nome="content_cut" />{servico.nome}</span></th>
            <td>
              <span className="servicos-perfil-disponibilidade" data-situacao={servico.situacao}>
                <Icone nome={servico.situacao === 'realiza' ? 'check_circle' : servico.situacao === 'nao-realiza' ? 'close' : 'info'} />
                {servico.ativo ? (servico.temExcecao ? 'Não realiza' : 'Realiza') : 'Inativo no catálogo'}
              </span>
              {!servico.ativo && servico.temExcecao && <small>Exceção registrada</small>}
            </td>
          </tr>)}</tbody>
        </table>
      </div> : <p role="status">{linhas.length ? 'Nenhum serviço corresponde à pesquisa e ao filtro.' : 'Nenhum serviço cadastrado.'}</p>}
      <p className="servicos-perfil-contagem" role="status">
        {visiveis.length === linhas.length ? visiveis.length : visiveis.length + ' de ' + linhas.length}
        {' '}{linhas.length === 1 ? 'serviço' : 'serviços'}
      </p>
      <p className="servicos-perfil-orientacao">O profissional realiza os serviços ativos, inclusive os novos, salvo quando há uma exceção nesta filial. Serviços inativos ficam indisponíveis no catálogo e mantêm suas exceções.</p>
    </>}
  </section>;
}
