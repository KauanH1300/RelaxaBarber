import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import api from '../../services/api';
import { mensagemErro, escritaIncerta } from '../../services/erros';
import { useFilial } from '../../services/filialEstado';
import { useUsuario } from '../../services/usuario';
import type { Produto } from './estoqueUtils';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import { camposInvalidosProduto, elegivelVitrine, FormularioProduto, ModalProduto, produtoAlterado } from './FormularioProduto';
import type { DadosProduto } from './FormularioProduto';
import { erroFormatoFotoProduto, fotoProdutoValida, hashFotoProduto } from './CadastroItem';
import type { AcoesEdicaoProduto } from './Estoque';
import { useConferencia } from '../../services/useConferencia';
import { lerVersao, versaoDesatualizada } from '../../services/precondicao';
import { CompararEdicao } from '../../components/CompararEdicao';
import type { AxiosResponse } from 'axios';

function formulario(p: Produto): DadosProduto {
  return { nome:p.nome, unidade:p.unidade, venda:p.venda, consumo:p.consumo, categoria_id:p.categoria_id ?? null, marca_id:p.marca_id ?? null, custo:p.custo, preco_venda:p.preco_venda, comissao_padrao:p.comissao_padrao ?? '0', estoque_minimo:String(Number(p.estoque_minimo)), ativo:p.ativo, descricao_vitrine:p.descricao_vitrine ?? '', visivel_vitrine:p.visivel_vitrine ?? false };
}
function normalizar(f: DadosProduto) {
  return { ...f, nome: f.nome.trim(), unidade: f.unidade.trim(), descricao_vitrine: f.descricao_vitrine?.trim() || null,
    visivel_vitrine: elegivelVitrine(f) && !!f.visivel_vitrine, preco_venda: f.venda ? Number(f.preco_venda) : null,
    custo: Number(f.custo), comissao_padrao: Number(f.comissao_padrao), estoque_minimo: Number(f.estoque_minimo) };
}
type ResultadoFoto = { confirmado: boolean; vigente: boolean; foto_url: string | null };
type PendenciaFoto = { chave: string; esperada: string; tipo: string; hash: string };

export function EditarProduto() {
  const { id } = useParams();
  const { filialId } = useFilial();
  const usuario = useUsuario();
  if (usuario.perfil !== 'admin') return <p role="alert">Sem permissão para editar produtos. <Link to="/estoque">Voltar ao estoque</Link></p>;
  if (!id || !filialId) return <p role="status">Selecione uma filial para editar o item.</p>;
  let pendente: boolean;
  try { pendente = !!localStorage.getItem(`relaxabarber:estoque:${usuario.id}:${filialId}`); } catch { pendente = true; }
  return <Editor key={`${filialId}:${id}`} id={id} filialId={filialId} pendente={pendente}
    storageFoto={`relaxabarber:foto:${usuario.id}:${filialId}:${id}`} />;
}

