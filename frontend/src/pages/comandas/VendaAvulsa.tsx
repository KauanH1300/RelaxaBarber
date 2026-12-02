import { InclusaoProdutoDetalhe } from './InclusaoProdutoDetalhe';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import api from '../../services/api';
import { mensagemErro } from '../../services/erros';
import { useFilial } from '../../services/filialEstado';
import { useUsuario } from '../../services/usuario';
import { Icone } from '../../components/Icone';
import type { Comanda } from '../../services/comandas';
import { instanteRecife, moeda, statusComanda } from '../../services/comandas';
import type { ResumoFinanceiro } from '../../services/financeiro';
import { erroFinanceiro } from '../../services/financeiro';
import { FinanceiroComanda } from './FinanceiroComanda';
import { BeneficiosComanda } from './BeneficiosComanda';
import { CancelarComanda } from './CancelarComanda';
import { confirmacaoProduto, enviar, lerPendente, versaoProdutoDesatualizada } from '../../services/operacaoProduto';
import type { Operacao } from '../../services/operacaoProduto';
import type { CoincidenciaTelefone } from '../../services/clientes';
import { SeletorOpcoes } from '../portal/SeletoresReagendamento';
import { AcaoDetalhe, AcoesProdutoDetalhe, ListaItensDetalhe, RegistroHistorico } from './ComponentesComanda';
import { iniciaisAgenda } from '../../services/agenda';
import './VendaAvulsa.css';

type Produto = { id: string; nome: string; saldo: string; preco_venda: string | null; venda: boolean; ativo: boolean };
type HistoricoProduto = { item_id: string; produto_id: string; acao: string; quantidade: number; saldo: string; registrado_em?: string };
type LinhaVenda = { id: number; produto: Produto; quantidade: number; profissional: string };

function erroOperacao(erro: unknown, fallback: string): string {
  const codigo = (erro as { response?: { data?: { detail?: { codigo?: string } } } })?.response?.data?.detail?.codigo;
  return codigo ? erroFinanceiro(erro) : mensagemErro(erro, fallback);
}

