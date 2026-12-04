import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icone } from '../../components/Icone';
import { PaginacaoListagem } from '../../components/PaginacaoListagem';
import type { SemanaHorario } from '../../services/horarios';
import type { Resumo } from './Gerencial';
import { Movimento, Ranking } from './ResumoVisual';
import { dinheiro } from './formatacao';
import { AjudaGerencial } from './AjudaGerencial';

const quantidade = (n: number | null | undefined) => n == null ? 'Indisponível' : n.toLocaleString('pt-BR');
const taxa = (n: string | null | undefined) => n == null ? '—' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
const moeda = (n: string | null | undefined) => n == null ? 'Indisponível' : dinheiro(n);
type Filtros = { busca: string; ordem: string; ordem_equipe: string };
type Item = { id: string; nome: string; quantidade: number; faturado: string };
const ordenar = (itens: Item[], ordem: string) => [...itens].sort((a, b) =>
  (ordem === 'faturado' ? Number(b.faturado) - Number(a.faturado) : b.quantidade - a.quantidade) || a.nome.localeCompare(b.nome, 'pt-BR'));

function verRelatorio(ref: RefObject<HTMLDetailsElement | null>) {
  if (!ref.current) return;
  ref.current.open = true;
  ref.current.querySelector('summary')?.focus();
  ref.current.scrollIntoView({ block: 'nearest' });
}

