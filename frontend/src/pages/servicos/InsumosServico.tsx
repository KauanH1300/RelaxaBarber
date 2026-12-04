import { useEffect, useRef, useState } from 'react';
import { Icone } from '../../components/Icone';
import { ClienteOverlay } from '../unidade/ClienteOverlay';
import { quantidade } from '../estoque/estoqueUtils';
import type { Produto } from '../estoque/estoqueUtils';
import './InsumosServico.css';
import api from '../../services/api';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import { mensagemErro, escritaIncerta } from '../../services/erros';
import { useConferencia } from '../../services/useConferencia';
import { lerVersao, versaoDesatualizada } from '../../services/precondicao';
import { CompararEdicao } from '../../components/CompararEdicao';
import { useFilial } from '../../services/filialEstado';

interface Insumo { produto_id: string; quantidade: string }

const limiteQuantidade = '99999999999.999';

function quantidadeValida(valor: string) {
  return /^(?:\d{1,11}(?:\.\d{0,3})?|\.\d{1,3})$/.test(valor)
    && Number(valor) > 0 && Number(valor) <= Number(limiteQuantidade);
}

function normalizarBusca(valor: string) {
  return valor.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu, '');
}

interface ModalProps { servicoId: string; nomeServico: string; fechar: () => void }

export function InsumosServico(props: ModalProps) {
  const { filialId, filiais } = useFilial();
  const filial = filiais.find(item => item.id === filialId);
  return filialId && <Editor key={filialId} {...props} filialId={filialId} nomeFilial={filial?.nome ?? ''} />;
}

