import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import axios from 'axios';
import { Icone } from '../../components/Icone';
import { ClienteOverlay } from '../unidade/ClienteOverlay';
import { SeletorOpcoes } from '../portal/SeletoresReagendamento';
import { ClassificacaoProduto } from './ClassificacaoProduto';
import { moeda, quantidade, rotulos, situacao } from './estoqueUtils';
import type { Produto } from './estoqueUtils';
import '../unidade/clientes.css';
import '../unidade/ClienteOverlay.css';
import './FormularioProduto.css';

export type DadosProduto = Omit<Produto, 'id' | 'saldo' | 'foto_url'>;

const abas = [
  { id: 'gerais', nome: 'Dados gerais' },
  { id: 'precos', nome: 'Precificação' },
  { id: 'estoque', nome: 'Estoque' },
  { id: 'vitrine', nome: 'Vitrine pública' },
] as const;
type Aba = typeof abas[number]['id'];

const camposPorAba: Record<string, Aba> = {
  nome: 'gerais', unidade: 'gerais', venda: 'gerais', consumo: 'gerais', categoria_id: 'gerais', marca_id: 'gerais', ativo: 'gerais',
  custo: 'precos', preco_venda: 'precos', comissao_padrao: 'precos', estoque_minimo: 'estoque', quantidade_inicial: 'estoque',
  descricao_vitrine: 'vitrine', visivel_vitrine: 'vitrine',
};

const unidades = [
  { id: 'un', nome: 'Unidade (un)' }, { id: 'ml', nome: 'Mililitro (ml)' }, { id: 'l', nome: 'Litro (l)' },
  { id: 'g', nome: 'Grama (g)' }, { id: 'kg', nome: 'Quilograma (kg)' },
];

export const elegivelVitrine = (form: DadosProduto) => form.ativo && form.venda && !form.consumo;

export function produtoAlterado(atual: DadosProduto, original: DadosProduto): boolean {
  const numero = (valor?: string | null) => valor == null || valor === '' ? null : Number(valor);
  const snapshot = (dados: DadosProduto) => ({
    nome: dados.nome.trim(),
    unidade: dados.unidade.trim(),
    venda: dados.venda,
    consumo: dados.consumo,
    ativo: dados.ativo,
    categoria: dados.categoria_id ?? null,
    marca: dados.marca_id ?? null,
    custo: numero(dados.custo),
    preco: dados.venda ? numero(dados.preco_venda) : null,
    comissao: numero(dados.comissao_padrao),
    minimo: numero(dados.estoque_minimo),
    descricao: dados.descricao_vitrine?.trim() ?? '',
    visivel: elegivelVitrine(dados) && !!dados.visivel_vitrine,
  });
  return JSON.stringify(snapshot(atual)) !== JSON.stringify(snapshot(original));
}


export function camposInvalidosProduto(erro: unknown): string[] {
  if (!axios.isAxiosError(erro) || erro.response?.status !== 422) return [];
  const detalhes: unknown = erro.response.data?.detail;
  if (!Array.isArray(detalhes)) return [];
  return detalhes.flatMap(detalhe => {
    if (typeof detalhe !== 'string') return [];
    const campo = detalhe.match(/campo '([^']+)'/)?.[1];
    return campo && camposPorAba[campo] ? [campo] : [];
  });
}

type MolduraProps = {
  titulo: string;
  descricao: string;
  fechar: () => void;
  ocupado?: boolean;
  children: ReactNode;
};

export function ModalProduto({ titulo, descricao, fechar, ocupado, children }: MolduraProps) {
  return <ClienteOverlay rotulo={titulo} fechar={fechar}>
    <div className="produto-modal">
      <header className="cliente-modal-cabecalho">
        <div><h2>{titulo}</h2><p>{descricao}</p></div>
        <button type="button" className="cliente-fechar produto-fechar" aria-label="Fechar" disabled={ocupado} onClick={fechar}><Icone nome="close" /></button>
      </header>
      {children}
    </div>
  </ClienteOverlay>;
}

type Props = {
  titulo: string;
  descricao: string;
  dados: DadosProduto;
  alterar: (valores: Partial<DadosProduto>) => void;
  salvar: (e: FormEvent) => void;
  fechar: () => void;
  ocupado: boolean;
  bloquearCampos: boolean;
  bloquearSalvar: boolean;
  rotuloSalvar: string;
  sujo: boolean;
  mensagem?: ReactNode;
  camposServidor?: string[];
  produto?: Produto;
  mover?: () => void;
  alterarFoto?: (arquivo: File | null) => void;
  arquivoFoto?: File | null;
  avisoFoto?: string;
  abrirVitrine?: boolean;
  quantidadeInicial?: string;
  alterarQuantidadeInicial?: (valor: string) => void;
};

