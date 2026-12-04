import { Link } from 'react-router-dom';
import { useEffect, useId, useState } from 'react';
import { Icone } from '../../components/Icone';
import { PaginacaoListagem } from '../../components/PaginacaoListagem';
import { Composicao, Evolucao, Rosca } from './Evolucao';
import { Pagamentos } from './ResumoVisual';
import { dinheiro } from './formatacao';
import type { Resumo } from './Gerencial';

export type ValoresFinanceiros = {
  bruto: string; descontos_cortesias: string; faturado: string; recebido: string;
  estornos: string; recebido_liquido: string; comissoes_vendas: string | null;
  receita_apos_comissoes: string | null; comandas_comissao_indisponivel: number;
};
const moeda = (valor: string | null | undefined) => valor == null ? 'Indisponível' : dinheiro(valor);
const colunas = ['Período', 'Faturamento bruto', 'Descontos e cortesias', 'Faturamento', 'Recebimentos', 'Estornos', 'Recebido líquido', 'Comissões das vendas fechadas', 'Receita da barbearia'];
const campos = ['bruto', 'descontos_cortesias', 'faturado', 'recebido', 'estornos', 'recebido_liquido', 'comissoes_vendas', 'receita_apos_comissoes'] as const;

export function Financeiro({ dados, agrupamento, aoAgrupar, chaveFiltros }: { dados: Resumo; agrupamento: string; aoAgrupar: (valor: string) => void; chaveFiltros: string }) {
  const financeiro = dados.financeiro;
  const ajudaId = useId();
  const periodos: (Partial<ValoresFinanceiros> & { periodo: string })[] = dados.financeiro_periodos ?? dados.periodos;
  const [ocultarSemMovimento, setOcultarSemMovimento] = useState(false);
  const [paginacao, setPaginacao] = useState({ chave: chaveFiltros, pagina: 1 });
  useEffect(() => { setPaginacao({ chave: chaveFiltros, pagina: 1 }); }, [chaveFiltros]);
  const filtrados = ocultarSemMovimento ? periodos.filter(p => !campos.every(c => {
    const valor = p[c];
    return typeof valor === 'string' && /^-?0+(?:\.0+)?$/.test(valor);
  })) : periodos;
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / 7));
  const pagina = paginacao.chave === chaveFiltros ? Math.min(paginacao.pagina, totalPaginas) : 1;
  const inicio = (pagina - 1) * 7;
  const visiveis = filtrados.slice(inicio, inicio + 7);
  const mudarPagina = (numero: number) => setPaginacao({ chave: chaveFiltros, pagina: numero });
  const cards = [
    ['Faturamento bruto', financeiro?.bruto, 'receipt_long', 'Antes dos descontos e cortesias', 'Valor bruto dos itens das comandas com fechamento financeiro registrado no período.'],
    ['Descontos e cortesias', financeiro?.descontos_cortesias, 'credit_card_off', 'Reduções nas mesmas vendas', 'Diferença entre o valor bruto e o faturamento das mesmas comandas, incluindo descontos de itens, descontos gerais e cortesias.'],
    ['Faturamento', financeiro?.faturado, 'payments', 'Após descontos e cortesias', 'Comandas com fechamento financeiro registrado no período, após as reduções aplicadas.'],
    ['Recebido líquido', financeiro?.recebido_liquido, 'credit_card', 'Recebimentos menos estornos', 'Recebimentos por data efetiva menos estornos por data efetiva. Pode incluir vendas originadas em outros períodos.'],
    ['A receber dos clientes', dados.a_receber_clientes, 'schedule', 'Saldo atual por origem no período', 'Posição atual das comandas originadas no período. Possui base temporal diferente do faturamento por fechamento. A ausência de verificação financeira impede afirmar o saldo.'],
    ['Comissões das vendas fechadas', financeiro?.comissoes_vendas, 'group', 'Das mesmas comandas faturadas', 'Comissões geradas de todos os profissionais nas mesmas vendas que compõem o faturamento, pelos eventos históricos da operação de fechamento. Não depende de liberação ou repasse.'],
    ['Comissões a pagar', dados.comissoes_a_pagar, 'person', 'Liberadas e ainda não repassadas', 'Saldo atual das comissões por origem no período, incluindo valores já consolidados em fechamentos de repasse.'],
    ['Receita da barbearia', financeiro?.receita_apos_comissoes, 'storefront', 'Antes das demais despesas', 'Faturamento menos as comissões geradas nas mesmas vendas. Não representa lucro líquido e não desconta despesas operacionais.'],
  ];
  const distribuicao = financeiro?.comissoes_vendas != null && financeiro.receita_apos_comissoes != null
    ? [{ nome: 'Comissões dos profissionais', valor: Number(financeiro.comissoes_vendas) }, { nome: 'Barbearia antes das despesas', valor: Number(financeiro.receita_apos_comissoes) }] : undefined;
  return <div className="gerencial-financeiro">
    <dl className="gerencial-indicadores gerencial-indicadores-resumo">{cards.map(([nome, valor, icone, complemento, explicacao], i) => <div key={nome} className={i === 2 || i === 7 ? 'gerencial-indicador-destaque' : ''}>
      <dt><span className="gerencial-indicador-icone"><Icone nome={icone!} /></span><span>{nome}</span><span className="gerencial-ajuda" tabIndex={0} title={explicacao!} aria-label={explicacao!}><Icone nome="info" /></span></dt>
      <dd className={valor == null ? 'gerencial-indisponivel' : ''}>{moeda(valor)}</dd><small>{complemento}</small>
    </div>)}</dl>
    {!!dados.comandas_sem_verificacao && <p className="gerencial-nota">Saldo a receber indisponível: {dados.comandas_sem_verificacao} {dados.comandas_sem_verificacao === 1 ? 'comanda aguarda' : 'comandas aguardam'} verificação financeira.</p>}
    {!!financeiro?.comandas_comissao_indisponivel && <p className="gerencial-nota" role="status">Comissões das vendas fechadas e receita da barbearia indisponíveis: {financeiro.comandas_comissao_indisponivel} {financeiro.comandas_comissao_indisponivel === 1 ? 'comanda não possui' : 'comandas não possuem'} vínculo histórico completo com o fechamento. Trechos sem vínculo não são preenchidos com zero.</p>}
    <div className="gerencial-ajuda-financeira"><button type="button" className="gerencial-link" popoverTarget={ajudaId} aria-haspopup="dialog" aria-controls={ajudaId}><Icone nome="info" />Como ler os valores</button></div>
    <div id={ajudaId} popover="auto" role="dialog" aria-labelledby={`${ajudaId}-titulo`} className="gerencial-financeiro-popover">
      <header><h2 id={`${ajudaId}-titulo`}>Como ler os valores</h2><button type="button" popoverTarget={ajudaId} popoverTargetAction="hide" aria-label="Fechar explicações financeiras"><Icone nome="close" /></button></header>
      <p><strong>Vendas:</strong> data do fechamento financeiro. Descontos, cortesias e comissões das vendas fechadas pertencem às mesmas comandas.</p>
      <p><strong>Caixa:</strong> datas efetivas de recebimentos e estornos, incluindo movimentações de vendas de outros períodos.</p>
      <p><strong>Saldos:</strong> posição atual por origem das comandas e comissões no período selecionado.</p>
      <p>O filtro de profissional das vendas e do caixa segue o responsável pela comanda. As comissões das vendas fechadas incluem todos os profissionais dessas comandas. O resumo de comissões por origem segue o profissional dos eventos.</p>
    </div>
    <Evolucao valores={dados.financeiro_periodos ?? dados.periodos} total={financeiro?.faturado} agrupamento={agrupamento} aoAgrupar={aoAgrupar} comReceita interativa />
    <div className="gerencial-graficos gerencial-financeiro-distribuicoes">
      <Rosca titulo="Distribuição do faturamento" descricao="Comissões e valor restante das mesmas vendas faturadas." dados={distribuicao}
        nota="O valor restante ainda não considera os demais custos e despesas da barbearia." />
      <Composicao valores={dados.composicao} />
      <Pagamentos formas={dados.formas_pagamento} />
    </div>
    <section className="gerencial-painel gerencial-demonstrativo"><h2>Demonstrativo financeiro</h2><p>Vendas por fechamento financeiro e caixa por data efetiva. Comissões sobre as mesmas vendas, antes de repasses.</p>
      <label className="gerencial-ocultar-periodos"><input type="checkbox" checked={ocultarSemMovimento} onChange={e => { setOcultarSemMovimento(e.target.checked); mudarPagina(1); }} />Ocultar períodos sem movimentação</label>
      <div className="gerencial-tabela" tabIndex={0} role="region" aria-label="Demonstrativo financeiro com rolagem horizontal"><table><thead><tr>{colunas.map(c => <th scope="col" key={c}>{c}</th>)}</tr></thead>
        <tbody>{visiveis.map(p => <tr key={p.periodo}><th scope="row">{p.periodo.split('-').reverse().join('/')}</th>
          {campos.map(c => <td key={c}>{moeda(p[c])}</td>)}</tr>)}</tbody>
        <tfoot><tr><th scope="row">Total do período</th>{campos.map(c => <td key={c}>{moeda(financeiro?.[c])}</td>)}</tr></tfoot>
      </table></div>
      {!filtrados.length && <p>{ocultarSemMovimento ? 'Nenhum período com movimentação ou indicadores indisponíveis nesta seleção.' : 'Nenhum período disponível nesta seleção.'}</p>}
      <footer className="clientes-rodape listagem-paginacao">
        <span role="status">{filtrados.length ? `Mostrando ${inicio + 1}–${inicio + visiveis.length} de ${filtrados.length} ${filtrados.length === 1 ? 'registro' : 'registros'}` : '0 registros'}{ocultarSemMovimento && ` · ${periodos.length - filtrados.length} ${periodos.length - filtrados.length === 1 ? 'período oculto' : 'períodos ocultos'}`}</span>
        <span>Página {pagina} de {totalPaginas}</span>
        <PaginacaoListagem rotulo="Paginação do demonstrativo financeiro" pagina={pagina} total={totalPaginas} mudar={mudarPagina} />
      </footer>
    </section>
    <section className="gerencial-painel"><header className="gerencial-secao"><h2>Comissões</h2><Link className="gerencial-link" to="/repasses">Consultar Repasses <Icone nome="arrow_forward" /></Link></header>
      <p>Posição atual por origem no período. Valores pagos líquidos de estornos de repasse. Este resumo possui base diferente das comissões das vendas fechadas.</p>
      <dl className="gerencial-indicadores">{[
        ['Total de comissões geradas', dados.comissoes.gerada], ['Comissões aguardando recebimento', dados.comissoes_aguardando_cliente],
        ['Comissões a pagar', dados.comissoes_a_pagar], ['Comissões pagas', dados.comissoes.paga],
      ].map(([nome, valor]) => <div key={nome}><dt>{nome}</dt><dd>{moeda(valor)}</dd></div>)}</dl>
    </section>
  </div>;
}