function Editor({ servicoId, nomeServico, filialId, nomeFilial, fechar }: ModalProps & { filialId: string; nomeFilial: string }) {
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [itens, setItens] = useState<Insumo[] | null>(null);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [produto, setProduto] = useState('');
  const [busca, setBusca] = useState('');
  const [consumo, setConsumo] = useState('1');
  const [editando, setEditando] = useState<string | null>(null);
  const trava = useRef(false);
  const [incerto, setIncerto] = useState(false);
  const [conflito, setConflito] = useState(false);
  const [versao, setVersao] = useState('');
  const [revisao, setRevisao] = useState<{ itens: Insumo[]; versao: string } | null>(null);
  const { conferir, consultando, aviso } = useConferencia();
  const url = `/servicos/${servicoId}/insumos`;
  useEffect(() => {
    const controller = new AbortController();
    const config = { params: { filial_id: filialId }, signal: controller.signal };
    Promise.all([api.get<Produto[]>('/estoque/produtos', config), api.get<Insumo[]>(url, config)])
      .then(([estoque, insumos]) => {
        if (!controller.signal.aborted) {
          setVersao(lerVersao(insumos.headers)); setProdutos(estoque.data); setItens(insumos.data); setErro('');
        }
      })
      .catch(falha => { if (!controller.signal.aborted) setErro(mensagemErro(falha, 'Não foi possível carregar os insumos.')); });
    return () => controller.abort();
  }, [url, filialId, tentativa]);

  const invalidos = itens?.filter(item => !quantidadeValida(item.quantidade)) ?? [];
  const bloqueado = salvando || incerto || conflito;
  const podeSalvar = !!itens && !!versao && !bloqueado && !invalidos.length;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (trava.current || !podeSalvar || !itens) return;
    const contexto = contextoAtual();
    trava.current = true; setSalvando(true); setErro(''); setSucesso('');
    try {
      const { data, headers } = await api.put<Insumo[]>(url, itens, { params: { filial_id: filialId }, headers: { 'If-Match': versao } });
      if (contextoValido(contexto)) {
        setItens(data); setEditando(null); setSucesso('Insumos salvos.');
        try { setVersao(lerVersao(headers)); } catch { setConflito(true); }
      }
    } catch (falha) {
      if (contextoValido(contexto)) {
        if (versaoDesatualizada(falha)) setConflito(true);
        else if (escritaIncerta(falha)) setIncerto(true);
        else setErro(mensagemErro(falha, 'Não foi possível salvar os insumos.'));
      }
    } finally {
      trava.current = false; setSalvando(false);
    }
  }

  const termo = normalizarBusca(busca);
  const disponiveis = produtos.filter(p => p.ativo && p.consumo && !itens?.some(i => i.produto_id === p.id));
  const encontrados = disponiveis.filter(item => normalizarBusca(item.nome).includes(termo));
  const selecionado = encontrados.find(item => item.id === produto);
  const podeAdicionar = !!selecionado && !!itens && itens.length < 100 && quantidadeValida(consumo);

  function fecharModal() {
    if (!trava.current && !consultando) fechar();
  }

  function adicionar() {
    if (!podeAdicionar || !selecionado || bloqueado) return;
    setItens(atuais => !atuais || atuais.length >= 100 || atuais.some(item => item.produto_id === selecionado.id)
      ? atuais : [...atuais, { produto_id: selecionado.id, quantidade: consumo }]);
    setProduto('');
    setBusca('');
    setConsumo('1');
  }

  return <ClienteOverlay aninhado rotulo="Configurar insumos" fechar={fecharModal}>
    <form className="novo-servico-form servicos-modal-insumos" aria-label="Insumos do serviço" onSubmit={salvar} noValidate>
      <header className="cliente-modal-cabecalho novo-servico-cabecalho">
        <div>
          <h2>Configurar insumos</h2>
          {(nomeServico || nomeFilial) && <p className="insumos-contexto">
            {nomeServico && <strong>{nomeServico}</strong>}
            {nomeFilial && <span><Icone nome="location_on" />{nomeFilial}</span>}
          </p>}
        </div>
        <button className="novo-servico-fechar" type="button" aria-label="Fechar" onClick={fecharModal}
          disabled={salvando || consultando}><Icone nome="close" /></button>
      </header>
      <div className="novo-servico-conteudo">
        {erro && <p className="novo-servico-erro" role="alert">{erro}</p>}
        {sucesso && <p role="status">{sucesso}</p>}
        {conflito && <div className="novo-servico-recuperar insumos-comparacao"><p role="alert">A configuração precisa ser comparada com o estado atual antes de salvar.</p>
          <button type="button" disabled={consultando} onClick={() => void conferir(
            () => api.get<Insumo[]>(url, { params: { filial_id: filialId } }), resposta => {
              setRevisao({ itens: resposta.data, versao: lerVersao(resposta.headers) }); return true;
            })}>{consultando ? 'Consultando…' : 'Comparar insumos atuais'}</button>
          {revisao && <CompararEdicao linhas={[...new Set([...revisao.itens, ...(itens ?? [])].map(i => i.produto_id))].map(id => ({
            id, campo: produtos.find(p => p.id === id)?.nome ?? id,
            atual: revisao.itens.find(i => i.produto_id === id)?.quantidade ?? 'Sem insumo',
            rascunho: itens?.find(i => i.produto_id === id)?.quantidade ?? 'Sem insumo',
          }))} confirmar={() => { setVersao(revisao.versao); setRevisao(null); setConflito(false); }} />}
          {aviso && <p role="status">{aviso}</p>}</div>}
        {incerto && <div className="novo-servico-recuperar"><p role="status">Resultado incerto. Compare com os insumos registrados antes de continuar.</p>
          <button type="button" disabled={consultando} onClick={() => void conferir(
            () => api.get<Insumo[]>(url, { params: { filial_id: filialId } }), resposta => {
              const atuais = resposta.data;
              if (!itens || atuais.length !== itens.length || !itens.every(i => atuais.some(a =>
                a.produto_id === i.produto_id && Number(a.quantidade) === Number(i.quantidade)))) return false;
              setVersao(lerVersao(resposta.headers)); setItens(atuais); setIncerto(false); setSucesso('Os insumos registrados correspondem aos dados enviados.'); return true;
            })}>{consultando ? 'Conferindo…' : 'Conferir insumos'}</button>{aviso && <p role="status">{aviso}</p>}</div>}
        {!itens ? erro
          ? <button className="insumos-recarregar" type="button" onClick={() => { setErro(''); setTentativa(n => n + 1); }}>Tentar novamente</button>
          : <p role="status">Carregando insumos…</p>
          : <fieldset className="insumos-campos" disabled={bloqueado}>
            <section className="novo-servico-secao" aria-labelledby="insumos-adicionar-titulo">
              <h3 id="insumos-adicionar-titulo">Vincular insumo</h3>
              <label>Buscar insumo de uso interno
                <input type="search" value={busca} placeholder="Buscar por nome"
                  onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}
                  onChange={e => { setBusca(e.target.value); setProduto(''); }} />
              </label>
              <div className="insumos-adicionar">
                <label>Insumo
                  <select value={produto} onChange={e => setProduto(e.target.value)} disabled={!encontrados.length}>
                    <option value="">Selecione um insumo</option>
                    {encontrados.map(item => <option key={item.id} value={item.id}>{item.nome} ({item.unidade})</option>)}
                  </select>
                </label>
                <label>Quantidade {selecionado && '(' + selecionado.unidade + ')'}
                  <input type="number" name="consumo" min="0.001" max={limiteQuantidade} step="0.001"
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); adicionar(); } }}
                    value={consumo} onChange={e => setConsumo(e.target.value)} disabled={!selecionado} />
                </label>
                <button type="button" disabled={!podeAdicionar} onClick={adicionar}><Icone nome="add" />Adicionar insumo</button>
              </div>
              {!encontrados.length && <p className="insumos-nota" role="status">
                {termo ? 'Nenhum insumo encontrado para esta busca.' : 'Nenhum insumo de uso interno disponível para vincular.'}
              </p>}
              {selecionado && !quantidadeValida(consumo) && <p className="novo-servico-erro" role="status">
                Informe uma quantidade positiva com até três casas decimais.
              </p>}
              {itens.length >= 100 && <p className="insumos-nota" role="status">Limite de 100 insumos vinculados atingido.</p>}
            </section>

            <section className="insumos-vinculados" aria-labelledby="insumos-vinculados-titulo">
              <h3 id="insumos-vinculados-titulo">Insumos vinculados</h3>
              {itens.length ? <div className="insumos-tabela-scroll" role="region" aria-label="Tabela de insumos vinculados" tabIndex={0}>
                <table className="insumos-tabela">
                  <thead><tr><th scope="col">Insumo</th><th scope="col">Consumo por atendimento</th>
                    <th scope="col">Estoque atual</th><th scope="col">Ações</th></tr></thead>
                  <tbody>{itens.map(item => {
                    const p = produtos.find(prod => prod.id === item.produto_id);
                    const nome = p?.nome ?? 'Insumo indisponível';
                    const editandoItem = editando === item.produto_id;
                    const valido = quantidadeValida(item.quantidade);
                    return <tr key={item.produto_id}>
                      <th scope="row"><Icone nome="package" /><span>{nome}</span></th>
                      <td>{editandoItem ? <div className="insumos-editar-quantidade">
                        <input type="number" min="0.001" max={limiteQuantidade} step="0.001" autoFocus required
                          aria-label={'Quantidade por atendimento de ' + nome} aria-invalid={!valido}
                          value={item.quantidade} onChange={e => {
                            const valor = e.target.value;
                            setItens(atuais => atuais?.map(i => i.produto_id === item.produto_id ? { ...i, quantidade: valor } : i) ?? null);
                          }} /><span>{p?.unidade}</span>
                      </div> : <>{quantidade(item.quantidade)} {p?.unidade}</>}</td>
                      <td>{p ? quantidade(p.saldo) + ' ' + p.unidade : '—'}</td>
                      <td><div className="insumos-acoes">
                        <button type="button" title={editandoItem ? 'Concluir edição' : 'Editar quantidade'}
                          aria-label={(editandoItem ? 'Concluir edição de ' : 'Editar quantidade de ') + nome}
                          disabled={invalidos.length > 0}
                          onClick={() => setEditando(editandoItem ? null : item.produto_id)}>
                          <Icone nome={editandoItem ? 'check' : 'edit'} />
                        </button>
                        <button type="button" title="Remover" aria-label={'Remover ' + nome} onClick={() => {
                          setItens(atuais => atuais?.filter(i => i.produto_id !== item.produto_id) ?? null);
                          if (editandoItem) setEditando(null);
                        }}><Icone nome="close" /></button>
                      </div></td>
                    </tr>;
                  })}</tbody>
                </table>
              </div> : <div className="insumos-vazio"><Icone nome="package" /><p>Nenhum insumo vinculado a este serviço nesta filial.</p></div>}
              {invalidos.length > 0 && <p className="novo-servico-erro" role="status">
                Corrija a quantidade consumida antes de salvar.
              </p>}
            </section>
          </fieldset>}
      </div>
      <footer className="novo-servico-rodape">
        <button type="button" onClick={fecharModal} disabled={salvando || consultando}>Cancelar</button>
        <button className="novo-servico-cadastrar" type="submit" disabled={!podeSalvar}>
          {salvando ? 'Salvando…' : 'Salvar insumos'}
        </button>
      </footer>
    </form>
  </ClienteOverlay>;
}
