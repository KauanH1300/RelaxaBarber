import { useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import { useFilial } from '../../services/filialEstado';
import { mensagemErro, escritaIncerta } from '../../services/erros';
import { useConferencia } from '../../services/useConferencia';
import { lerVersao, versaoDesatualizada } from '../../services/precondicao';
import { CarregandoPerfil } from './CarregandoPerfil';
import type { ConsultaPerfil } from './consultasPerfil';
import { CompararEdicao } from '../../components/CompararEdicao';

import { Icone } from '../../components/Icone';
import { ClienteOverlay } from '../unidade/ClienteOverlay';
import { ComissoesPerfil, PercentualComissao } from './ComissoesPerfil';

export type Excecao = { id: string; servico_id: string | null; produto_id: string | null; percentual: string; ativo: boolean };
export type Item = { id: string; nome: string; ativo: boolean; venda?: boolean; comissao_padrao?: string | number | null };
export type DadosComissoesFuncionario = { servicos: Item[]; produtos: Item[]; excecoes: Excecao[]; versao: string };

function formatarPercentual(valor: number) {
  return valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
}

export function ComissoesFuncionario({ profissionalId, resumo = false, consulta, funcionarioNome, aoConsultar }: { profissionalId: string; resumo?: boolean; consulta?: ConsultaPerfil<DadosComissoesFuncionario>; funcionarioNome?: string; aoConsultar?: () => void }) {
  const { filialId, filiais } = useFilial();
  const filial = filiais.find(f => f.id === filialId);
  const [servicos, setServicos] = useState<Item[]>(() => consulta?.dados?.servicos ?? []);
  const [produtos, setProdutos] = useState<Item[]>(() => consulta?.dados?.produtos ?? []);
  const [excecoes, setExcecoes] = useState<Excecao[]>(() => consulta?.dados?.excecoes ?? []); const [item, setItem] = useState('');
  const [percentual, setPercentual] = useState('0'); const [ativo, setAtivo] = useState(true);
  const [erro, setErro] = useState(() => consulta?.erro ?? '');
  const [ocupado, setOcupado] = useState(() => !consulta?.dados && !consulta?.erro);
  const [tentativa, setTentativa] = useState(0);
  const [incerto, setIncerto] = useState(false);
  const [conflito, setConflito] = useState(false);
  const [versao, setVersao] = useState(() => consulta?.dados?.versao ?? '');
  const [revisao, setRevisao] = useState<{ itens: Excecao[]; versao: string } | null>(null);
  const trava = useRef(false);
  const [sucesso, setSucesso] = useState('');
  const { conferir, consultando, aviso } = useConferencia();
  const url = `/comissoes/profissionais/${profissionalId}`;
  useEffect(() => {
    if (tentativa === 0 && (consulta?.dados || consulta?.erro)) return;
    const controller = new AbortController();
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted) return;
      try {
        const { signal } = controller;
        const [catalogo, estoque, regras] = await Promise.all([
          api.get<Item[]>('/servicos/', { signal }),
          api.get<Item[]>('/estoque/produtos', { signal }),
          api.get<Excecao[]>(url, { signal }),
        ]);
        if (signal.aborted) return;
        const dados = { servicos: catalogo.data, produtos: estoque.data.filter(p => p.ativo && p.venda),
          excecoes: regras.data, versao: lerVersao(regras.headers) };
        if (consulta) { consulta.dados = dados; delete consulta.erro; }
        setVersao(dados.versao); setServicos(dados.servicos); setProdutos(dados.produtos); setExcecoes(dados.excecoes); setErro('');
        aoConsultar?.();
      } catch (falha) {
        if (controller.signal.aborted) return;
        const mensagem = mensagemErro(falha, 'Não foi possível consultar as comissões');
        if (consulta) consulta.erro = mensagem;
        setErro(mensagem);
        aoConsultar?.();
      } finally {
        if (!controller.signal.aborted) setOcupado(false);
      }
    });
    return () => controller.abort();
  }, [url, filialId, tentativa, consulta, aoConsultar]);
  function tentarNovamente() {
    setErro(''); setOcupado(true); setTentativa(n => n + 1);
  }
  function registrarRegras(itens: Excecao[], versaoAtual: string) {
    if (consulta) consulta.dados = { servicos, produtos, excecoes: itens, versao: versaoAtual };
    setExcecoes(itens); setVersao(versaoAtual);
    aoConsultar?.();
  }
  const [tipoItem, itemId] = item.split(':');
  const itemCatalogo = (tipoItem === 'servico' ? servicos : produtos).find(x => x.id === itemId);
  function excecaoSelecionada(itens: Excecao[], chave = item) {
    const [tipo, id] = chave.split(':');
    return itens.find(x => tipo === 'servico' ? x.servico_id === id : x.produto_id === id);
  }
  const regraAtual = excecaoSelecionada(excecoes);
  const percentualNormalizado = percentual.replace(',', '.');
  const alterado = ativo
    ? !regraAtual?.ativo || Number(percentualNormalizado) !== Number(regraAtual.percentual)
    : !!regraAtual?.ativo;
  function abrirEdicao(chave: string) {
    const [tipo, id] = chave.split(':');
    const registro = excecaoSelecionada(excecoes, chave);
    const catalogo = (tipo === 'servico' ? servicos : produtos).find(x => x.id === id);
    setItem(chave); setAtivo(registro?.ativo ?? false);
    setPercentual(String(registro?.percentual ?? catalogo?.comissao_padrao ?? ''));
    setErro(''); setSucesso('');
  }
  async function fecharEdicao() {
    if (trava.current || consultando) return;
    setItem(''); setRevisao(null); setErro('');
    if (!incerto && !conflito) return;
    setIncerto(false); setConflito(false); setOcupado(true);
    setVersao('');
    try {
      const resposta = await api.get<Excecao[]>(url);
      registrarRegras(resposta.data, lerVersao(resposta.headers));
    } catch (falha) {
      setErro(mensagemErro(falha, 'Não foi possível atualizar as comissões'));
    } finally { setOcupado(false); }
  }
  function selecao() {
    return {
      servico_id: tipoItem === 'servico' ? itemId : null,
      produto_id: tipoItem === 'produto' ? itemId : null,
      percentual: funcionarioNome && !ativo ? regraAtual?.percentual ?? percentualNormalizado : percentualNormalizado,
      ativo,
    };
  }
  const atualRevisao = revisao && excecaoSelecionada(revisao.itens);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (trava.current || ocupado || incerto || conflito || !versao || !item || (funcionarioNome && !alterado)) return;
    trava.current = true; setOcupado(true); setErro(''); setSucesso('');
    try {
      const { data, headers } = await api.put<Excecao>(url, selecao(), { headers: { 'If-Match': versao } });
      const itens = [...excecoes.filter(x => x.id !== data.id), data];
      setSucesso(funcionarioNome && !ativo ? 'O percentual padrão foi restaurado.' : 'Exceção de comissão salva.');
      try {
        registrarRegras(itens, lerVersao(headers));
        if (funcionarioNome) setItem('');
      } catch {
        if (consulta) delete consulta.dados;
        aoConsultar?.();
        setExcecoes(itens); setConflito(true);
      }
    } catch (e) {
      if (versaoDesatualizada(e) || escritaIncerta(e)) {
        if (consulta) delete consulta.dados;
        aoConsultar?.();
        if (versaoDesatualizada(e)) setConflito(true);
        else setIncerto(true);
      } else setErro(mensagemErro(e, 'Não foi possível salvar a comissão.'));
    } finally { trava.current = false; setOcupado(false); }
  }
  const falhaConsulta = !versao && !ocupado && !!erro;
  const tentarConsulta = falhaConsulta && <button type="button" onClick={tentarNovamente}>Tentar novamente</button>;
  const feedback = <>    {ocupado && (!versao && consulta ? <CarregandoPerfil rotulo="Consultando comissões" /> : <p role="status">Aguarde a consulta ou a confirmação do salvamento…</p>)}
    {sucesso && <p role="status">{sucesso}</p>}
    {conflito && <><p role="alert">As exceções precisam ser comparadas com o estado atual antes de salvar.</p>
      <button type="button" disabled={consultando} onClick={() => void conferir(
        () => api.get<Excecao[]>(url), resposta => {
          setRevisao({ itens: resposta.data, versao: lerVersao(resposta.headers) }); return true;
        })}>{consultando ? 'Consultando…' : 'Comparar comissão atual'}</button>
      {revisao && <CompararEdicao linhas={[
        { campo: 'Comissão', atual: atualRevisao ? atualRevisao.percentual + '%' : 'Sem exceção', rascunho: percentual + '%' },
        { campo: 'Exceção ativa', atual: atualRevisao ? (atualRevisao.ativo ? 'Sim' : 'Não') : '—', rascunho: ativo ? 'Sim' : 'Não' },
      ]} confirmar={() => { registrarRegras(revisao.itens, revisao.versao); setRevisao(null); setConflito(false); }} />}
      {aviso && <p role="status">{aviso}</p>}</>}
    {incerto && <><p role="status">Resultado incerto. Confira a exceção atual antes de continuar.</p>
      <button type="button" disabled={consultando} onClick={() => {
        const esperado = selecao();
        void conferir(() => api.get<Excecao[]>(url), resposta => {
          const atuais = resposta.data;
          const atual = excecaoSelecionada(atuais);
          if (!atual || Number(atual.percentual) !== Number(esperado.percentual) || atual.ativo !== esperado.ativo) return false;
          registrarRegras(atuais, lerVersao(resposta.headers)); setIncerto(false);
          setSucesso('A exceção atual corresponde aos dados enviados.');
          if (funcionarioNome) setItem('');
          return true;
        });
      }}>{consultando ? 'Conferindo…' : 'Conferir comissão'}</button>{aviso && <p role="status">{aviso}</p>}</>}
