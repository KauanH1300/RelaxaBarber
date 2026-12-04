import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { AlertasEstoque } from '../../components/AlertasEstoque';
import { Icone } from '../../components/Icone';
import { mensagemErro, escritaIncerta } from '../../services/erros';
import { useFilial } from '../../services/filialEstado';
import { ativarServico, consultarServico, excluirServico, listarServicos, listarServicosAdministrativos } from '../../services/servico';
import type { Servico, ServicoAdministrativo } from '../../services/servico';
import { useConferencia } from '../../services/useConferencia';
import { podeGerenciarServicos, useUsuario } from '../../services/usuario';
import { SeletorOpcoes } from '../portal/SeletoresReagendamento';
import '../../components/ListagemPainel.css';
import '../unidade/ListagemClientes.css';
import './ListagemServicos.css';

type ItemServico = Servico & { comissao_padrao?: number | null };
type Situacao = 'todos' | 'ativos' | 'inativos';
type Alteracao = { id: string; ativo: boolean };

const tamanhoPagina = 10;
const ordemNome = new Intl.Collator('pt-BR', { sensitivity: 'base' });
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const percentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 });

function normalizar(nome: string) {
  return nome.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu, '');
}

export function ListaServicos() {
  const usuario = useUsuario();
  return <Listagem key={usuario.id + ':' + usuario.perfil} gerencia={podeGerenciarServicos(usuario)}
    permiteAlertas={usuario.perfil === 'admin' || usuario.perfil === 'recepcao'} />;
}