export function FormularioProduto({
  titulo, descricao, dados, alterar, salvar, fechar, ocupado, bloquearCampos, bloquearSalvar,
  rotuloSalvar, sujo, mensagem, camposServidor, produto, mover, alterarFoto, arquivoFoto, avisoFoto, abrirVitrine, quantidadeInicial, alterarQuantidadeInicial,
}: Props) {
  const [saidaPendente, setSaidaPendente] = useState<{ acao: () => void } | null>(null);
  const [aba, setAba] = useState<Aba>('gerais');
  const [camposLocais, setCamposLocais] = useState<string[]>([]);
  const [validados, setValidados] = useState(false);
  const [unidadePersonalizada, setUnidadePersonalizada] = useState(() => !unidades.some(u => u.id === dados.unidade));
  const [previa, setPrevia] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const id = useId();
  const elegivel = elegivelVitrine(dados);
  const lerValor = (valor?: string | null) => valor == null || valor === '' ? NaN : Number(valor);
  const preco = lerValor(dados.preco_venda);
  const custo = lerValor(dados.custo);
  const comissao = lerValor(dados.comissao_padrao);
  const valoresValidos = dados.venda && Number.isFinite(preco) && preco >= 0 && Number.isFinite(custo) && custo >= 0;
  const margem = valoresValidos && preco > 0 ? (preco - custo) / preco * 100 : null;
  const valorComissao = Number.isFinite(comissao) && comissao >= 0 && comissao <= 100 ? Math.round(preco * comissao) / 100 : null;
  const resultado = valoresValidos && valorComissao !== null ? Math.round((preco - custo - valorComissao) * 100) / 100 : null;
  const margemLiquida = resultado !== null && preco > 0 ? resultado / preco * 100 : null;
  const percentual = (valor: number | null) => valor === null ? '—' : new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 }).format(valor / 100);
  const erros = [...camposLocais, ...(camposServidor ?? [])];

  useEffect(() => {
    if (!arquivoFoto) { setPrevia(''); return; }
    const url = URL.createObjectURL(arquivoFoto);
    setPrevia(url);
    return () => URL.revokeObjectURL(url);
  }, [arquivoFoto]);

  function focarCampo(campo: string) {
    const destino = camposPorAba[campo];
    if (!destino) return;
    setAba(destino);
    requestAnimationFrame(() => {
      const elemento = form.current?.querySelector<HTMLElement>('[name="' + campo + '"]')
        ?? form.current?.querySelector<HTMLElement>('[data-campo="' + campo + '"] button');
      elemento?.focus();
      if (elemento instanceof HTMLInputElement && !elemento.validity.valid) elemento.reportValidity();
    });
  }

  useEffect(() => {
    if (camposServidor?.length) focarCampo(camposServidor[0]);
  }, [camposServidor]);
  useEffect(() => {
    if (abrirVitrine) setAba('vitrine');
  }, [abrirVitrine]);

  function entradasInvalidas(elemento: HTMLFormElement) {
    const invalidos = Array.from(elemento.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[name], textarea[name]'))
      .filter(input => input.willValidate && (!input.validity.valid || (input.required && !input.value.trim())))
      .map(input => input.name);
    if (!dados.venda && !dados.consumo) invalidos.push('venda');
    if (Number(quantidadeInicial) > 0 && !dados.ativo) invalidos.push('quantidade_inicial');
    return invalidos.sort((a, b) => abas.findIndex(item => item.id === camposPorAba[a]) - abas.findIndex(item => item.id === camposPorAba[b]));
  }

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (bloquearSalvar) return;
    const invalidos = entradasInvalidas(e.currentTarget);
    setValidados(true);
    setCamposLocais(invalidos);
    if (invalidos.length) { focarCampo(invalidos[0]); return; }
    salvar(e);
  }

  function sair(acao: () => void) {
    if (ocupado) return;
    if (sujo) setSaidaPendente({ acao });
    else acao();
  }

  function trocarAba(destino: Aba) { setAba(destino); corpo.current?.scrollTo({ top: 0 }); }
  const foto = previa || produto?.foto_url;
  const saldoInicial = quantidadeInicial ?? '';
  const saldo = Number(saldoInicial);
  const minimo = lerValor(dados.estoque_minimo);
  const saldoValido = Number.isFinite(saldo) && saldo >= 0 && saldo <= 99999999999.999;
  const situacaoInicial = !dados.ativo || (saldoValido && (saldo === 0 || (Number.isFinite(minimo) && minimo >= 0)))
    ? situacao({ ativo: dados.ativo, saldo: saldoInicial || '0', estoque_minimo: dados.estoque_minimo })
    : null;
  const restricoesVitrine = [
    !dados.ativo && 'O item precisa estar ativo.',
    !dados.venda && 'Selecione Venda ao cliente como finalidade.',
    dados.consumo && 'Itens de uso interno não podem ser publicados.',
  ].filter(Boolean).join(' ');

  function campoNumero(campo: 'custo' | 'preco_venda' | 'comissao_padrao' | 'estoque_minimo', rotulo: string, passo: string, maximo: string) {
    return <label><span>{rotulo} <span aria-hidden="true">*</span></span><input name={campo} type="number" inputMode="decimal" required min="0" step={passo} max={maximo} lang="pt-BR" placeholder={passo === '0.01' ? '0,00' : '0'}
      onBlur={e => {
        if (!e.target.value || !e.target.validity.valid) return;
        const valor = Number(e.target.value);
        alterar({ [campo]: campo === 'estoque_minimo' ? String(valor) : valor.toFixed(2) });
      }}
      aria-invalid={erros.includes(campo) || undefined} value={dados[campo] ?? ''} onChange={e => alterar({ [campo]: e.target.value })} /></label>;
  }

  return <><ModalProduto titulo={titulo} descricao={descricao} fechar={() => sair(fechar)} ocupado={ocupado}>
    <form className="cliente-form produto-form" ref={form} noValidate onSubmit={enviar} onInput={e => {
      if (validados) setCamposLocais(entradasInvalidas(e.currentTarget));
    }}>
      <div className="produto-abas" role="tablist" aria-label="Seções do item" onKeyDown={e => {
        const atual = abas.findIndex(item => item.id === aba);
        const destinos = { ArrowLeft: (atual + abas.length - 1) % abas.length, ArrowRight: (atual + 1) % abas.length, Home: 0, End: abas.length - 1 };
        const destino = destinos[e.key as keyof typeof destinos];
        if (destino === undefined) return;
        e.preventDefault();
        trocarAba(abas[destino].id);
        document.getElementById(id + '-tab-' + abas[destino].id)?.focus();
      }}>
        {abas.map(item => <button key={item.id} type="button" id={id + '-tab-' + item.id} role="tab" tabIndex={aba === item.id ? 0 : -1}
          aria-controls={id + '-' + item.id} aria-selected={aba === item.id} onClick={() => trocarAba(item.id)}>
          {item.nome}{erros.some(campo => camposPorAba[campo] === item.id) && <span className="produto-erro-aba" aria-label="Com erros">!</span>}
        </button>)}
      </div>
      <div className="produto-corpo" ref={corpo}>
        {mensagem}
        <fieldset disabled={bloquearCampos} className="produto-campos">
          <section className="produto-secao" id={id + '-gerais'} role="tabpanel" aria-labelledby={id + '-tab-gerais'} hidden={aba !== 'gerais'}>
            <label><span>Nome do item <span aria-hidden="true">*</span></span><input placeholder="Ex. Pomada modeladora" name="nome" required maxLength={150} value={dados.nome} aria-invalid={erros.includes('nome') || undefined}
              onChange={e => alterar({ nome: e.target.value })} /></label>
            <div className="produto-grade">
              <div data-campo="unidade">
                <SeletorOpcoes rotulo="Unidade de medida *" selecionado={unidadePersonalizada ? 'personalizada' : dados.unidade} painelFixo
                  desabilitado={bloquearCampos} opcoes={[...unidades, { id: 'personalizada', nome: 'Outra unidade' }]} alterar={valor => {
                    setUnidadePersonalizada(valor === 'personalizada');
                    if (valor !== 'personalizada') alterar({ unidade: valor });
                  }} />
                {unidadePersonalizada && <label><span>Unidade personalizada <span aria-hidden="true">*</span></span><input placeholder="Ex. frasco" name="unidade" required maxLength={20} value={dados.unidade}
                  aria-invalid={erros.includes('unidade') || undefined} onChange={e => alterar({ unidade: e.target.value })} /></label>}
                {produto && <small>A unidade não pode mudar após uma movimentação.</small>}
              </div>
              <label className="produto-check produto-situacao" data-campo="ativo"><input type="checkbox" name="ativo" checked={dados.ativo} onChange={e => alterar({ ativo: e.target.checked })} /><span><strong>Item ativo</strong><small>Disponível para movimentações</small></span></label>
            </div>
            <ClassificacaoProduto venda={dados.venda} consumo={dados.consumo} categoria={dados.categoria_id ?? null} marca={dados.marca_id ?? null}
              alterar={alterar} desabilitado={bloquearCampos} />
            <small>* Campos obrigatórios</small>
          </section>
          <section className="produto-secao" id={id + '-precos'} role="tabpanel" aria-labelledby={id + '-tab-precos'} hidden={aba !== 'precos'}>
            <div className="produto-grade produto-grade-precos">
              {campoNumero('custo', 'Custo unitário (R$)', '0.01', '9999999999.99')}
              {dados.venda && <>
                {campoNumero('preco_venda', 'Preço de venda (R$)', '0.01', '9999999999.99')}
                {campoNumero('comissao_padrao', 'Comissão padrão (%)', '0.01', '100')}
              </>}
            </div>
            {dados.venda && <div className="produto-estimativas">
              <div><span>Margem bruta estimada</span><strong data-negativo={margem !== null && margem < 0}>{percentual(margem)}</strong></div>
              <div><span>Resultado estimado por unidade</span><strong data-negativo={resultado !== null && resultado < 0}>{resultado === null ? '—' : moeda(resultado)}</strong></div>
              <div><span>Margem após comissão</span><strong data-negativo={margemLiquida !== null && margemLiquida < 0}>{percentual(margemLiquida)}</strong></div>
              {resultado !== null && preco > 0 && resultado >= 0 && valorComissao !== null && <div className="produto-composicao">
                <div className="produto-composicao-barra" aria-hidden="true">
                  <span style={{ flexGrow: custo }} /><span style={{ flexGrow: valorComissao }} /><span style={{ flexGrow: resultado }} />
                </div>
                <div className="produto-composicao-legenda"><span>Custo {moeda(custo)}</span><span>Comissão {moeda(valorComissao)}</span><span>Resultado {moeda(resultado)}</span></div>
              </div>}
              {valoresValidos && preco === 0 && <small>As margens percentuais ficam indisponíveis com preço de venda zero.</small>}
              <small>O resultado desconta o custo e a comissão padrão do preço de venda. Não considera descontos, exceções ou outras despesas.</small>
            </div>}
          </section>
          <section className="produto-secao" id={id + '-estoque'} role="tabpanel" aria-labelledby={id + '-tab-estoque'} hidden={aba !== 'estoque'}>
            <h3 className="produto-secao-titulo">Configuração de estoque</h3>
            {produto && <div className="produto-saldo">
              <span>Quantidade atual</span><strong>{quantidade(produto.saldo)} {produto.unidade}</strong><small>{rotulos[situacao(produto)]}</small>
            </div>}
            <div className="produto-grade">
              {alterarQuantidadeInicial && <div>
                <label>Quantidade inicial<input name="quantidade_inicial" type="number" min="0" max="99999999999.999" step="0.001" inputMode="decimal"
                  value={quantidadeInicial} placeholder="0" aria-invalid={erros.includes('quantidade_inicial') || undefined}
                  onChange={e => alterarQuantidadeInicial(e.target.value)} /></label>
                {!dados.ativo && saldo > 0 && <p role="alert">Ative o item para registrar a entrada inicial.</p>}
              </div>}
              <div>{campoNumero('estoque_minimo', 'Estoque mínimo', '0.001', '99999999999.999')}<small>Quantidade de referência para reposição.</small></div>
            </div>
            {alterarQuantidadeInicial && <>
              <div className="produto-grade produto-estoque-resumo" aria-live="polite">
                <div className="produto-saldo">
                  <span><Icone nome="payments" />Valor inicial em estoque</span>
                  <strong>{saldoValido && Number.isFinite(custo) && custo >= 0 ? moeda(saldo * custo) : '—'}</strong>
                  <small>{saldoValido ? quantidade(saldo) + (dados.unidade ? ' ' + dados.unidade : '') : 'Quantidade inválida'} × custo unitário</small>
                </div>
                <div className="produto-saldo" data-estoque={situacaoInicial ?? undefined}>
                  <span><Icone nome="package" />Situação inicial do estoque</span>
                  <strong>{situacaoInicial === 'normal' ? 'Adequado' : situacaoInicial ? rotulos[situacaoInicial] : '—'}</strong>
                </div>
              </div>
              <p className="produto-estoque-nota"><Icone nome="info" />Ao cadastrar um item com quantidade inicial, o sistema registra uma entrada no histórico de movimentações.</p>
            </>}
            {mover && <button type="button" className="produto-mover" onClick={() => sair(mover)}><Icone nome="swap_vert" />Movimentar e ver histórico</button>}
          </section>
          <section className="produto-secao" id={id + '-vitrine'} role="tabpanel" aria-labelledby={id + '-tab-vitrine'} hidden={aba !== 'vitrine'}>
            <div className="produto-vitrine-visibilidade">
              <Icone nome="visibility" />
              <div>
                <label htmlFor={id + '-visibilidade'}>Visível na vitrine</label>
                <p id={id + '-visibilidade-nota'}>{elegivel ? 'Mostre este produto na vitrine pública da filial.' : restricoesVitrine}</p>
              </div>
              <input id={id + '-visibilidade'} name="visivel_vitrine" type="checkbox" role="switch" className="produto-switch"
                checked={elegivel && !!dados.visivel_vitrine} disabled={!elegivel}
                aria-describedby={id + '-visibilidade-nota'}
                onChange={e => alterar({ visivel_vitrine: e.target.checked })} />
            </div>
            <label>Descrição na vitrine<textarea name="descricao_vitrine" rows={3} maxLength={1000} placeholder="Descreva o produto para os clientes" value={dados.descricao_vitrine ?? ''}
              aria-invalid={erros.includes('descricao_vitrine') || undefined} onChange={e => alterar({ descricao_vitrine: e.target.value })} /></label>
            <div className="produto-vitrine-grade">
              {alterarFoto ? <div className="produto-upload">
                <h3 className="produto-secao-titulo">Foto do produto</h3>
                <label className="produto-upload-controle">
                  <Icone nome="image" /><strong>{foto ? 'Substituir foto' : produto ? 'Enviar foto' : 'Selecionar foto'}</strong>
                  <small>JPEG, PNG ou WebP de até 8 MB</small>
                  <input type="file" accept="image/jpeg,image/png,image/webp"
                    onChange={e => { const arquivo = e.target.files?.[0]; e.target.value = ''; if (arquivo) alterarFoto(arquivo); }} />
                </label>
                {(produto?.foto_url || (!produto && arquivoFoto)) && <button type="button" onClick={() => alterarFoto(null)}>Remover foto</button>}
                {arquivoFoto && <small>{arquivoFoto.name}</small>}
                <small>{produto ? 'A foto é salva separadamente.' : 'A foto será enviada após a confirmação do cadastro.'}</small>
                {avisoFoto && <p role="status">{avisoFoto}</p>}
              </div> : <small>Envie uma foto após cadastrar o item.</small>}
              <div className="produto-vitrine-previa">
                <h3 className="produto-secao-titulo">Prévia na vitrine</h3>
                <article className="produto-vitrine-card">
                  <div className="produto-vitrine-foto">
                    {foto ? <img src={foto} alt={previa ? 'Prévia da foto selecionada' : 'Foto atual do item'} /> : <Icone nome="image" />}
                  </div>
                  <div className="produto-vitrine-detalhes">
                    <strong>{dados.nome.trim() || 'Nome do produto'}</strong>
                    {dados.venda && Number.isFinite(preco) && preco >= 0 && <span>{moeda(preco)}</span>}
                    {dados.descricao_vitrine?.trim() && <p>{dados.descricao_vitrine.trim()}</p>}
                  </div>
                </article>
              </div>
            </div>
          </section>
        </fieldset>
      </div>
      <footer className="produto-rodape">
        <button type="button" disabled={ocupado} onClick={() => sair(fechar)}>Cancelar</button>
        <button type="submit" disabled={bloquearSalvar} className="produto-principal">{rotuloSalvar}</button>
      </footer>
    </form>
  </ModalProduto>
    {saidaPendente && <ClienteOverlay aninhado rotulo="Descartar alterações?" fechar={() => setSaidaPendente(null)}>
      <section className="produto-modal produto-modal-confirmacao">
        <header className="cliente-modal-cabecalho">
          <div><h2>Descartar alterações?</h2>
            <p>{produto ? 'As alterações neste item ainda não foram salvas.' : 'Os dados preenchidos para este novo item serão perdidos.'}</p>
          </div>
          <Icone nome="info" />
        </header>
        <footer className="produto-rodape">
          <button type="button" autoFocus onClick={() => setSaidaPendente(null)}>Continuar editando</button>
          <button type="button" className="produto-principal" onClick={() => {
            setSaidaPendente(null);
            saidaPendente.acao();
          }}>Descartar alterações</button>
        </footer>
      </section>
    </ClienteOverlay>}
  </>;
}