export function AbrirVendaAvulsa({ aoAbrir }: { aoAbrir: (id: string) => void }) {
  const { filialId } = useFilial();
  const usuario = useUsuario();
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [erroCarga, setErroCarga] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [revisao, setRevisao] = useState(0);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [profissionais, setProfissionais] = useState<{ id: string; nome: string }[]>([]);
  const [busca, setBusca] = useState('');
  const [itens, setItens] = useState<LinhaVenda[]>([]);
  const [cliente, setCliente] = useState('');
  const [clientes, setClientes] = useState<CoincidenciaTelefone[] | null>(null);
  const [consultandoClientes, setConsultandoClientes] = useState(false);
  const [erroClientes, setErroClientes] = useState('');
  const proximaLinha = useRef(0);
  const storage = `relaxabarber:avulsa:abertura:${usuario.id}:${filialId}`;
  const [recuperacao, setRecuperacao] = useState(() => {
    try { return { pendente: lerPendente(storage), erro: '' }; }
    catch { return { pendente: null, erro: 'Operação pendente inválida. Preserve os dados e procure o administrador.' }; }
  });
  const trava = useRef(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const autorizado = ['admin', 'recepcao'].includes(usuario.perfil);
  const pendente = recuperacao.pendente;
  const recuperar = !!pendente;
  const produtosPorId = new Map(produtos.map(item => [item.id, item]));
  const quantidades = new Map<string, number>();
  for (const item of itens) quantidades.set(item.produto.id, (quantidades.get(item.produto.id) ?? 0) + item.quantidade);
  const quantidadeTotal = itens.reduce((soma, item) => soma + item.quantidade, 0);
  const preco = (item: LinhaVenda) => produtosPorId.get(item.produto.id)?.preco_venda ?? item.produto.preco_venda!;
  const subtotal = (item: LinhaVenda) => Math.round(Number(preco(item)) * 100) * item.quantidade;
  const total = itens.reduce((soma, item) => soma + subtotal(item), 0);
  const itensValidos = itens.length > 0 && itens.every(item => item.quantidade >= 1 && item.quantidade <= 999 &&
    Number.isInteger(item.quantidade) && (quantidades.get(item.produto.id) ?? 0) <= Number(produtosPorId.get(item.produto.id)?.saldo));
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  const encontrados = produtos.filter(item => item.nome.toLocaleLowerCase('pt-BR').includes(termo));
  useEffect(() => {
    if (!aberto) return;
    const modal = dialogo.current;
    modal?.showModal();
    return () => modal?.close();
  }, [aberto]);
  useEffect(() => {
    if (!autorizado || !aberto || !filialId || recuperar || recuperacao.erro) return;
    const controller = new AbortController();
    const params = { filial_id: filialId };
    Promise.all([
      api.get<Produto[]>('/estoque/produtos', { params, signal: controller.signal }),
      api.get<{ id: string; nome: string }[]>('/usuarios/barbeiros', { params, signal: controller.signal }),
    ]).then(([estoque, equipe]) => {
      if (controller.signal.aborted) return;
      setProdutos(estoque.data.filter(p => p.ativo && p.venda && p.preco_venda != null && Number(p.saldo) >= 1));
      setProfissionais(equipe.data);
    }).catch(e => {
      if (!controller.signal.aborted) setErroCarga(mensagemErro(e, 'Não foi possível consultar produtos e profissionais.'));
    }).finally(() => { if (!controller.signal.aborted) setCarregando(false); });
    return () => controller.abort();
  }, [aberto, autorizado, filialId, recuperacao.erro, recuperar, revisao]);

  if (!autorizado) return null;
  function carregar() { setErroCarga(''); setCarregando(true); setRevisao(n => n + 1); }
  function limpar() { setItens([]); setBusca(''); setCliente(''); setErroClientes(''); }
  function fechar() {
    if (trava.current) return;
    setAberto(false); setErro(''); limpar();
  }
  async function consultarClientes() {
    if (!filialId || consultandoClientes) return;
    const marca = contextoAtual();
    setConsultandoClientes(true); setErroClientes('');
    try {
      const { data } = await api.get<CoincidenciaTelefone[]>('/clientes/pesquisa', {
        params: { filial_id: filialId, somente_filial: true },
      });
      if (contextoValido(marca)) setClientes(data);
    } catch (e) {
      if (contextoValido(marca)) setErroClientes(mensagemErro(e, 'Não foi possível consultar os clientes.'));
    } finally { setConsultandoClientes(false); }
  }
  function adicionar(item: Produto) {
    if (ocupado || (quantidades.get(item.id) ?? 0) >= Number(item.saldo)) return;
    const id = ++proximaLinha.current;
    setItens(atuais => [...atuais, { id, produto: item, quantidade: 1, profissional: '' }]);
    setErro('');
  }
  function editarLinha(id: number, mudanca: Partial<Pick<LinhaVenda, 'quantidade' | 'profissional'>>) {
    setItens(atuais => atuais.map(item => item.id === id ? { ...item, ...mudanca } : item));
    setErro('');
  }
  async function confirmar(evento: FormEvent) {
    evento.preventDefault();
    if (!filialId || trava.current || recuperacao.erro || (!pendente && (!itensValidos || carregando || erroCarga))) return;
    const marca = contextoAtual();
    if (marca.filialId !== filialId) return;
    trava.current = true; setOcupado(true); setErro('');
    try {
      const op = lerPendente(storage) ?? { chave: crypto.randomUUID(), metodo: 'post' as const, caminho: '/comandas/avulsas',
        dados: { cliente_id: cliente || null, produtos: itens.map(item => ({
          produto_id: item.produto.id, quantidade: item.quantidade, profissional_id: item.profissional || null,
        })) } };
      const r = await enviar(storage, filialId, op);
      if (!contextoValido(marca)) return;
      if (!r.id) throw new Error('Resposta de abertura inválida.');
      setRecuperacao({ pendente: null, erro: '' });
      setAberto(false); limpar();
      aoAbrir(r.id);
    } catch (e) {
      if (!contextoValido(marca)) return;
      try {
        const operacao = lerPendente(storage);
        if (pendente && !operacao) carregar();
        setRecuperacao({ pendente: operacao, erro: '' });
      } catch { setRecuperacao({ pendente: null, erro: 'Operação pendente inválida. Preserve os dados e procure o administrador.' }); }
      setErro(erroOperacao(e, 'Não foi possível abrir a comanda.'));
    } finally { trava.current = false; setOcupado(false); }
  }
  return <>
    <button type="button" className="comandas-botao-dourado" disabled={!filialId || ocupado} onClick={() => {
      if (!pendente && !recuperacao.erro) carregar();
      setAberto(true);
    }}>{pendente ? 'Recuperar venda avulsa' : 'Nova venda avulsa'}</button>
    {aberto && <dialog ref={dialogo} className="avulsa-abertura" aria-labelledby="avulsa-abertura-titulo"
      onCancel={e => { e.preventDefault(); fechar(); }}>
      <form onSubmit={confirmar}>
        <header><div><h2 id="avulsa-abertura-titulo">Nova venda avulsa</h2><p>Monte a comanda com produtos do estoque da unidade.</p></div>
          <button type="button" aria-label="Fechar" disabled={ocupado} onClick={fechar}><Icone nome="close" /></button></header>
        <div className="avulsa-abertura-corpo">
          {erro && <p role="alert">{erro}</p>}
          {recuperacao.erro && <p role="alert">{recuperacao.erro}</p>}
          {pendente ? <p role="status">Uma operação aguarda confirmação. Recupere a venda antes de iniciar outra.</p> : !recuperacao.erro && <>
            <fieldset disabled={ocupado} className="avulsa-abertura-conteudo">
              <section className="avulsa-abertura-cliente" aria-label="Cliente da venda">
                <div>{clientes ? <SeletorOpcoes rotulo="Cliente opcional" selecionado={cliente} painelFixo desabilitado={ocupado}
                  opcoes={[{ id: '', nome: 'Consumidor final' }, ...clientes.map(item => ({ id: item.id, nome: `${item.nome} · ${item.telefone}` }))]}
                  alterar={setCliente} /> : <><small>Cliente opcional</small><strong>Consumidor final</strong></>}</div>
                {!clientes && <button type="button" disabled={consultandoClientes} onClick={() => void consultarClientes()}>
                  {consultandoClientes ? 'Consultando…' : 'Identificar cliente'}</button>}
                {erroClientes && <p role="alert">{erroClientes}</p>}
              </section>
              <div className="avulsa-abertura-colunas">
                <section className="avulsa-abertura-secao" aria-labelledby="avulsa-catalogo">
                  <div className="avulsa-abertura-secao-titulo"><h3 id="avulsa-catalogo">Produtos disponíveis</h3>
                    <button type="button" disabled={carregando} onClick={carregar}>Atualizar estoque</button></div>
                  <label>Buscar produto<input type="search" placeholder="Nome do produto" value={busca} onChange={e => setBusca(e.target.value)} /></label>
                  {carregando ? <p role="status">Consultando produtos…</p> : erroCarga ? <p role="alert">{erroCarga}</p> :
                    !encontrados.length ? <p>{termo ? 'Nenhum produto encontrado.' : 'Nenhum produto disponível para venda.'}</p> :
                    <ul className="avulsa-catalogo-lista">{encontrados.map(item => {
                      const restante = Math.max(0, Math.floor(Number(item.saldo)) - (quantidades.get(item.id) ?? 0));
                      return <li key={item.id}><div><strong>{item.nome}</strong><small>{moeda(item.preco_venda!)} / un. · {restante} disponíveis</small></div>
                        <button type="button" aria-label={`Adicionar ${item.nome}`} disabled={restante <= 0} onClick={() => adicionar(item)}><Icone nome="add" /></button></li>;
                    })}</ul>}
                </section>
                <section className="avulsa-abertura-secao" aria-labelledby="avulsa-itens">
                  <h3 id="avulsa-itens">Itens da comanda</h3>
                  {!itens.length && <p className="avulsa-carrinho-vazio">Adicione produtos para montar a comanda.</p>}
                  <ul className="avulsa-carrinho-lista">{itens.map(item => {
                    const estoque = produtosPorId.get(item.produto.id);
                    const limite = Math.min(999, Math.floor(Number(estoque?.saldo ?? 0)) - (quantidades.get(item.produto.id) ?? 0) + item.quantidade);
                    return <li key={item.id}>
                      <div className="avulsa-carrinho-titulo"><div><strong>{item.produto.nome}</strong><small>{moeda(preco(item))} / un.</small></div>
                        <strong>{moeda(String(subtotal(item) / 100))}</strong>
                        <button type="button" aria-label={`Remover ${item.produto.nome}`} onClick={() => setItens(atuais => atuais.filter(linha => linha.id !== item.id))}><Icone nome="close" /></button></div>
                      <div className="avulsa-carrinho-campos">
                        <label>Quantidade<input type="number" min="1" max={Math.max(1, limite)} required
                          value={item.quantidade || ''} onChange={e => editarLinha(item.id, { quantidade: Number(e.target.value) })} /></label>
                        <SeletorOpcoes rotulo="Profissional para comissão" selecionado={item.profissional} painelFixo desabilitado={ocupado}
                          opcoes={[{ id: '', nome: 'Sem comissão' }, ...profissionais]}
                          alterar={id => editarLinha(item.id, { profissional: id })} />
                      </div>
                      {!carregando && (!estoque || item.quantidade > limite) && <p role="alert">Estoque insuficiente para a quantidade selecionada.</p>}
                    </li>;
                  })}</ul>
                </section>
              </div>
            </fieldset>
          </>}
        </div>
        <footer>
          {!pendente && <div className="avulsa-abertura-total" aria-live="polite"><span>{quantidadeTotal} {quantidadeTotal === 1 ? 'item' : 'itens'} · Total</span>
            <strong>{moeda(String(total / 100))}</strong><small>O pagamento é registrado nos detalhes da comanda.</small></div>}
          <div className="avulsa-abertura-botoes"><button type="button" disabled={ocupado} onClick={fechar}>Cancelar</button>
            <button type="submit" className="comandas-botao-dourado" disabled={ocupado || !!recuperacao.erro || (!pendente && (!itensValidos || carregando || !!erroCarga))}>
              {ocupado ? 'Abrindo…' : pendente ? 'Recuperar comanda' : 'Abrir comanda'}
            </button></div>
        </footer>
      </form>
    </dialog>}
  </>;
}

function ClienteVendaAvulsa({ comanda, permitido, aoAtualizar }: {
  comanda: Comanda; permitido: boolean; aoAtualizar: () => void;
}) {
  const [editando, setEditando] = useState(false);
  const [clientes, setClientes] = useState<CoincidenciaTelefone[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [selecionado, setSelecionado] = useState('');
  const [erro, setErro] = useState('');
  const [status, setStatus] = useState('');
  const trava = useRef(false);
  const anterior = useRef<string | null>(null);
  const cliente = comanda.cliente;
  const clienteId = cliente?.id;
  const [contato, setContato] = useState<CoincidenciaTelefone | null>(null);

  useEffect(() => {
    if (!clienteId) return;
    const controller = new AbortController();
    api.get<CoincidenciaTelefone>(`/clientes/${clienteId}`, {
      params: { filial_id: comanda.filial_id }, signal: controller.signal,
    }).then(({ data }) => { if (!controller.signal.aborted) setContato(data); }).catch(() => {});
    return () => controller.abort();
  }, [clienteId, comanda.filial_id]);

  async function editar() {
    if (!permitido || carregando || trava.current) return;
    const marca = contextoAtual();
    anterior.current = cliente?.id ?? null;
    setSelecionado(''); setErro(''); setStatus(''); setEditando(true); setCarregando(true);
    try {
      const { data } = await api.get<CoincidenciaTelefone[]>('/clientes/pesquisa', {
        params: { filial_id: comanda.filial_id, somente_filial: true },
      });
      if (contextoValido(marca)) setClientes(data);
    } catch (e) {
      if (contextoValido(marca)) setErro(mensagemErro(e, 'Não foi possível consultar os clientes da filial.'));
    } finally { setCarregando(false); }
  }

  async function salvar(id: string | null, esperado: string | null) {
    if (!permitido || trava.current) return;
    const marca = contextoAtual();
    if (marca.filialId !== comanda.filial_id) return;
    trava.current = true; setSalvando(true); setErro(''); setStatus('');
    try {
      await api.patch(`/comandas/avulsas/${comanda.id}/cliente`, {
        cliente_id: id, cliente_anterior_id: esperado,
      }, { params: { filial_id: comanda.filial_id } });
      if (!contextoValido(marca)) return;
      setEditando(false); setStatus(id ? 'Cliente atualizado.' : 'Vinculação removida.');
      aoAtualizar();
    } catch (e) {
      if (!contextoValido(marca)) return;
      const resposta = (e as { response?: { status: number } })?.response;
      if (resposta?.status === 409) {
        setEditando(false);
        setErro('A venda foi alterada ou já tem pagamentos. Confira os dados atualizados antes de tentar novamente.');
        aoAtualizar();
      } else setErro(mensagemErro(e, 'Não foi possível atualizar o cliente da venda.'));
    } finally { trava.current = false; setSalvando(false); }
  }

  return <section className="avulsa-cliente" aria-label="Cliente da venda">
    <div className="pdv-cliente-identidade"><span className="comanda-avatar" aria-hidden="true">{cliente ? iniciaisAgenda(cliente.nome) : <Icone nome="person" />}</span>
      <div><small>Cliente</small><strong>{cliente?.nome ?? 'Consumidor final'}</strong>
        {contato && contato.id === clienteId && <span>{contato.telefone}</span>}</div></div>
    {permitido && !editando && <div className="avulsa-cliente-acoes">
      <button type="button" disabled={salvando} onClick={() => void editar()}>{cliente ? 'Alterar cliente' : 'Identificar cliente'}</button>
      {cliente && <details className="pdv-menu-item"><summary aria-label="Mais ações do cliente">⋯</summary>
        <div><button type="button" disabled={salvando} onClick={() => void salvar(null, cliente.id)}>Remover vínculo</button></div>
      </details>}
    </div>}
    {editando && permitido && <form onSubmit={e => { e.preventDefault(); if (selecionado) void salvar(selecionado, anterior.current); }}>
      <SeletorOpcoes rotulo="Cliente da filial" selecionado={selecionado} painelFixo desabilitado={salvando || carregando}
        opcoes={[{ id: '', nome: carregando ? 'Consultando clientes…' : 'Selecione um cliente' },
          ...(clientes ?? []).map(item => ({ id: item.id, nome: `${item.nome} · ${item.telefone}` }))]}
        alterar={setSelecionado} />
      <div className="avulsa-cliente-acoes">
        <button type="button" disabled={salvando} onClick={() => { setEditando(false); setErro(''); }}>Cancelar</button>
        <button type="submit" disabled={!selecionado || selecionado === cliente?.id || salvando || carregando}>Salvar cliente</button>
      </div>
    </form>}
    {erro && <p role="alert">{erro}</p>}
    {status && <p role="status">{status}</p>}
  </section>;
}

export function VendaAvulsaDetalhe({ comanda, aoAtualizar }: { comanda: Comanda; aoAtualizar: () => void }) {
  const usuario = useUsuario();
  const [produtos, setProdutos] = useState<Produto[]>([]); const [resumo, setResumo] = useState<ResumoFinanceiro | null>(null);
  const [historico, setHistorico] = useState<HistoricoProduto[]>([]);
  const [produto, setProduto] = useState(''); const [quantidade, setQuantidade] = useState(1);
  const [profissional, setProfissional] = useState(''); const [profissionais, setProfissionais] = useState<{ id: string; nome: string }[]>([]);
  const [revisao, setRevisao] = useState(0); const [ocupado, setOcupado] = useState(false); const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [inclusaoAberta, setInclusaoAberta] = useState(false);
  const trava = useRef(false);
  const [financeiroBloqueado, setFinanceiroBloqueado] = useState(false); const [beneficioBloqueado, setBeneficioBloqueado] = useState(false); const [cancelamentoBloqueado, setCancelamentoBloqueado] = useState(false);
  const storage = `relaxabarber:avulsa:itens:${usuario.id}:${comanda.filial_id}:${comanda.id}`;
  const [recuperacao] = useState(() => { try { return { pendente: lerPendente(storage), erro: '' }; } catch { return { pendente: null, erro: 'Operação pendente inválida. Preserve os dados e procure o administrador.' }; } });
  const [pendente, setPendente] = useState<Operacao | null>(recuperacao.pendente);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api.get<Produto[]>('/estoque/produtos', { params: { filial_id: comanda.filial_id }, signal: controller.signal }),
      api.get<ResumoFinanceiro>(`/comandas/${comanda.id}/financeiro`, { params: { filial_id: comanda.filial_id }, signal: controller.signal }),
      api.get<HistoricoProduto[]>(`/comandas/${comanda.id}/produtos/historico`, { params: { filial_id: comanda.filial_id }, signal: controller.signal }),
      api.get<{ id: string; nome: string }[]>('/usuarios/barbeiros', { params: { filial_id: comanda.filial_id }, signal: controller.signal }),
    ]).then(([estoque, financeiro, operacoes, equipe]) => { if (!controller.signal.aborted) { setProdutos(estoque.data.filter(p => p.ativo && p.venda)); setResumo(financeiro.data); setHistorico(operacoes.data); setProfissionais(equipe.data); } })
      .catch((e: unknown) => { if (!controller.signal.aborted) { setResumo(null); setErro(mensagemErro(e, 'Não foi possível consultar estoque e financeiro.')); } });
    return () => controller.abort();
  }, [comanda.id, comanda.filial_id, revisao]);
  const historicoFinanceiro = !!resumo && (resumo.historico.pagamentos.length > 0 || resumo.historico.estornos.length > 0);
  const bloqueado = ocupado || !!pendente || !!recuperacao.erro || financeiroBloqueado || beneficioBloqueado || cancelamentoBloqueado || !resumo || resumo.situacao !== 'aberto' || comanda.status !== 'aberta' || historicoFinanceiro;
  const gestor = ['admin', 'recepcao'].includes(usuario.perfil);
  function atualizar() { setResumo(null); setRevisao(n => n + 1); aoAtualizar(); }
  async function executar(op: Operacao) {
    if (trava.current) return;
    trava.current = true; setOcupado(true); setErro(''); setSucesso('');
    try { await enviar(storage, comanda.filial_id, op); setPendente(null); setSucesso(confirmacaoProduto(op.metodo)); atualizar(); }
    catch (e) {
      try { setPendente(lerPendente(storage)); } catch { setErro('Operação pendente inválida. Procure o administrador.'); return; }
      setErro(erroOperacao(e, 'Não foi possível concluir a alteração do produto.'));
      if (versaoProdutoDesatualizada(e)) atualizar();
    }
    finally { trava.current = false; setOcupado(false); }
  }
  function nova(metodo: Operacao['metodo'], caminho: string, dados?: unknown) {
    if (bloqueado || !gestor) return;
    void executar({ chave: crypto.randomUUID(), metodo, caminho, versao: comanda.versao_itens, ...(dados === undefined ? {} : { dados }) });
  }
  return <div className="avulsa-detalhe comanda-detalhe-layout"><section className="avulsa-painel comanda-detalhe-operacional">
    {ocupado && <p role="status">Confirmando alteração de produto…</p>}{sucesso && <p role="status">{sucesso}</p>}
    <section className="pdv-identificacao" aria-label="Identificação da comanda">
      <ClienteVendaAvulsa comanda={comanda} permitido={gestor && comanda.status === 'aberta' && !!resumo && !historicoFinanceiro}
        aoAtualizar={atualizar} />
      <dl className="comanda-detalhe-dados">
        <div><dt>Filial</dt><dd>{comanda.filial.nome}</dd></div>
        {comanda.data_abertura && <div><dt>Abertura</dt><dd>{instanteRecife(comanda.data_abertura)}</dd></div>}
      </dl>
    </section>
    {(erro || recuperacao.erro) && <p role="alert">{erro || recuperacao.erro}</p>}{historicoFinanceiro && <p>Itens bloqueados após pagamento. Estorno financeiro não devolve estoque.</p>}
    {pendente && <aside role="status"><p>Há uma operação aguardando confirmação. Recupere-a antes de continuar.</p><button disabled={ocupado} onClick={() => void executar(pendente)}>Recuperar operação</button></aside>}
    <ListaItensDetalhe comanda={comanda}
      adicionar={gestor && <button type="button" aria-expanded={inclusaoAberta} disabled={bloqueado}
        onClick={() => setInclusaoAberta(aberta => !aberta)}>{inclusaoAberta ? 'Fechar inclusão' : 'Adicionar produto'}</button>}
      inclusao={gestor && inclusaoAberta && <InclusaoProdutoDetalhe produtos={produtos} profissionais={profissionais}
        produto={produto} quantidade={quantidade} profissional={profissional} bloqueado={bloqueado}
        selecionarProduto={setProduto} atualizarQuantidade={setQuantidade} selecionarProfissional={setProfissional}
        aoCancelar={() => setInclusaoAberta(false)}
        aoAdicionar={() => nova('post', `/comandas/${comanda.id}/produtos`, { produto_id: produto, quantidade, profissional_id: profissional || null })} />}
      acoes={item => gestor && <AcoesProdutoDetalhe item={item} bloqueado={bloqueado}
        ajustar={quantidade => nova('put', `/comandas/${comanda.id}/produtos/${item.id}`, { quantidade })}
        remover={() => nova('delete', `/comandas/${comanda.id}/produtos/${item.id}`)} />} />
    <RegistroHistorico><details><summary>Histórico de produtos</summary>{historico.length ? <ol>{historico.map((h, i) => <li key={`${h.item_id}-${i}`}>{h.registrado_em ?? 'Registrado'} · {h.acao} · quantidade {h.quantidade} · saldo {h.saldo}</li>)}</ol> : <p>Nenhuma alteração registrada.</p>}</details></RegistroHistorico>
    <AcaoDetalhe titulo="Descontos e cortesias">
      <BeneficiosComanda comanda={comanda} bloqueado={ocupado || !!pendente || !!recuperacao.erro || financeiroBloqueado || cancelamentoBloqueado} aoBloqueio={setBeneficioBloqueado} aoAtualizar={atualizar} />
    </AcaoDetalhe>
    <RegistroHistorico><details className="comanda-pdv-secao"><summary>Histórico e identificação</summary><dl className="comanda-auditoria">
      <dt>Comanda</dt><dd>{comanda.id}</dd><dt>Estado operacional</dt><dd>{statusComanda[comanda.status]}</dd>
    </dl></details></RegistroHistorico>
    <AcaoDetalhe titulo="Cancelamento" destrutiva>
      <CancelarComanda comanda={comanda} bloqueado={ocupado || !!pendente || !!recuperacao.erro || financeiroBloqueado || beneficioBloqueado || historicoFinanceiro || !resumo} aoBloqueio={setCancelamentoBloqueado} aoAtualizar={atualizar} />
    </AcaoDetalhe>
    </section><FinanceiroComanda comanda={comanda} bloqueioExterno={ocupado || !!pendente || !!recuperacao.erro || beneficioBloqueado || cancelamentoBloqueado} aoBloqueio={setFinanceiroBloqueado} aoConfirmar={atualizar} />
  </div>;
}