function Listagem({ gerencia, permiteAlertas }: { gerencia: boolean; permiteAlertas: boolean }) {
  const usuario = useUsuario();
  const { filiais, filialId } = useFilial();
  const filial = filiais.find(item => item.id === filialId);
  const [servicos, setServicos] = useState<ItemServico[] | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroLista, setErroLista] = useState('');
  const [erroAcao, setErroAcao] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [cadastro, setCadastro] = useState<ServicoAdministrativo | null>(null);
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState<Situacao>('todos');
  const [pagina, setPagina] = useState(1);
  const [alterando, setAlterando] = useState(false);
  const [incerto, setIncerto] = useState<Alteracao | null>(null);
  const enviando = useRef(false);
  const consulta = useRef<AbortController | null>(null);
  const { conferir, consultando, aviso } = useConferencia();

  const carregar = useCallback(async () => {
    consulta.current?.abort();
    const controller = new AbortController();
    consulta.current = controller;
    setCarregando(true);
    setErroLista('');
    try {
      const listar = gerencia ? listarServicosAdministrativos : listarServicos;
      const { data } = await listar(controller.signal);
      if (!controller.signal.aborted) setServicos(data);
    } catch (falha) {
      if (!controller.signal.aborted) setErroLista(mensagemErro(falha, 'Não foi possível carregar os serviços.'));
    } finally {
      if (!controller.signal.aborted) setCarregando(false);
    }
  }, [gerencia]);

  useEffect(() => {
    void carregar();
    return () => consulta.current?.abort();
  }, [carregar]);

  function confirmarServico(servico: ServicoAdministrativo, editando: boolean) {
    setSucesso(editando ? 'Serviço atualizado com sucesso.' : '');
    setCadastro(editando ? null : servico);
    setServicos(itens => itens && [...itens.filter(item => item.id !== servico.id), servico]);
    void carregar();
  }

  function confirmarAlteracao({ id, ativo }: Alteracao, atualizado?: ItemServico) {
    setServicos(itens => itens?.map(item => item.id === id ? atualizado ?? { ...item, ativo } : item) ?? null);
    setSucesso(ativo ? 'Serviço ativado.' : 'Serviço inativado.');
    void carregar();
  }

  async function alterarSituacao(servico: ItemServico) {
    if (!gerencia || enviando.current || carregando || incerto) return;
    const ativo = !servico.ativo;
    const mensagem = ativo
      ? 'Ativar este serviço? Ele voltará a aparecer na lista de serviços ativos.'
      : 'Inativar este serviço? Ele deixará de aparecer na lista de serviços ativos. O histórico será preservado.';
    if (!window.confirm(mensagem)) return;

    const alteracao = { id: servico.id, ativo };
    enviando.current = true;
    setAlterando(true);
    setErroAcao('');
    setSucesso('');
    setCadastro(null);
    try {
      if (ativo) {
        const { data } = await ativarServico(servico.id);
        confirmarAlteracao(alteracao, data);
      } else {
        await excluirServico(servico.id);
        confirmarAlteracao(alteracao);
      }
    } catch (falha) {
      if (escritaIncerta(falha)) setIncerto(alteracao);
      else setErroAcao(mensagemErro(falha, ativo ? 'Não foi possível ativar o serviço.' : 'Não foi possível inativar o serviço.'));
    } finally {
      enviando.current = false;
      setAlterando(false);
    }
  }

  function conferirAlteracao(alteracao: Alteracao) {
    void conferir(async () => (await consultarServico(alteracao.id)).data, atual => {
      if (atual.id !== alteracao.id || atual.ativo !== alteracao.ativo) return false;
      setIncerto(null);
      confirmarAlteracao(alteracao, atual);
      return true;
    });
  }

  const termo = normalizar(busca);
  const ativos = servicos?.filter(item => item.ativo).length;
  const indicadores = [
    { rotulo: 'Serviços cadastrados', icone: 'content_cut', valor: gerencia ? servicos?.length : undefined },
    { rotulo: 'Ativos', icone: 'check_circle', valor: ativos },
    { rotulo: 'Inativos', icone: 'visibility_off', valor: gerencia && servicos && ativos !== undefined ? servicos.length - ativos : undefined },
  ];
  const filtrados = (servicos ?? [])
    .filter(item => normalizar(item.nome).includes(termo) &&
      (situacao === 'todos' || item.ativo === (situacao === 'ativos')))
    .sort((a, b) => Number(b.ativo) - Number(a.ativo) || ordemNome.compare(a.nome, b.nome));
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / tamanhoPagina));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const inicio = (paginaAtual - 1) * tamanhoPagina;
  const visiveis = filtrados.slice(inicio, inicio + tamanhoPagina);
  const filtrando = Boolean(termo) || situacao !== 'todos';

  function limparFiltros() {
    setBusca('');
    setSituacao('todos');
    setPagina(1);
  }

  return (
    <section className="clientes-unidade clientes-pagina listagem-servicos" aria-labelledby="servicos-titulo">
      <header className="clientes-topo">
        <div>
          <h1 id="servicos-titulo">Serviços</h1>
          <p>Gerencie o catálogo de serviços da sua unidade.</p>
          {filial && <p className="clientes-unidade-ativa"><Icone nome="location_on" />{filial.nome}</p>}
        </div>
        <div className="clientes-topo-acoes">
          {permiteAlertas && filialId && <AlertasEstoque key={filialId} filialId={filialId} compacto />}
          {gerencia && <Link className="clientes-primario servicos-novo" to="/servicos/novo"><Icone nome="add" />Novo serviço</Link>}
        </div>
      </header>

      <dl className="listagem-indicadores">
        {indicadores.map(({ rotulo, icone, valor }) => (
          <div className="clientes-painel" key={rotulo}>
            <dt><Icone nome={icone} />{rotulo}</dt>
            <dd>{valor ?? <span aria-label="Indisponível">—</span>}</dd>
          </div>
        ))}
      </dl>

      {cadastro && <p className="servicos-retorno" role="status">
        Serviço cadastrado com sucesso.{' '}
        <Link className="servicos-link-insumos" to={'/servicos/' + cadastro.id + '/editar/insumos'}>Configurar insumos</Link>
      </p>}
      {sucesso && <p className="servicos-retorno" role="status">{sucesso}</p>}
      {erroAcao && <p className="servicos-retorno" role="alert">{erroAcao}</p>}
      {incerto && <div className="clientes-painel servicos-retorno">
        <p role="status">{incerto.ativo ? 'A ativação' : 'A inativação'} ainda não foi confirmada.</p>
        <button type="button" disabled={consultando} onClick={() => conferirAlteracao(incerto)}>
          {consultando ? 'Conferindo…' : 'Conferir situação'}
        </button>
        {aviso && <p role="status">{aviso}</p>}
      </div>}

      <section className="clientes-painel" aria-label="Catálogo de serviços">
        <div className="clientes-ferramentas">
          <label className="clientes-pesquisa">
            <Icone nome="search" />
            <input type="search" placeholder="Buscar serviço por nome" aria-label="Buscar serviço por nome" value={busca}
              onChange={e => { setBusca(e.target.value); setPagina(1); }} />
          </label>
          <div className="clientes-ferramentas-acoes servicos-filtros">
            <SeletorOpcoes rotulo="Situação" selecionado={situacao} compacto
              alterar={valor => { setSituacao(valor as Situacao); setPagina(1); }}
              opcoes={[
                { id: 'todos', nome: 'Todas as situações' },
                { id: 'ativos', nome: 'Ativos' },
                { id: 'inativos', nome: 'Inativos', desabilitada: !gerencia },
              ]} />
          </div>
        </div>

        {erroLista && <div className="servicos-retorno">
          <p role="alert">{erroLista}</p>
          <button type="button" onClick={() => void carregar()} disabled={carregando || alterando}>Atualizar serviços</button>
        </div>}
        {servicos === null && carregando && <div className="clientes-estado" role="status">Carregando serviços…</div>}
        {servicos !== null && !visiveis.length && <div className="clientes-estado">
          <span className="clientes-estado-icone"><Icone nome={filtrando ? 'search' : 'content_cut'} /></span>
          <p>{filtrando ? 'Nenhum serviço encontrado para os filtros selecionados.' :
            gerencia ? 'Nenhum serviço cadastrado.' : 'Nenhum serviço ativo disponível.'}</p>
          {filtrando && <button type="button" onClick={limparFiltros}>Limpar filtros</button>}
        </div>}
        {visiveis.length > 0 && <div className="servicos-tabela-scroll" role="region" aria-label="Tabela de serviços" tabIndex={0}>
          <table className="servicos-lista-tabela">
            <thead><tr>
              <th scope="col">Serviço</th><th scope="col">Preço</th><th scope="col">Duração</th>
              <th scope="col">Comissão padrão</th><th scope="col">Situação</th><th scope="col">Ações</th>
            </tr></thead>
            <tbody>{visiveis.map(item => {
              const acao = item.ativo ? 'Inativar' : 'Ativar';
              return <tr key={item.id}>
                <th scope="row"><span className="clientes-pessoa">
                  <span className="clientes-avatar"><Icone nome="content_cut" /></span><span>{item.nome}</span>
                </span></th>
                <td>{moeda.format(item.preco)}</td>
                <td>{item.tempo_estimado} min</td>
                <td>{gerencia && typeof item.comissao_padrao === 'number' && Number.isFinite(item.comissao_padrao)
                  ? percentual.format(item.comissao_padrao / 100) : <span aria-label="Indisponível">—</span>}</td>
                <td><span className="clientes-badge" data-vinculada={item.ativo}>{item.ativo ? 'Ativo' : 'Inativo'}</span></td>
                <td className="clientes-linha-acoes"><div>{gerencia ? <>
                  <Link className="servicos-editar" to={'/servicos/' + item.id + '/editar'}
                    aria-label={'Editar ' + item.nome} title="Editar"><Icone nome="edit" /></Link>
                  <button className="clientes-icone" type="button" title={acao} aria-label={acao + ' ' + item.nome}
                    disabled={alterando || carregando || Boolean(incerto)} onClick={() => void alterarSituacao(item)}>
                    <Icone nome={item.ativo ? 'visibility_off' : 'check_circle'} />
                  </button>
                </> : <span aria-label="Sem ações disponíveis">—</span>}</div></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
        {servicos !== null && <footer className="clientes-rodape servicos-paginacao">
          <span role="status">{alterando ? 'Atualizando situação…' : carregando ? 'Atualizando serviços…' :
            filtrados.length ? `Mostrando ${inicio + 1}–${inicio + visiveis.length} de ${filtrados.length}` : '0 serviços'}</span>
          {totalPaginas > 1 && <nav aria-label="Paginação dos serviços">
            <button className="clientes-icone" type="button" aria-label="Página anterior" disabled={paginaAtual === 1}
              onClick={() => setPagina(paginaAtual - 1)}><Icone nome="chevron_left" /></button>
            <span>Página {paginaAtual} de {totalPaginas}</span>
            <button className="clientes-icone" type="button" aria-label="Próxima página" disabled={paginaAtual === totalPaginas}
              onClick={() => setPagina(paginaAtual + 1)}><Icone nome="chevron_right" /></button>
          </nav>}
        </footer>}
      </section>
      <Outlet context={{ usuario, confirmarServico }} />
    </section>
  );
}
