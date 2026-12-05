import { useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import api from '../../services/api';
import { mensagemErro, escritaIncerta } from '../../services/erros';
import { useUsuario } from '../../services/usuario';
import type { UsuarioLogado } from '../../services/usuario';
import { useFilial } from '../../services/filialEstado';
import { csv, filtrar, indicadores, moeda, quantidade as formatarQuantidade, rotulos, situacao } from './estoqueUtils';
import type { Produto } from './estoqueUtils';
import { PaginacaoListagem } from '../../components/PaginacaoListagem';
import { AlertasEstoque } from '../../components/AlertasEstoque';
import { Icone } from '../../components/Icone';
import { SeletorOpcoes } from '../portal/SeletoresReagendamento';
import '../unidade/ListagemClientes.css';
import './Estoque.css';
import './EstoqueListagem.css';
import { camposInvalidosProduto, elegivelVitrine, FormularioProduto, ModalProduto, produtoAlterado } from './FormularioProduto';
import type { DadosProduto } from './FormularioProduto';
import { concluirCadastroItem, erroFormatoFotoProduto, fotoProdutoValida, hashFotoProduto, lerCadastroItem } from './CadastroItem';
import type { CadastroItem } from './CadastroItem';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';

type Movimento = { id: string; tipo: string; quantidade: string; saldo_apos: string; motivo: string; registrado_por: string; registrado_em: string };
export type AcoesEdicaoProduto = {
  usuario: UsuarioLogado;
  atualizarLista: () => Promise<void>;
  movimentar: (produto: Produto) => void;
};
type Pendente = { id: string; chave: string; dados: { tipo: string; quantidade: string; motivo: string } };
const vazio = (): DadosProduto => ({ nome: '', unidade: 'un', venda: true, consumo: false, custo: '0', preco_venda: '0', comissao_padrao: '0', estoque_minimo: '0', ativo: true });
const icone = (nome: string) => <span aria-hidden="true" className="material-symbols-outlined">{nome}</span>;
const tamanho = 10;

export function Estoque() {
  const navigate = useNavigate();
  const location = useLocation();
  const usuario = useUsuario(); const { filialId, filiais } = useFilial();
  const storage = `relaxabarber:estoque:${usuario.id}:${filialId}`;
  const storageCadastro = `${storage}:cadastro`;
  const permitido = ['admin', 'recepcao'].includes(usuario.perfil); const admin = usuario.perfil === 'admin';
  const [produtos, setProdutos] = useState<Produto[]>([]); const [selecionado, setSelecionado] = useState<Produto | null>(null);
  const [historico, setHistorico] = useState<Movimento[]>([]); const [carregando, setCarregando] = useState(true);
  const [listaConsultada, setListaConsultada] = useState(false);
  const storageEtapas = storageCadastro + ':etapas';
  const [recuperacaoCadastro] = useState(() => {
    try { return { registro: lerCadastroItem(storageEtapas), erro: false }; }
    catch { return { registro: null, erro: true }; }
  });
  const [etapas, setEtapas] = useState<CadastroItem | null>(recuperacaoCadastro.registro);
  const [form, setForm] = useState<DadosProduto>(() => etapas?.dados ?? vazio());
  const [quantidadeInicial, setQuantidadeInicial] = useState(etapas?.entrada?.quantidade ?? '');
  const [fotoInicial, setFotoInicial] = useState<File | null>(null);
  const [errosEtapas, setErrosEtapas] = useState<{ entrada?: string; foto?: string }>({});
  const [cadastro, setCadastro] = useState(() => {
    try { return etapas?.chave ?? localStorage.getItem(storageCadastro); } catch { return null; }
  });
  const [camposServidor, setCamposServidor] = useState<string[]>();
  const [formCongelado, setFormCongelado] = useState(!!etapas);
  const [erroLista, setErroLista] = useState('');
  const [atualizandoLista, setAtualizandoLista] = useState(false);
  const [movimentoRegistrado, setMovimentoRegistrado] = useState(false);
  const [modal, setModal] = useState<'produto' | 'movimento' | null>(null);
  const [tipo, setTipo] = useState<'entrada' | 'baixa' | 'ajuste'>('entrada');
  const [quantia, setQuantia] = useState(''); const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState(''); const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false);
  const [busca, setBusca] = useState(''); const [finalidade, setFinalidade] = useState('todos'); const [estado, setEstado] = useState('todos'); const [pagina, setPagina] = useState(1);
  const trava = useRef(false);
  const [recuperacao] = useState(() => { try { const texto = localStorage.getItem(storage); if (!texto) return { valor: null as Pendente | null, erro: false }; const valor = JSON.parse(texto) as Pendente; if (!valor.id || !valor.chave || !valor.dados?.tipo || !valor.dados?.quantidade || !valor.dados?.motivo) throw new Error(); return { valor, erro: false }; } catch { return { valor: null, erro: true }; } });
  const [pendente, setPendente] = useState<Pendente | null>(recuperacao.valor);
  const dados = useMemo(() => indicadores(produtos), [produtos]);
  const filtrados = useMemo(() => filtrar(produtos, busca, finalidade, estado), [produtos, busca, finalidade, estado]);
  const paginas = Math.max(1, Math.ceil(filtrados.length / tamanho)); const paginaAtual = Math.min(pagina, paginas); const visiveis = filtrados.slice((paginaAtual - 1) * tamanho, paginaAtual * tamanho);
  const bloqueado = ocupado || !!pendente || recuperacao.erro;
  async function carregar() { const r = await api.get<Produto[]>('/estoque/produtos'); setProdutos(r.data); setListaConsultada(true); return r.data; }
  async function atualizarLista() {
    setAtualizandoLista(true);
    setErroLista('');
    try { await carregar(); }
    catch { setErroLista('Não foi possível atualizar a lista do estoque.'); }
    finally { setAtualizandoLista(false); }
  }
  async function carregarHistorico(id: string) { const r = await api.get<Movimento[]>(`/estoque/produtos/${id}/movimentos`); setHistorico(r.data); }
  useEffect(() => {
    if (!permitido) return;
    const controller = new AbortController();
    api.get<Produto[]>('/estoque/produtos', { signal: controller.signal }).then(r => {
      if (controller.signal.aborted) return;
      setProdutos(r.data); setListaConsultada(true); setCarregando(false);
      const solicitado = new URLSearchParams(window.location.search).get('movimentar');
      const item = r.data.find(p => p.id === (recuperacao.valor?.id ?? solicitado));
      if (item) { setSelecionado(item); setModal('movimento'); if (!recuperacao.valor && solicitado) setTipo('ajuste'); api.get<Movimento[]>(`/estoque/produtos/${item.id}/movimentos`, { signal: controller.signal }).then(h => { if (!controller.signal.aborted) setHistorico(h.data); }).catch(e => { if (!controller.signal.aborted) setErro(mensagemErro(e, 'Erro ao carregar histórico')); }); }
    }).catch(e => { if (!controller.signal.aborted) { setCarregando(false); setErroLista(mensagemErro(e, 'Não foi possível carregar o estoque')); } });
    return () => controller.abort();
  }, [permitido, recuperacao.valor]);
  useEffect(() => {
    if (modal !== 'movimento') return;
    const fechar = (e: KeyboardEvent) => { if (e.key === 'Escape' && !ocupado) setModal(null); };
    document.addEventListener('keydown', fechar);
    return () => document.removeEventListener('keydown', fechar);
  }, [modal, ocupado]);
  function selecionarFotoInicial(arquivo: File | null) {
    if (arquivo && !fotoProdutoValida(arquivo)) { setErro(erroFormatoFotoProduto); return; }
    setErro('');
    setFotoInicial(arquivo);
  }

  async function salvar(somente?: 'entrada' | 'foto') {
    if (!admin || trava.current || bloqueado || recuperacaoCadastro.erro) return;
    trava.current = true;
    setOcupado(true); setErro(''); setAviso(''); setCamposServidor(undefined);
    const contexto = contextoAtual();
    const vigente = () => contextoValido(contexto);
    let houveConfirmacao = false;

    async function executar() {
      let anterior = localStorage.getItem(storageEtapas);
      const existente = lerCadastroItem(storageEtapas);
      const chaveLegada = localStorage.getItem(storageCadastro);
      if ((existente?.chave ?? chaveLegada) !== cadastro) {
        throw new Error('O cadastro pendente mudou. Reabra a página para consultar a operação atual.');
      }
      const persistir = (atual: CadastroItem) => {
        if (!vigente() || localStorage.getItem(storageEtapas) !== anterior) {
          throw new Error('O cadastro pendente mudou. Reabra a página para consultar a operação atual.');
        }
        const texto = JSON.stringify(atual);
        localStorage.setItem(storageEtapas, texto);
        anterior = texto;
        setEtapas(atual);
      };

      let registro = existente;
      if (!registro) {
        const foto = fotoInicial ? { chave: crypto.randomUUID(), tipo: fotoInicial.type, hash: await hashFotoProduto(fotoInicial) } : undefined;
        if (!vigente()) return;
        registro = {
          chave: cadastro ?? crypto.randomUUID(),
          dados: { ...form, preco_venda: form.venda ? form.preco_venda : null, visivel_vitrine: elegivelVitrine(form) && !!form.visivel_vitrine },
          entrada: Number(quantidadeInicial) > 0 ? { chave: crypto.randomUUID(), quantidade: quantidadeInicial, motivo: 'Estoque inicial no cadastro do item' } : undefined,
          foto,
        };
        persistir(registro);
        setCadastro(registro.chave);
        setFormCongelado(true);
      }

      let produto = registro.produto;
      if (!produto) {
        try {
          const resposta = await api.post<Produto>('/estoque/produtos', registro.dados, { headers: { 'Idempotency-Key': registro.chave } });
          if (!resposta.data?.id) throw new axios.AxiosError('Confirmação incompleta');
          if (!vigente()) return;
          produto = { id: resposta.data.id, nome: resposta.data.nome };
          registro = { ...registro, produto };
          persistir(registro);
        } catch (falha) {
          if (!vigente()) return;
          const incerto = escritaIncerta(falha) || !axios.isAxiosError(falha);
          if (!incerto && !existente && !chaveLegada && localStorage.getItem(storageEtapas) === anterior) {
            localStorage.removeItem(storageEtapas);
            setEtapas(null); setCadastro(null); setFormCongelado(false);
          }
          setCamposServidor(camposInvalidosProduto(falha));
          setErro(incerto ? 'O resultado do cadastro ainda não foi confirmado.' : mensagemErro(falha, 'O envio foi rejeitado. Confira os dados.'));
          return;
        }
      }
      houveConfirmacao = true;
      const resultado = await concluirCadastroItem({ ...registro, produto }, fotoInicial, persistir, vigente, somente);
      if (!vigente()) return;
      setErrosEtapas(anteriores => somente ? { ...anteriores, [somente]: resultado.erros[somente] } : resultado.erros);
      if ((resultado.registro.entrada && !resultado.registro.entrada.confirmada) || (resultado.registro.foto && !resultado.registro.foto.confirmada)) return;
      if (localStorage.getItem(storageCadastro) === registro.chave) localStorage.removeItem(storageCadastro);
      if (localStorage.getItem(storageEtapas) === anterior) localStorage.removeItem(storageEtapas);
      setEtapas(null); setCadastro(null); setFormCongelado(false);
      setModal(null); setForm(vazio()); setQuantidadeInicial(''); setFotoInicial(null);
      setAviso('Cadastro confirmado: ' + produto.nome + '.');
    }

    try {
      if (navigator.locks) await navigator.locks.request(storageEtapas, executar);
      else await executar();
    } catch (falha) {
      if (vigente()) setErro(mensagemErro(falha, falha instanceof Error ? falha.message : 'Não foi possível recuperar o cadastro.'));
    } finally {
      if (houveConfirmacao && vigente()) await atualizarLista();
      trava.current = false; setOcupado(false);
    }
  }
  async function encerrarRecuperacaoCadastro() {
    if (!etapas?.produto || trava.current || !window.confirm(
      'Encerrar a recuperação? O item continuará cadastrado. Uma solicitação sem confirmação pode ter sido aplicada. Confira o histórico e a foto antes de registrar outra operação.',
    )) return;
    const registro = etapas;
    trava.current = true;
    setOcupado(true);
    try {
      const encerrar = () => {
        if (localStorage.getItem(storageEtapas) !== JSON.stringify(registro)) {
          throw new Error('O cadastro pendente mudou. Reabra a página para consultar a operação atual.');
        }
        if (localStorage.getItem(storageCadastro) === registro.chave) localStorage.removeItem(storageCadastro);
        localStorage.removeItem(storageEtapas);
      };
      if (navigator.locks) await navigator.locks.request(storageEtapas, encerrar);
      else encerrar();
      setEtapas(null); setCadastro(null); setFormCongelado(false); setErrosEtapas({});
      setFotoInicial(null); setModal(null);
      setAviso('A recuperação foi encerrada. Confira o saldo e a foto do item cadastrado.');
      await atualizarLista();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível encerrar a recuperação.');
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }

  useEffect(() => {
    if (!movimentoRegistrado) return;
    const timeout = window.setTimeout(() => setMovimentoRegistrado(false), 10_000);
    return () => window.clearTimeout(timeout);
  }, [movimentoRegistrado]);

  async function enviarMovimento(p: Pendente) {
    if (trava.current || recuperacao.erro) return; trava.current = true; setOcupado(true); setErro(''); setAviso(''); setMovimentoRegistrado(false);
    try { localStorage.setItem(storage, JSON.stringify(p)); setPendente(p); } catch { setErro('Não foi possível guardar a operação; nenhum movimento foi enviado.'); trava.current = false; setOcupado(false); return; }
    let confirmado = false;
    try {
      await api.post(`/estoque/produtos/${p.id}/movimentos`, p.dados, { headers: { 'Idempotency-Key': p.chave } }); confirmado = true;
      localStorage.removeItem(storage); setPendente(null); setQuantia(''); setMotivo('');
      const atual = await carregar(); setSelecionado(atual.find(x => x.id === p.id) ?? null); await carregarHistorico(p.id); setMovimentoRegistrado(true);
    } catch (e) {
      if (!confirmado && !escritaIncerta(e)) { try { localStorage.removeItem(storage); setPendente(null); } catch { setErro('Não foi possível remover a operação pendente.'); return; } }
      setErro(confirmado ? 'Movimento confirmado, mas não foi possível atualizar os dados. Consulte o histórico.' : mensagemErro(e, 'Não foi possível movimentar o estoque') + (escritaIncerta(e) ? ' Recupere a operação antes de criar outra.' : ''));
    } finally { trava.current = false; setOcupado(false); }
  }
  function abrirProduto(p?: Produto) { if (p) { navigate(`/estoque/${p.id}/editar`); return; } setErro(''); setAviso(''); setCamposServidor(undefined); if (!cadastro) { setForm(vazio()); setQuantidadeInicial(''); setFotoInicial(null); } setModal('produto'); }
  function abrirMovimento(p: Produto) { setErro(''); setAviso(''); setSelecionado(p); setHistorico([]); setQuantia(''); setMotivo(''); setTipo('entrada'); setModal('movimento'); void carregarHistorico(p.id).catch(e => setErro(mensagemErro(e, 'Erro ao carregar histórico'))); }
  function exportar() { const url = URL.createObjectURL(new Blob([csv(produtos)], { type:'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href=url; a.download='estoque-filial.csv'; a.click(); URL.revokeObjectURL(url); }
  const filtrando = Boolean(busca || finalidade !== 'todos' || estado !== 'todos');
  function filtrarReposicao(situacao: string) {
    setBusca('');
    setFinalidade('todos');
    setEstado(situacao);
    setPagina(1);
  }
  if (!permitido) return <p role="alert">Sem permissão para consultar estoque.</p>;
  const notificacaoMovimento = movimentoRegistrado && (
    <div className="est-notificacao">
      <p role="status">{icone('check_circle')} Movimentação registrada.</p>
      <button type="button" aria-label="Fechar notificação" onClick={() => setMovimentoRegistrado(false)}>
        {icone('close')}
      </button>
    </div>
  );
  return <section className="estoque" aria-labelledby="estoque-titulo">
    {modal !== 'movimento' && notificacaoMovimento}
    {location.state?.edicaoConfirmada && <p role="status">{location.state.edicaoConfirmada}</p>}
    <div className="clientes-unidade clientes-pagina estoque-listagem">
      <header className="clientes-topo">
        <div>
          <h1 id="estoque-titulo">Estoque</h1>
          <p>Gerencie os produtos e insumos da sua unidade.</p>
          <p className="clientes-unidade-ativa"><Icone nome="location_on" />{filiais.find(f => f.id === filialId)?.nome}</p>
        </div>
        <div className="clientes-topo-acoes">
          {filialId && <AlertasEstoque filialId={filialId} compacto />}
          <button type="button" onClick={exportar} disabled={carregando}><Icone nome="download" />Exportar inventário</button>
          {admin && <button type="button" className="clientes-primario" onClick={() => abrirProduto()} disabled={bloqueado || recuperacaoCadastro.erro}><Icone nome="add" />{cadastro ? 'Recuperar cadastro' : 'Novo item'}</button>}
        </div>
      </header>
    {erro && modal !== 'produto' && <p className="est-mensagem erro" role="alert">{erro}</p>}{aviso && <p className="est-mensagem" role="status">{aviso}</p>}{recuperacao.erro && <p className="est-mensagem erro" role="alert">Não foi possível recuperar a operação pendente. Preserve os dados e procure o administrador.</p>}
    {erroLista && <p className="est-mensagem erro" role="alert">{erroLista} <button type="button" disabled={atualizandoLista} onClick={() => void atualizarLista()}>Atualizar lista</button></p>}
    {atualizandoLista && <p role="status">Atualizando lista do estoque…</p>}
    {pendente && <aside className="est-pendente" role="status"><strong>Movimentação aguardando confirmação</strong><p>Recupere a operação original antes de registrar outra.</p><button className="est-secundario" disabled={ocupado} onClick={() => void enviarMovimento(pendente)}>Recuperar operação</button></aside>}
      <dl className="listagem-indicadores" aria-label="Indicadores do estoque">
        <div className="clientes-painel"><dt><Icone nome="payments" />Valor em estoque</dt>
          <dd>{listaConsultada ? moeda(dados.valor) : '—'}</dd></div>
        <div className="clientes-painel"><dt><Icone nome="package" />Itens ativos</dt>
          <dd>{listaConsultada ? dados.ativos : '—'}</dd></div>
        {([
          ['baixo', 'Estoque baixo', dados.baixo, 'info'],
          ['esgotado', 'Itens esgotados', dados.esgotado, 'package'],
        ] as const).map(([valor, rotulo, total, simbolo]) => <div className="clientes-painel" key={valor}>
          <dt><Icone nome={simbolo} />{rotulo}
            <button type="button" className="estoque-filtrar-indicador" aria-label={'Filtrar por ' + rotulo.toLocaleLowerCase('pt-BR')}
              aria-pressed={estado === valor} disabled={!listaConsultada} onClick={() => filtrarReposicao(valor)} />
          </dt>
          <dd>{listaConsultada ? total : '—'}</dd>
        </div>)}
      </dl>
      <div className="clientes-painel">
        <div className="estoque-finalidades" role="group" aria-label="Finalidade dos itens">
          {([['todos', 'Todos os itens', dados.total], ['venda', 'Para venda', dados.venda], ['consumo', 'Uso interno', dados.consumo]] as const).map(([valor, label, total]) =>
            <button type="button" key={valor} aria-pressed={finalidade === valor} onClick={() => { setFinalidade(valor); setPagina(1); }}>
              {label}{listaConsultada && <span>{total}</span>}
            </button>)}
        </div>
        <div className="clientes-ferramentas">
          <div className="clientes-pesquisa">
            <Icone nome="search" />
            <input type="search" aria-label="Buscar por nome" placeholder="Buscar por nome..." value={busca} onChange={e => { setBusca(e.target.value); setPagina(1); }} />
          </div>
          <div className="clientes-ferramentas-acoes">
            {filtrando && <button type="button" className="estoque-limpar" onClick={() => filtrarReposicao('todos')}>Limpar filtros</button>}
            <SeletorOpcoes rotulo="Situação do estoque" selecionado={estado} alterar={valor => { setEstado(valor); setPagina(1); }} compacto
              opcoes={[{ id: 'todos', nome: 'Todas as situações' }, ...Object.entries(rotulos).map(([id, nome]) => ({ id, nome }))]} />
          </div>
        </div>
        <table className="clientes-tabela estoque-tabela">
          <thead><tr>{['Produto/Insumo', 'Finalidade', 'Estoque', 'Custo unitário', 'Preço de venda', 'Ações'].map(coluna =>
            <th key={coluna} scope="col">{coluna}</th>)}</tr></thead>
          <tbody>{visiveis.map(p => {
            const s = situacao(p);
            return <tr key={p.id}>
              <th scope="row">
                <div className="clientes-pessoa">
                  <span className="clientes-avatar"><Icone nome={p.consumo && !p.venda ? 'content_cut' : 'package'} /></span>
                  <div><strong>{p.nome}</strong><small className="estoque-metadado">{p.ativo ? 'Ativo' : 'Inativo'} · {p.unidade}</small></div>
                </div>
              </th>
              <td className="estoque-finalidade"><div className="estoque-tags">
                {p.venda && <span className="clientes-badge">Para venda</span>}
                {p.consumo && <span className="clientes-badge">Uso interno</span>}
              </div></td>
              <td className="estoque-quantidade">
                <div className="estoque-saldo"><strong>{formatarQuantidade(p.saldo)} {p.unidade}</strong>{p.ativo && <span className={'clientes-badge ' + s}>{rotulos[s]}</span>}</div>
                <small className="estoque-metadado">Mínimo: {formatarQuantidade(p.estoque_minimo)} {p.unidade}</small>
              </td>
              <td className="estoque-preco estoque-custo"><span>Custo unitário</span>{moeda(p.custo)}</td>
              <td className="estoque-preco estoque-venda"><span>Preço de venda</span>{p.preco_venda === null ? '—' : moeda(p.preco_venda)}</td>
              <td className="clientes-linha-acoes"><div>
                <button type="button" className="clientes-icone" title="Movimentar e ver histórico" aria-label={'Movimentar e ver histórico de ' + p.nome} onClick={() => abrirMovimento(p)} disabled={bloqueado}><Icone nome="swap_vert" /></button>
                {admin && <button type="button" className="clientes-icone" title="Editar" aria-label={'Editar ' + p.nome} onClick={() => abrirProduto(p)} disabled={bloqueado}><Icone nome="edit" /></button>}
              </div></td>
            </tr>;
          })}</tbody>
        </table>
        {carregando ? <div className="clientes-estado" role="status">Carregando estoque...</div> : listaConsultada && !filtrados.length && <div className="clientes-estado">Nenhum item encontrado para os filtros selecionados.</div>}
        <footer className="clientes-rodape listagem-paginacao">
          <span role="status">{filtrados.length ? `Mostrando ${(paginaAtual - 1) * tamanho + 1}–${(paginaAtual - 1) * tamanho + visiveis.length} de ${filtrados.length} itens` : listaConsultada && 'Nenhum item para exibir'}</span>
          {paginas > 1 && <PaginacaoListagem rotulo="Paginação do estoque"
            pagina={paginaAtual} total={paginas} mudar={setPagina} />}
        </footer>
      </div>
    </div>
    <Outlet context={{ usuario, atualizarLista, movimentar: p => { abrirMovimento(p); setTipo('ajuste'); } } satisfies AcoesEdicaoProduto} />
    {recuperacaoCadastro.erro && <p role="alert">Não foi possível ler o cadastro pendente. Preserve os dados deste navegador antes de continuar.</p>}
    {modal === 'produto' && etapas?.produto && <ModalProduto titulo="Cadastro confirmado" descricao={etapas.produto.nome}
      ocupado={ocupado} fechar={() => { if (!ocupado) setModal(null); }}>
      <div className="produto-aviso-carregamento">
        <p>O item já foi criado. Confira as etapas adicionais abaixo.</p>
        {erro && <p role="alert">{erro}</p>}
        {etapas.entrada && <section className="produto-mensagem">
          <strong>Entrada inicial · {formatarQuantidade(etapas.entrada.quantidade)} {form.unidade}</strong>
          {etapas.entrada.confirmada ? <p>Entrada confirmada.</p> : <>
            <p role={errosEtapas.entrada ? 'alert' : 'status'}>{errosEtapas.entrada ?? 'Entrada pendente.'}</p>
            <button type="button" disabled={bloqueado} onClick={() => void salvar('entrada')}>Repetir entrada</button>
          </>}
        </section>}
        {etapas.foto && <section className="produto-mensagem">
          <strong>Foto da vitrine</strong>
          {etapas.foto.confirmada ? <p>Envio confirmado.</p> : <>
            <p role={errosEtapas.foto ? 'alert' : 'status'}>{errosEtapas.foto ?? 'Envio pendente.'}</p>
            <label>Arquivo original <input type="file" accept="image/jpeg,image/png,image/webp" disabled={ocupado}
              onChange={e => selecionarFotoInicial(e.target.files?.[0] ?? null)} /></label>
            {fotoInicial && <small>{fotoInicial.name}</small>}
            <button type="button" disabled={bloqueado} onClick={() => void salvar('foto')}>{fotoInicial ? 'Repetir envio da foto' : 'Conferir envio da foto'}</button>
          </>}
        </section>}
      </div>
      <footer className="produto-rodape">
        <button type="button" disabled={ocupado} onClick={() => void encerrarRecuperacaoCadastro()}>Encerrar sem repetir</button>
        <button type="button" disabled={ocupado} onClick={() => setModal(null)}>Fechar</button>
      </footer>
    </ModalProduto>}
    {modal === 'produto' && !etapas?.produto && <FormularioProduto
      titulo={cadastro ? 'Recuperar cadastro' : 'Novo item'}
      descricao="Cadastre produtos para venda e insumos de uso interno."
      dados={form} alterar={valores => { setForm(atual => ({ ...atual, ...valores })); setCamposServidor(undefined); }} salvar={() => void salvar()}
      fechar={() => setModal(null)} ocupado={ocupado} bloquearCampos={ocupado || formCongelado}
      bloquearSalvar={bloqueado} rotuloSalvar={ocupado ? 'Confirmando…' : cadastro ? 'Confirmar cadastro' : 'Cadastrar item'}
      sujo={!cadastro && (produtoAlterado(form, vazio()) || Number(quantidadeInicial) !== 0 || !!fotoInicial)} camposServidor={camposServidor}
      quantidadeInicial={quantidadeInicial} alterarQuantidadeInicial={setQuantidadeInicial} arquivoFoto={fotoInicial} alterarFoto={selecionarFotoInicial}
      mensagem={<>{cadastro && <p className="produto-mensagem" role="status">Confirme a solicitação com a chave original. Se já foi concluída, o item original será exibido.</p>}
        {erro && <p className="produto-mensagem" role="alert">{erro}</p>}</>} />}
    {modal === 'movimento' && <div className="est-modal-fundo" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !ocupado) setModal(null); }}><section className="est-modal" role="dialog" aria-modal="true" aria-labelledby="est-modal-titulo">{notificacaoMovimento}<header><div><p className="est-eyebrow">ESTOQUE DA FILIAL</p><h2 id="est-modal-titulo">Movimentação e histórico</h2></div><button type="button" className="est-fechar" aria-label="Fechar" disabled={ocupado} onClick={() => setModal(null)}>{icone('close')}</button></header>{erro && <p className="est-mensagem erro" role="alert">{erro}</p>}
      {selecionado && <div className="est-form"><p><strong>{selecionado.nome}</strong> · Saldo atual: {formatarQuantidade(selecionado.saldo)} {selecionado.unidade}</p>{pendente ? <p>Recupere a operação pendente antes de continuar.</p> : selecionado.ativo && <form className="est-form" onSubmit={e => { e.preventDefault(); void enviarMovimento({id:selecionado.id,chave:crypto.randomUUID(),dados:{tipo,quantidade:quantia,motivo}}); }}><div className="est-form-grade"><label>Movimento<select value={tipo} onChange={e => setTipo(e.target.value as typeof tipo)}><option value="entrada">Entrada</option><option value="baixa">Baixa para consumo</option><option value="ajuste">Ajuste positivo ou negativo</option></select></label><label>Quantidade<input required type="number" step="0.001" value={quantia} onChange={e => setQuantia(e.target.value)} /></label></div><label>Motivo<input required maxLength={1000} value={motivo} onChange={e => setMotivo(e.target.value)} /></label><footer><button className="est-dourado" disabled={bloqueado}>Registrar movimento</button></footer></form>}<h3>Histórico de movimentações</h3>{historico.length ? <ul className="est-historico">{historico.map(m => <li key={m.id}><strong>{m.tipo} · {formatarQuantidade(m.quantidade)} {selecionado.unidade}</strong><span>{new Date(m.registrado_em).toLocaleString('pt-BR')} · saldo {formatarQuantidade(m.saldo_apos)} · responsável {m.registrado_por}</span><p>{m.motivo}</p></li>)}</ul> : <p>Nenhuma movimentação registrada.</p>}</div>}
    </section></div>}
  </section>;
}