</>;
  return <>
  {!funcionarioNome && <section hidden={resumo} className="funcionario-form" aria-label="Comissões por item"><h3>Comissões por item</h3><p>Filial: {filial?.nome}. O padrão da barbearia vem do cadastro de cada item. Uma exceção ativa aplica um percentual personalizado ao profissional para aquele item nesta filial.</p>{erro && <p role="alert">{erro}</p>}{tentarConsulta}
    {feedback}
    <form onSubmit={salvar}><fieldset disabled={ocupado || incerto || conflito || !versao}><label>Serviço ou produto<select required value={item} onChange={e => { const valor=e.target.value; setItem(valor); const [tipo,id]=valor.split(':'); const atual=excecoes.find(x => tipo==='servico' ? x.servico_id===id : x.produto_id===id); setPercentual(atual ? String(atual.percentual) : '0'); setAtivo(atual?.ativo ?? true); }}><option value="">Selecione</option><optgroup label="Serviços">{servicos.filter(s => s.ativo).map(s => <option key={s.id} value={`servico:${s.id}`}>{s.nome}</option>)}</optgroup><optgroup label="Produtos para venda">{produtos.map(p => <option key={p.id} value={`produto:${p.id}`}>{p.nome}</option>)}</optgroup></select></label>
      {item && (() => {
        const [tipo, id] = item.split(':');
        const padrao = (tipo === 'servico' ? servicos : produtos).find(x => x.id === id)?.comissao_padrao;
        const excecao = excecaoSelecionada(excecoes);
        return <p>Padrão da barbearia: {padrao == null ? 'indisponível' : formatarPercentual(Number(padrao))}
          {' · '}Percentual personalizado: {excecao ? formatarPercentual(Number(excecao.percentual)) + (excecao.ativo ? ' (ativo)' : ' (inativo)') : 'sem exceção nesta filial'}</p>;
      })()}<label>Comissão (%)<input required type="number" min="0" max="100" step="0.01" value={percentual} onChange={e => setPercentual(e.target.value)} /></label><label><input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} /> Exceção ativa</label><button type="submit">Salvar exceção</button></fieldset></form>
    <ul>{excecoes.map(x => <li key={x.id}>{(x.servico_id ? servicos.find(s => s.id === x.servico_id)?.nome : produtos.find(p => p.id === x.produto_id)?.nome) ?? 'Item indisponível'} · {x.percentual}% · {x.ativo ? 'Ativa' : 'Inativa'}</li>)}</ul>
  </section>}
  {funcionarioNome && <section hidden={resumo} className="comissoes-perfil" aria-label="Comissões por item">
    <ComissoesPerfil filial={filial?.nome} servicos={servicos} produtos={produtos} excecoes={excecoes}
      pronto={!!versao} aoEditar={abrirEdicao} />
    {!item && <>{erro && <p role="alert">{erro}</p>}{tentarConsulta}{feedback}</>}
  </section>}
  {funcionarioNome && !resumo && itemCatalogo && <ClienteOverlay aninhado rotulo="Editar comissão" fechar={fecharEdicao}>
    <div className="funcionarios funcionario-overlay-conteudo">
      <form className="funcionario-form comissoes-perfil-editor" onSubmit={salvar} aria-busy={ocupado || consultando}>
        <header className="funcionario-modal-cabecalho"><div><h2>Editar comissão</h2><p>{funcionarioNome} · {filial?.nome}</p></div>
          <button type="button" aria-label="Fechar edição de comissão" disabled={ocupado || consultando} onClick={fecharEdicao}><Icone nome="close" /></button>
        </header>
        <div className="comissoes-perfil-edicao-contexto"><strong>{itemCatalogo.nome}</strong>
          <span>{tipoItem === 'servico' ? 'Serviço' : 'Produto'}</span>
          <p>Padrão da barbearia <strong><PercentualComissao valor={itemCatalogo.comissao_padrao} /></strong></p>
        </div>
        <fieldset disabled={ocupado || incerto || conflito || !versao}>
          <legend>Forma de comissão</legend>
          <label className="comissoes-perfil-radio"><input type="radio" name="modo-comissao" value="padrao" checked={!ativo} onChange={() => setAtivo(false)} />Utilizar padrão da barbearia</label>
          <label className="comissoes-perfil-radio"><input type="radio" name="modo-comissao" value="personalizada" checked={ativo} onChange={() => setAtivo(true)} />Comissão personalizada</label>
          {ativo && <label>Percentual personalizado (%)<input name="percentual" type="text" inputMode="decimal" required pattern="(?:[0-9]{1,2}(?:[.,][0-9]{1,2})?|100(?:[.,]0{1,2})?)" title="Digite um percentual de 0 a 100 com até duas casas decimais" value={percentual} onChange={e => setPercentual(e.target.value)} /></label>}
        </fieldset>
        <p className="comissoes-perfil-aplicada">Percentual após salvar <strong><PercentualComissao valor={ativo ? percentualNormalizado : itemCatalogo.comissao_padrao} /></strong></p>
        {erro && <p role="alert">{erro}</p>}{feedback}
        <footer className="funcionario-modal-rodape">
          <button type="button" disabled={ocupado || consultando} onClick={fecharEdicao}>Cancelar</button>
          <button type="submit" disabled={ocupado || incerto || conflito || !versao || !alterado || (ativo && percentual === '')}>{ocupado ? 'Salvando…' : 'Salvar comissão'}</button>
        </footer>
      </form>
    </div>
  </ClienteOverlay>}
  </>;
}