function Editor({ id, filialId, pendente, storageFoto }: { id: string; filialId: string; pendente: boolean; storageFoto: string }) {
  const navigate = useNavigate();
  const { atualizarLista, movimentar } = useOutletContext<AcoesEdicaoProduto>();
  const fechar = () => navigate('/estoque', { replace: true });
  function confirmarEdicao(mensagem: string) {
    navigate('/estoque', { replace: true, state: { edicaoConfirmada: mensagem } });
    void atualizarLista();
  }
  const [produto, setProduto] = useState<Produto | null>(null);
  const [form, setForm] = useState<DadosProduto | null>(null);
  const [camposServidor, setCamposServidor] = useState<string[]>();
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const trava = useRef(false);
  const [avisoFoto, setAvisoFoto] = useState('');
  const [pendenciaFoto, setPendenciaFoto] = useState<PendenciaFoto | null>(() => {
    try {
      const dados = JSON.parse(sessionStorage.getItem(storageFoto) ?? 'null') as PendenciaFoto | null;
      return dados?.chave && dados.hash && dados.esperada && dados.tipo ? dados : null;
    } catch { return null; }
  });
  const chaveFoto = pendenciaFoto?.chave;
  const [arquivoFoto, setArquivoFoto] = useState<File | null>(null);
  const [incerto, setIncerto] = useState<'edicao' | 'upload' | 'remocao' | null>(chaveFoto ? 'upload' : null);
  const [versao, setVersao] = useState('');
  const [conflito, setConflito] = useState<'edicao' | 'foto' | null>(null);
  const [revisao, setRevisao] = useState<AxiosResponse<Produto> | null>(null);
  const { conferir, consultando, aviso } = useConferencia();
  const url = `/estoque/produtos/${id}`;

  useEffect(() => {
    const controller = new AbortController();
    api.get<Produto>(url, { signal: controller.signal, params: { filial_id: filialId } }).then(r => {
      if (controller.signal.aborted) return;
      const p = r.data;
      setVersao(lerVersao(r.headers));
      setProduto(p);
      setForm(formulario(p));
      setCarregando(false);
    }).catch(e => { if (!controller.signal.aborted) { setErro(mensagemErro(e, 'Não foi possível carregar o item.')); setCarregando(false); } });
    return () => controller.abort();
  }, [id, filialId, url]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!form || !versao || pendente || incerto || conflito || trava.current || (!form.venda && !form.consumo)) return;
    trava.current = true; setOcupado(true); setErro(''); setCamposServidor(undefined);
    try {
      await api.put(url, { ...form, preco_venda: form.venda ? form.preco_venda : null, visivel_vitrine: elegivelVitrine(form) && !!form.visivel_vitrine }, { params: { filial_id: filialId }, headers: { 'If-Match': versao } });
      confirmarEdicao('Alterações do produto salvas.');
    } catch (e) {
      if (versaoDesatualizada(e)) setConflito('edicao');
      else if (escritaIncerta(e)) setIncerto('edicao');
      else { setCamposServidor(camposInvalidosProduto(e)); setErro(mensagemErro(e, 'Não foi possível salvar o item.')); }
    }
    finally { trava.current = false; setOcupado(false); }
  }
  function limparTentativa() {
    try { sessionStorage.removeItem(storageFoto); } catch { /* A chave continua consultável. */ }
    setPendenciaFoto(null); setArquivoFoto(null);
  }
  async function alterarFoto(arquivo: File | null, repetir = false) {
    if (pendente || conflito || trava.current || (incerto && !repetir)) return;
    if (arquivo && !fotoProdutoValida(arquivo)) {
      setErro(erroFormatoFotoProduto); return;
    }
    const marca = contextoAtual();
    const caminho = `${url}/foto`;
    const params = { filial_id: filialId };
    trava.current = true; setOcupado(true); setErro(''); setAvisoFoto('');
    let chave = chaveFoto;
    try {
      let foto_url = null;
      const esperada = repetir ? pendenciaFoto?.esperada : produto?.foto_url ?? '-';
      if (arquivo) {
        if (!esperada) return;
        const hash = await hashFotoProduto(arquivo);
        if (!contextoValido(marca)) return;
        if (repetir && (!pendenciaFoto || pendenciaFoto.hash !== hash || pendenciaFoto.tipo !== arquivo.type)) {
          setErro('Selecione o mesmo arquivo original para repetir esta tentativa.'); return;
        }
        if (!repetir) {
          chave = crypto.randomUUID();
          const operacao = { chave, esperada, tipo: arquivo.type, hash };
          sessionStorage.setItem(storageFoto, JSON.stringify(operacao));
          setPendenciaFoto(operacao);
        }
        setArquivoFoto(arquivo);
        const resposta = await api.put<ResultadoFoto>(caminho, arquivo, { params, headers: {
          'Content-Type': arquivo.type, 'Idempotency-Key': chave, 'X-Foto-Esperada': esperada,
        } });
        if (!resposta.data?.confirmado) { setIncerto('upload'); return; }
        foto_url = resposta.data.foto_url;
        if (contextoValido(marca)) {
          limparTentativa();
          setAvisoFoto(resposta.data.vigente ? 'Foto atualizada.' : 'Upload confirmado. A foto atual foi alterada depois.');
        }
      } else await api.delete(caminho, { params, headers: { 'X-Foto-Esperada': esperada } });
      if (contextoValido(marca)) {
        setIncerto(null);
        setProduto(p => p && { ...p, foto_url });
        if (!arquivo) setAvisoFoto('Foto removida.');
      }
    } catch (falha) {
      if (contextoValido(marca)) {
        if (escritaIncerta(falha)) setIncerto(arquivo ? 'upload' : 'remocao');
        else if (versaoDesatualizada(falha) && !repetir) {
          limparTentativa(); setIncerto(null); setConflito('foto');
        } else {
          // Uma rejeição de uma repetição não comprova o resultado do envio anterior.
          if (!repetir) limparTentativa();
          setErro(mensagemErro(falha, 'Não foi possível alterar a foto.'));
        }
      }
    } finally { trava.current = false; setOcupado(false); }
  }

  if (carregando || !produto || !form) return <ModalProduto titulo="Editar item" descricao="Gerencie o cadastro e a vitrine do item." fechar={fechar}>
    <div className="produto-aviso-carregamento">{carregando ? <p role="status">Carregando item...</p> : <p role="alert">{erro}</p>}</div>
    <footer className="produto-rodape"><button type="button" onClick={fechar}>Voltar ao estoque</button></footer>
  </ModalProduto>;

  const mensagens = <>
    {erro && <p className="produto-mensagem" role="alert">{erro}</p>}
    {conflito && <aside className="produto-mensagem"><p role="alert">O produto mudou desde a leitura. Compare com a versão atual.</p>
      <button type="button" disabled={consultando} onClick={() => void conferir(
        () => api.get<Produto>(url, { params: { filial_id: filialId } }), atual => {
          lerVersao(atual.headers); setRevisao(atual); return true;
        })}>Comparar com o produto atual</button>
      {revisao && <CompararEdicao linhas={conflito === 'foto' ? [{
        campo: 'Foto', atual: revisao.data.foto_url ?? 'Sem foto', rascunho: produto.foto_url ?? 'Sem foto',
      }] : Object.entries(normalizar(form)).map(([campo, valor]) => ({
        campo: campo.replaceAll('_', ' '), atual: String(normalizar(formulario(revisao.data))[campo as keyof DadosProduto] ?? '—'),
        rascunho: String(valor ?? '—'),
      }))} confirmar={() => {
        if (conflito === 'edicao') { setVersao(lerVersao(revisao.headers)); setProduto(revisao.data); }
        else setProduto(p => p && { ...p, foto_url: revisao.data.foto_url });
        setRevisao(null); setConflito(null);
      }} />}
      {aviso && <p role="status">{aviso}</p>}</aside>}
    {incerto && <aside className="produto-mensagem"><p role="status">O resultado da alteração ainda é incerto.</p>
      {incerto === 'upload' && chaveFoto ? <><button type="button" disabled={consultando || ocupado} onClick={() => void conferir(
        async () => (await api.get<ResultadoFoto>(`${url}/foto/operacao`, {
          params: { filial_id: filialId }, headers: { 'Idempotency-Key': chaveFoto },
        })).data, atual => {
          if (!atual.confirmado) return false;
          setProduto(p => p && { ...p, foto_url: atual.foto_url });
          limparTentativa(); setIncerto(null);
          setAvisoFoto(atual.vigente ? 'Upload confirmado.' : 'Upload confirmado. A foto atual foi alterada depois.');
          return true;
        })}>Conferir upload</button>
        {arquivoFoto ? <button type="button" disabled={consultando || ocupado}
          onClick={() => void alterarFoto(arquivoFoto, true)}>Repetir upload original</button> :
          <label>Selecione o mesmo arquivo para repetir o upload
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={consultando || ocupado}
              onChange={e => { const arquivo = e.target.files?.[0]; e.target.value = ''; if (arquivo) void alterarFoto(arquivo, true); }} />
          </label>}</> :
      <button type="button" disabled={consultando} onClick={() => void conferir(async () => {
        return (await api.get<Produto>(url, { params: { filial_id: filialId } })).data;
      }, atual => {
        if (!atual) return false;
        if (incerto === 'edicao') {
          if (JSON.stringify(normalizar(formulario(atual))) !== JSON.stringify(normalizar(form))) return false;
          confirmarEdicao('O produto consultado corresponde às alterações enviadas.');
          return true;
        }
        setProduto(p => p && { ...p, foto_url: atual.foto_url });
        if (incerto !== 'remocao' || atual.foto_url) return false;
        setIncerto(null); setAvisoFoto('O produto consta sem foto.'); return true;
      })}>{consultando ? 'Conferindo…' : 'Conferir produto'}</button>}
      {aviso && <p role="status">{aviso}</p>}
    </aside>}
    {pendente && <p className="produto-mensagem" role="alert">Recupere a movimentação pendente no estoque antes de salvar alterações. <Link to="/estoque">Voltar ao estoque</Link></p>}
  </>;
  return <FormularioProduto
    titulo={'Editar item: ' + produto.nome} descricao="Gerencie os dados cadastrais, o estoque e a vitrine do item."
    dados={form} alterar={valores => { setForm(atual => atual && { ...atual, ...valores }); setCamposServidor(undefined); }} salvar={salvar} fechar={fechar}
    ocupado={ocupado || consultando} bloquearCampos={ocupado || pendente || !!incerto || !!conflito}
    bloquearSalvar={ocupado || consultando || pendente || !!incerto || !!conflito || !versao}
    rotuloSalvar={ocupado ? 'Salvando...' : 'Salvar alterações'}
    sujo={produtoAlterado(form, formulario(produto))}
    camposServidor={camposServidor} mensagem={mensagens} produto={produto}
    mover={() => { fechar(); movimentar(produto); }}
    alterarFoto={arquivo => void alterarFoto(arquivo)} arquivoFoto={arquivoFoto} avisoFoto={avisoFoto}
    abrirVitrine={incerto === 'upload' || incerto === 'remocao' || conflito === 'foto'} />;
}