function Relatorio<T>({ titulo, tipo, itens, colunas, render, identificar, referencia, chave, indisponivel = false }: {
  titulo: string; tipo: string; itens: T[]; colunas: string[]; render: (item: T) => ReactNode;
  identificar: (item: T) => string; referencia: RefObject<HTMLDetailsElement | null>; chave: string; indisponivel?: boolean;
}) {
  const [estado, setEstado] = useState({ chave, pagina: 1 });
  useEffect(() => { setEstado({ chave, pagina: 1 }); }, [chave]);
  const paginas = Math.max(1, Math.ceil(itens.length / 7));
  const pagina = estado.chave === chave ? Math.min(estado.pagina, paginas) : 1;
  const inicio = (pagina - 1) * 7;
  return <details className="gerencial-painel gerencial-relatorio-detalhado" ref={referencia} data-relatorio={tipo}>
    <summary>{titulo}<span>{indisponivel ? 'Indisponível' : `${itens.length} ${itens.length === 1 ? 'registro' : 'registros'}`}</span><Icone nome="expand_more" /></summary>
    {indisponivel ? <p>Agregação indisponível nesta consulta.</p> : <>
      <div className="gerencial-tabela"><table><thead><tr>{colunas.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead><tbody>
        {itens.slice(inicio, inicio + 7).map(item => <tr key={identificar(item)}>{render(item)}</tr>)}
      </tbody></table></div>
      {!itens.length && <p>Nenhum registro encontrado nesta seleção.</p>}
      <footer className="clientes-rodape listagem-paginacao"><span role="status">{itens.length ? `Mostrando ${inicio + 1}–${Math.min(inicio + 7, itens.length)} de ${itens.length} ${itens.length === 1 ? 'registro' : 'registros'}` : '0 registros'}</span>
        <span>Página {pagina} de {paginas}</span><PaginacaoListagem rotulo={`Paginação de ${tipo}`} pagina={pagina} total={paginas} mudar={n => setEstado({ chave, pagina: n })} /></footer>
    </>}
  </details>;
}

export function Desempenho({ dados, inicio, fim, expediente, erroExpediente, filtros, aoFiltrar, chaveFiltros }: {
  dados: Resumo; inicio: string; fim: string; expediente: SemanaHorario | null; erroExpediente: boolean;
  filtros: Filtros; aoFiltrar: (patch: Partial<Filtros>) => void; chaveFiltros: string;
}) {
  const [buscaServicos, setBuscaServicos] = useState(filtros.busca);
  const [ordemServicos, setOrdemServicos] = useState(filtros.ordem);
  const [buscaProdutos, setBuscaProdutos] = useState('');
  const [ordemProdutos, setOrdemProdutos] = useState('quantidade');
  const [produtosAplicados, setProdutosAplicados] = useState({ busca: '', ordem: 'quantidade' });
  const profissionaisRef = useRef<HTMLDetailsElement>(null);
  const servicosRef = useRef<HTMLDetailsElement>(null);
  const produtosRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => { setBuscaServicos(filtros.busca); }, [filtros.busca]);
  useEffect(() => { setOrdemServicos(filtros.ordem); }, [filtros.ordem]);
  const valores = dados.indicadores;
  const equipe = [...dados.profissionais].filter(p => p.id !== null).sort((a, b) =>
    (filtros.ordem_equipe === 'concluidos' ? b.concluidos - a.concluidos : Number(b.faturado) - Number(a.faturado)) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const semProfissional = dados.profissionais.find(p => p.id === null);
  const servicos = ordenar(dados.servicos, filtros.ordem);
  const produtos = ordenar((dados.produtos ?? []).filter(p => p.nome.toLocaleLowerCase('pt-BR').includes(produtosAplicados.busca.trim().toLocaleLowerCase('pt-BR'))), produtosAplicados.ordem);
  const estados = dados.desempenho?.estados_agenda;
  const distribuicaoCompleta = estados !== undefined && Object.values(estados).reduce((s, n) => s + n, 0) === valores.agendamentos;
  const proporcao = (n: number | undefined) => n === undefined || valores.agendamentos === 0 ? '—' : taxa(String(n / valores.agendamentos * 100));
  const pendentes = distribuicaoCompleta ? estados.pendente ?? 0 : undefined;
  const situacoes: Record<string, { nome: string; cor: string }> = {
    concluido: { nome: 'Concluídos', cor: '#a8dcc5' }, cancelado: { nome: 'Cancelados', cor: '#dba3a3' },
    nao_compareceu: { nome: 'Faltas', cor: '#d3bd7e' }, pendente: { nome: 'Pendentes', cor: '#6c7782' },
    aguardando: { nome: 'Aguardando', cor: '#8b97a3' }, em_atendimento: { nome: 'Em atendimento', cor: '#96b4cb' },
  };
  return <div className="gerencial-desempenho">
    <dl className="gerencial-indicadores gerencial-indicadores-resumo">{[
      ['Atendimentos concluídos', quantidade(valores.concluidos), 'task_alt', 'Pela data do atendimento'],
      ['Serviços realizados', quantidade(dados.desempenho?.servicos_realizados), 'content_cut', 'Itens ativos em atendimentos concluídos; inclui cortesias'],
      ['Produtos vendidos', quantidade(dados.desempenho?.produtos_vendidos), 'package', 'Unidades nas comandas fechadas; inclui cortesias'],
      ['Taxa de cancelamento', taxa(valores.taxa_cancelamento), 'event_busy', 'Cancelados sobre os agendamentos do período'],
    ].map(([nome, valor, icone, explicacao]) => <div key={nome}><dt><span className="gerencial-indicador-icone"><Icone nome={icone} /></span><span>{nome}</span><span className="gerencial-ajuda" tabIndex={0} title={explicacao} aria-label={explicacao}><Icone nome="info" /></span></dt><dd className={valor === 'Indisponível' ? 'gerencial-indisponivel' : ''}>{valor}</dd><small>{explicacao}</small></div>)}</dl>
    {!!dados.desempenho?.atendimentos_sem_base_servicos && <p className="gerencial-nota">Serviços realizados indisponíveis: há atendimentos concluídos sem uma comanda compatível para conferir os itens.</p>}

    <Ranking titulo="Desempenho dos profissionais" comIniciais tipoQuantidade="atendimentos" porQuantidade={filtros.ordem_equipe === 'concluidos'}
      itens={equipe.filter(p => p.concluidos > 0 || Number(p.faturado) > 0).slice(0, 5).map(p => ({ id: p.id!, nome: p.nome, quantidade: p.concluidos, valor: p.faturado }))}
      aoVer={() => verRelatorio(profissionaisRef)} controles={<label className="gerencial-ordem-profissionais">Ordenar por<select aria-label="Ordenar profissionais" value={filtros.ordem_equipe === 'concluidos' ? 'concluidos' : 'faturado'} onChange={e => aoFiltrar({ ordem_equipe: e.target.value })}><option value="faturado">Faturamento</option><option value="concluidos">Atendimentos</option></select></label>}
      rodape={<>
        {semProfissional && <footer className="gerencial-sem-profissional"><Icone nome="storefront" /><div><strong>Vendas sem profissional vinculado</strong></div><span>Faturamento <b>{moeda(semProfissional.faturado)}</b></span><span>Recebido líquido <b>{moeda(semProfissional.recebido_liquido)}</b></span></footer>}
        <p className="gerencial-nota">Bases por período e atribuição. <AjudaGerencial rotulo="Sobre as bases dos indicadores profissionais" texto="Atendimentos seguem a data da agenda. Faturamento e ticket seguem os fechamentos financeiros; caixa segue recebimentos e estornos efetivos. A atribuição financeira segue o responsável da comanda; comissões seguem o profissional dos eventos e a data de origem. O ticket usa apenas atendimentos com fechamento, incluindo cortesias. Vendas sem profissional são mantidas separadas do ranking e preservadas nos relatórios financeiros." /></p>
      </>} />
    <Relatorio titulo="Relatório detalhado por profissional" tipo="profissionais" itens={equipe} referencia={profissionaisRef} chave={chaveFiltros}
      identificar={p => p.id!} colunas={['Profissional', 'Atendimentos', 'Faturamento', 'Recebido líquido', 'Ticket médio', 'Total de comissões', 'Comissões pagas']}
      render={p => <><th scope="row">{p.nome}</th><td>{quantidade(p.concluidos)}</td><td>{moeda(p.faturado)}</td><td>{moeda(p.recebido_liquido)}</td><td title={`${p.base_ticket ?? '—'} ${p.base_ticket === 1 ? 'atendimento' : 'atendimentos'} com fechamento`}>{p.ticket_medio === null ? 'Sem base' : moeda(p.ticket_medio)}</td><td>{moeda(p.gerada)}</td><td>{moeda(p.paga)}</td></>} />

    <Movimento dias={dados.dias} horarios={dados.horarios} inicio={inicio} fim={fim} expediente={expediente} erroExpediente={erroExpediente} integrado mapaCalor={dados.desempenho?.movimento} />

    <div className="gerencial-rankings-duplos"><div>
      <Ranking titulo="Ranking de serviços" itens={servicos.slice(0, 5).map(p => ({ ...p, valor: p.faturado }))} porQuantidade={filtros.ordem === 'quantidade'} aoVer={() => verRelatorio(servicosRef)}
        controles={<form className="gerencial-filtros-locais" onSubmit={e => { e.preventDefault(); aoFiltrar({ busca: buscaServicos, ordem: ordemServicos }); }}><label>Buscar serviço<input type="search" maxLength={100} value={buscaServicos} onChange={e => setBuscaServicos(e.target.value)} /></label><label>Ordenar serviços<select aria-label="Ordenar serviços" value={ordemServicos} onChange={e => setOrdemServicos(e.target.value)}><option value="quantidade">Quantidade</option><option value="faturado">Faturamento</option></select></label><button type="submit">Aplicar</button></form>} />
      <Relatorio titulo="Relatório detalhado de serviços" tipo="serviços" itens={servicos} referencia={servicosRef} chave={chaveFiltros} identificar={p => p.id} colunas={['Serviço', 'Quantidade', 'Faturamento']} render={p => <><th scope="row">{p.nome}</th><td>{quantidade(p.quantidade)}</td><td>{moeda(p.faturado)}</td></>} />
    </div><div>
      <Ranking titulo="Ranking de produtos" itens={produtos.slice(0, 5).map(p => ({ ...p, valor: p.faturado }))} indisponivel={dados.produtos === undefined} porQuantidade={produtosAplicados.ordem === 'quantidade'} aoVer={() => verRelatorio(produtosRef)}
        controles={<form className="gerencial-filtros-locais" onSubmit={e => { e.preventDefault(); setProdutosAplicados({ busca: buscaProdutos, ordem: ordemProdutos }); }}><label>Buscar produto<input type="search" maxLength={100} value={buscaProdutos} onChange={e => setBuscaProdutos(e.target.value)} /></label><label>Ordenar produtos<select aria-label="Ordenar produtos" value={ordemProdutos} onChange={e => setOrdemProdutos(e.target.value)}><option value="quantidade">Quantidade</option><option value="faturado">Faturamento</option></select></label><button type="submit">Aplicar</button></form>} />
      <Relatorio titulo="Relatório detalhado de produtos" tipo="produtos" itens={produtos} referencia={produtosRef} chave={JSON.stringify([chaveFiltros, produtosAplicados])} indisponivel={dados.produtos === undefined} identificar={p => p.id} colunas={['Produto', 'Quantidade', 'Faturamento']} render={p => <><th scope="row">{p.nome}</th><td>{quantidade(p.quantidade)}</td><td>{moeda(p.faturado)}</td></>} />
    </div></div>
    <p className="gerencial-nota">5 primeiros no ranking · relatórios completos abaixo. <AjudaGerencial rotulo="Sobre os rankings de serviços e produtos" texto="Os rankings consideram quantidades e valores das comandas com fechamento financeiro no período, após descontos e cortesias. A busca de cada seção afeta somente seu ranking e seu relatório. Busca e ordenação são aplicadas juntas pelo botão Aplicar ou pela tecla Enter. As barras seguem o critério de ordenação aplicado; todos os registros permanecem nos relatórios detalhados, em páginas de sete registros." /></p>

    <section className="gerencial-painel gerencial-ocorrencias"><h2>Ocorrências da agenda</h2><p>Cada situação utiliza o estado registrado no atendimento.</p>
      <dl className="gerencial-ocorrencias-indicadores">{[
        { nome: 'Total de agendamentos', n: valores.agendamentos, cor: '#cdd4dc', percentual: proporcao(valores.agendamentos) },
        { nome: 'Concluídos', n: valores.concluidos, cor: situacoes.concluido.cor, percentual: proporcao(valores.concluidos) },
        { nome: 'Pendentes', n: pendentes, cor: '#96b4cb', percentual: proporcao(pendentes) },
        { nome: 'Cancelados', n: valores.cancelados, cor: situacoes.cancelado.cor, percentual: taxa(valores.taxa_cancelamento) },
        { nome: 'Faltas', n: valores.faltas, cor: situacoes.nao_compareceu.cor, percentual: taxa(valores.taxa_falta) },
      ].map(({ nome, n, cor, percentual }) => <div key={nome}><dt>{nome}{nome === 'Pendentes' && <AjudaGerencial rotulo="Quais agendamentos são pendentes" texto="Este indicador considera somente o estado pendente. Aguardando e em atendimento permanecem como estados próprios na barra de distribuição. Todas as proporções usam o total de agendamentos do período. Sem agendamentos, a proporção não é definida." />}</dt><dd style={{ color: cor }}>{quantidade(n)}<small>{percentual}</small></dd></div>)}</dl>
      {!distribuicaoCompleta ? <p>Distribuição de situações indisponível nesta consulta.</p> : !valores.agendamentos ? <p>Sem agendamentos no período.</p> : <><div className="gerencial-ocorrencias-barra" aria-hidden="true">{Object.entries(estados!).map(([status, n]) => <span key={status} style={{ width: `${n / valores.agendamentos * 100}%`, background: situacoes[status]?.cor ?? '#6c7782' }} />)}</div>
        <div className="gerencial-ocorrencias-legenda">{Object.entries(estados!).map(([status, n]) => <span key={status} title={`${situacoes[status]?.nome ?? status}: ${quantidade(n)}`}><i style={{ background: situacoes[status]?.cor ?? '#6c7782' }} />{situacoes[status]?.nome ?? status}: <b>{quantidade(n)}</b></span>)}</div></>}
    </section>
  </div>;
}
