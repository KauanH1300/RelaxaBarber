import { useEffect, useState } from 'react';
import api from '../../services/api';
import { mensagemErro, escritaIncerta } from '../../services/erros';
import { useConferencia } from '../../services/useConferencia';
import axios from 'axios';
import { useFilial } from '../../services/filialEstado';
import { SeletorOpcoes } from '../portal/SeletoresReagendamento';

type Opcao = { id: string; nome: string };
type Props = { venda: boolean; consumo: boolean; categoria: string | null; marca: string | null; desabilitado: boolean; alterar: (valores: { venda?: boolean; consumo?: boolean; categoria_id?: string | null; marca_id?: string | null }) => void };
export function ClassificacaoProduto({ venda, consumo, categoria, marca, alterar, desabilitado }: Props) {
  const { filialId } = useFilial();
  const [categorias, setCategorias] = useState<Opcao[]>([]);
  const [marcas, setMarcas] = useState<Opcao[]>([]);
  const [criando, setCriando] = useState<'categorias' | 'marcas' | null>(null);
  const [editando, setEditando] = useState<{ tipo: 'categorias' | 'marcas'; id: string } | null>(null);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [incerto, setIncerto] = useState(false);
  const [sucesso, setSucesso] = useState('');
  const { conferir, consultando, aviso } = useConferencia();
  useEffect(() => {
    const controller = new AbortController();
    Promise.all(['categorias', 'marcas'].map(tipo => api.get<Opcao[]>(`/estoque/catalogos/${tipo}`, { signal: controller.signal, params: { filial_id: filialId } })))
      .then(([a,b]) => { if (!controller.signal.aborted) { setCategorias(a.data); setMarcas(b.data); } })
      .catch(e => { if (!controller.signal.aborted) setErro(mensagemErro(e, 'Não foi possível carregar categorias e marcas.')); })
      .finally(() => { if (!controller.signal.aborted) setCarregando(false); });
    return () => controller.abort();
  }, [filialId]);
  function selecionar(tipo: 'categorias' | 'marcas', opcao: Opcao) {
    if (tipo === 'categorias') { setCategorias(c => [...c.filter(x => x.id !== opcao.id), opcao]); alterar({ categoria_id: opcao.id }); }
    else { setMarcas(c => [...c.filter(x => x.id !== opcao.id), opcao]); alterar({ marca_id: opcao.id }); }
    setNome(''); setCriando(null); setIncerto(false);
  }
  async function criar() {
    if (!criando || !nome.trim() || carregando || ocupado || incerto) return;
    setOcupado(true); setErro(''); setSucesso('');
    try {
      const r = await api.post<Opcao>(`/estoque/catalogos/${criando}`, { nome: nome.trim() }, { params: { filial_id: filialId } });
      selecionar(criando, r.data);
      setSucesso(criando === 'categorias' ? 'Categoria cadastrada e selecionada.' : 'Marca cadastrada e selecionada.');
    } catch (e) {
      const incerta = escritaIncerta(e);
      if (!incerta) setErro(mensagemErro(e, 'Não foi possível cadastrar.'));
      if (incerta || (axios.isAxiosError(e) && e.response?.status === 409)) setIncerto(true);
    }
    finally { setOcupado(false); }
  }
  async function renomear() {
    if (!editando || !nome.trim() || ocupado) return;
    setOcupado(true); setErro('');
    try {
      const r = await api.put<Opcao>(`/estoque/catalogos/${editando.tipo}/${editando.id}`, { nome: nome.trim() }, { params: { filial_id: filialId } });
      const atualizar = editando.tipo === 'categorias' ? setCategorias : setMarcas;
      atualizar(opcoes => opcoes.map(opcao => opcao.id === r.data.id ? r.data : opcao));
      setNome(''); setEditando(null);
    } catch (e) { setErro(mensagemErro(e, 'Não foi possível renomear.')); }
    finally { setOcupado(false); }
  }
  return <div className="produto-classificacao">
    <span>Finalidade <span aria-hidden="true">*</span></span>
    <div className="produto-finalidades" role="group" aria-label="Finalidade do item">
      <label className="produto-check"><input name="venda" type="checkbox" checked={venda} onChange={e => alterar({ venda: e.target.checked })} /> Venda ao cliente</label>
      <label className="produto-check"><input name="consumo" type="checkbox" checked={consumo} onChange={e => alterar({ consumo: e.target.checked })} /> Uso interno</label>
    </div>
    {!venda && !consumo && <p role="alert">Selecione ao menos uma finalidade.</p>}
    {carregando && <p role="status">Carregando categorias e marcas…</p>}
    <div className="produto-catalogos">
      {([['categorias','Categoria',categoria,categorias],['marcas','Marca',marca,marcas]] as const).map(([tipo,rotulo,valor,opcoes]) => {
        const legado = valor && !opcoes.some(o => o.id === valor) ? [{ id: valor, nome: rotulo + ' atual' }] : [];
        return <div key={tipo} className="produto-catalogo" data-campo={tipo === 'categorias' ? 'categoria_id' : 'marca_id'}>
          <SeletorOpcoes rotulo={rotulo + ' (opcional)'} selecionado={valor ?? ''} painelFixo desabilitado={desabilitado || carregando || ocupado || incerto}
            opcoes={[{ id: '', nome: 'Nenhuma' }, ...legado, ...opcoes]}
            alterar={id => alterar(tipo === 'categorias' ? { categoria_id: id || null } : { marca_id: id || null })} />
          <button type="button" disabled={desabilitado || carregando || ocupado || incerto} onClick={() => { setEditando(null); setCriando(tipo); setNome(''); setErro(''); }}>
            {tipo === 'categorias' ? '+ Nova categoria' : '+ Nova marca'}
          </button>
          {valor && opcoes.some(opcao => opcao.id === valor) && <button type="button" disabled={desabilitado || carregando || ocupado || incerto} onClick={() => {
            setCriando(null); setEditando({ tipo, id: valor }); setNome(opcoes.find(opcao => opcao.id === valor)?.nome ?? ''); setErro('');
          }}>Renomear {rotulo.toLocaleLowerCase('pt-BR')}</button>}
        </div>;
      })}
    </div>
    {criando && <div className="produto-catalogo-novo"><label>Nome da {criando === 'categorias' ? 'categoria' : 'marca'}<input maxLength={100} value={nome} disabled={ocupado || incerto} onChange={e => setNome(e.target.value)} /></label><button type="button" disabled={ocupado || incerto || !nome.trim()} onClick={() => void criar()}>{ocupado ? 'Cadastrando…' : 'Cadastrar'}</button><button type="button" disabled={ocupado || incerto} onClick={() => {setCriando(null);setErro('');}}>Cancelar</button></div>}
    {editando && <div className="produto-catalogo-novo">
      <label>Novo nome<input maxLength={100} value={nome} disabled={ocupado} onChange={e => setNome(e.target.value)} /></label>
      <button type="button" disabled={ocupado || !nome.trim()} onClick={() => void renomear()}>Salvar nome</button>
      <button type="button" disabled={ocupado} onClick={() => { setEditando(null); setErro(''); }}>Cancelar</button>
    </div>}
    {criando && incerto && <><p role="status">Confira se o nome exato já consta no catálogo da filial.</p>
      <button type="button" disabled={consultando} onClick={() => void conferir(
        async () => (await api.get<Opcao[]>(`/estoque/catalogos/${criando}`, { params: { filial_id: filialId } })).data, atuais => {
          const chave = nome.trim().toLowerCase();
          const iguais = atuais.filter(x => x.nome.trim().toLowerCase() === chave);
          if (iguais.length !== 1) return false;
          selecionar(criando, iguais[0]); setErro(''); setSucesso('Registro encontrado no catálogo e selecionado.'); return true;
        })}>{consultando ? 'Conferindo…' : 'Conferir catálogo'}</button>{aviso && <p role="status">{aviso}</p>}</>}
    {sucesso && <p role="status">{sucesso}</p>}
    {erro && <p role="alert">{erro}</p>}
  </div>;
}
