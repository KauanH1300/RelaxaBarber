import { useId, useState } from 'react';
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, Pie, PieChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dinheiro } from './formatacao';

const cores = ['#f8e273', '#a8dcc5'];
const monetario = (valor: unknown) => dinheiro(String(valor));
const estilo = { background: '#24282d', border: '1px solid #ffffff25', borderRadius: 8, color: '#e1e2e8' };
const escala = (v: unknown) => 'R$ ' + Number(v).toLocaleString('pt-BR', { notation: 'compact' });

export function Evolucao({ valores, total, agrupamento, aoAgrupar, comReceita = false, interativa = false }: {
  valores: { periodo: string; faturado: string; recebido_liquido: string; receita_apos_comissoes?: string | null }[];
  total?: string; agrupamento?: string; aoAgrupar?: (valor: string) => void;
  comReceita?: boolean; interativa?: boolean;
}) {
  const [escolha, setModo] = useState<string | null>(null);
  const [ocultas, setOcultas] = useState<string[]>([]);
  const modo = escolha ?? (valores.length <= 7 ? 'barras' : 'linhas');
  const gradiente = useId().replace(/:/g, '');
  const temReceita = comReceita && valores.some(v => v.receita_apos_comissoes != null);
  const dados = valores.map(v => ({ data: v.periodo, faturado: Number(v.faturado), recebido: Number(v.recebido_liquido), receita: v.receita_apos_comissoes == null ? null : Number(v.receita_apos_comissoes) }));
  return <section className="gerencial-painel">
    <header className="gerencial-secao"><div><h2>Evolução financeira</h2>{total !== undefined && <strong className="gerencial-total">{dinheiro(total)}<small> faturados no período</small></strong>}</div><div className="gerencial-chart-controles">
      {aoAgrupar && <select aria-label="Agrupar evolução financeira" value={agrupamento} onChange={e => aoAgrupar(e.target.value)}><option value="dia">Dia</option><option value="semana">Semana</option><option value="mes">Mês</option></select>}
      <div role="group" aria-label="Tipo de gráfico">
      {['linhas', 'barras'].map(tipo => <button type="button" key={tipo} aria-pressed={modo === tipo} onClick={() => setModo(tipo)}>{tipo === 'linhas' ? 'Linhas' : 'Barras'}</button>)}
    </div></div></header>
    <p>Faturamento por fechamento financeiro. Caixa pelas datas efetivas de recebimentos e estornos.</p>
    {dados.length ? <div className="gerencial-chart"><ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={dados} margin={{ top: 10, right: 12, left: 0, bottom: 5 }} barGap={4} barCategoryGap="30%">
        <defs><linearGradient id={gradiente} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={cores[0]} stopOpacity={0.16} /><stop offset="100%" stopColor={cores[0]} stopOpacity={0} /></linearGradient></defs>
        <CartesianGrid stroke="#ffffff10" vertical={false} />
        <XAxis dataKey="data" tickFormatter={v => String(v).slice(5).split('-').reverse().join('/')} stroke="#aab2c1" fontSize={12} minTickGap={28} />
        <YAxis tickFormatter={escala} stroke="#aab2c1" fontSize={11} width={70} />
        <ReferenceLine y={0} stroke="#ffffff35" />
        <Tooltip content={({ active, payload, label }) => active && payload?.length ? <div className="gerencial-tooltip"><strong>{String(label).split('-').reverse().join('/')}</strong>{payload.filter((p, i, todos) => todos.findIndex(v => v.dataKey === p.dataKey) === i).map(p => <div key={String(p.dataKey)}><span style={{ color: p.color }}>{p.name}</span><b>{monetario(p.value)}</b></div>)}</div> : null} />
        {modo === 'linhas' ? <>
          <Area hide={ocultas.includes('faturado')} isAnimationActive={false} dataKey="faturado" name="Faturamento" fill={`url(#${gradiente})`} stroke="none" tooltipType="none" legendType="none" />
          <Line hide={ocultas.includes('faturado')} isAnimationActive={false} name="Faturamento" dataKey="faturado" stroke={cores[0]} strokeWidth={2} dot={dados.length === 1 ? { r: 3 } : false} />
          <Line hide={ocultas.includes('recebido')} isAnimationActive={false} name="Recebido líquido" dataKey="recebido" stroke={cores[1]} strokeWidth={1.5} strokeDasharray="4 4" dot={{ r: 2 }} />
          {temReceita && <Line hide={ocultas.includes('receita')} isAnimationActive={false} name="Receita da barbearia" dataKey="receita" stroke="#91a6bb" strokeWidth={2} dot={{ r: 2 }} connectNulls={false} />}
        </> : <><Bar hide={ocultas.includes('faturado')} isAnimationActive={false} name="Faturamento" dataKey="faturado" fill={cores[0]} maxBarSize={24} radius={[3,3,0,0]} />
          <Bar hide={ocultas.includes('recebido')} isAnimationActive={false} name="Recebido líquido" dataKey="recebido" fill={cores[1]} maxBarSize={24} radius={[3,3,0,0]} />
          {temReceita && <Bar hide={ocultas.includes('receita')} isAnimationActive={false} name="Receita da barbearia" dataKey="receita" fill="#91a6bb" maxBarSize={24} radius={[3,3,0,0]} />}</>}
      </ComposedChart>
    </ResponsiveContainer></div> : <p className="gerencial-vazio">Sem movimentação no período.</p>}
    <div className={`gerencial-legenda ${interativa ? 'gerencial-legenda-interativa' : ''}`}>{[
      ['faturado', 'Faturamento', cores[0]], ['recebido', 'Recebido líquido', cores[1]], ...(temReceita ? [['receita', 'Receita da barbearia', '#91a6bb']] : []),
    ].map(([chave, nome, cor]) => interativa ? <button key={chave} aria-pressed={!ocultas.includes(chave)} title={`Mostrar ou ocultar ${nome.toLowerCase()}`} onClick={() => setOcultas(v => v.includes(chave) ? v.filter(c => c !== chave) : [...v, chave])}><i style={{ background: cor }} />{nome}</button> : <span key={chave}><i style={{ background: cor }} />{nome}</span>)}</div>
  </section>;
}

export function Barras({ titulo, dados, moeda = false, indisponivel = false }: {
  titulo: string; dados: { nome: string; valor: number }[]; moeda?: boolean; indisponivel?: boolean;
}) {
  return <section className="gerencial-painel"><h2>{titulo}</h2>
    {indisponivel ? <p className="gerencial-vazio">Agregação indisponível nesta consulta. Atualize o relatório.</p>
      : dados.some(d => d.valor !== 0) ? <div className="gerencial-chart"><ResponsiveContainer width="100%" height="100%">
        <BarChart layout="vertical" data={dados} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid stroke="#ffffff10" horizontal={false} />
          <XAxis type="number" allowDecimals={moeda} stroke="#aab2c1" fontSize={11} tickFormatter={moeda ? escala : String} />
          <YAxis type="category" dataKey="nome" width={110} stroke="#aab2c1" fontSize={11} />
          <Tooltip formatter={v => moeda ? monetario(v) : String(v)} contentStyle={estilo} cursor={{ fill: '#ffffff08' }} />
          <Bar isAnimationActive={false} dataKey="valor" name={moeda ? 'Valor' : 'Atendimentos'} fill={cores[0]} radius={[0, 3, 3, 0]} />
        </BarChart>
      </ResponsiveContainer></div> : <p className="gerencial-vazio">Nenhuma movimentação nesta seleção.</p>}
  </section>;
}

export function Rosca({ titulo, descricao, dados, nota }: { titulo: string; descricao: string; dados?: { nome: string; valor: number }[]; nota?: string }) {
  const total = dados?.reduce((s, d) => s + d.valor, 0) ?? 0;
  return <section className="gerencial-painel"><h2>{titulo}</h2>
    <p>{descricao}</p>
    {!dados ? <p className="gerencial-vazio">Agregação indisponível nesta consulta. Atualize o relatório.</p>
      : dados.every(d => !d.valor) ? <p className="gerencial-vazio">Sem faturamento no período.</p>
      : <><div className="gerencial-rosca"><div className="gerencial-rosca-centro"><small>Faturamento</small><strong>{dinheiro(String(total))}</strong></div><ResponsiveContainer width="100%" height="100%">
        <PieChart><Pie isAnimationActive={false} data={dados} nameKey="nome" dataKey="valor" innerRadius="72%" outerRadius="90%" paddingAngle={dados.every(d => d.valor > 0) ? 3 : 0} cornerRadius={4} stroke="none">
          {dados.map((d, i) => <Cell key={d.nome} fill={cores[i]} />)}
        </Pie><Tooltip formatter={monetario} contentStyle={estilo} /></PieChart>
      </ResponsiveContainer></div><div className="gerencial-composicao-legenda">{dados.map((d, i) => <div key={d.nome}><span><i style={{ background: cores[i] }} />{d.nome}</span><b>{dinheiro(String(d.valor))}</b><small>{(d.valor / total * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</small></div>)}</div></>}
    {nota && <p className="gerencial-nota">{nota}</p>}
  </section>;
}

export function Composicao({ valores }: { valores?: { servicos: string; produtos: string } }) {
  return <Rosca titulo="Composição do faturamento" descricao="Comandas fechadas no período, após descontos e cortesias."
    dados={valores && [{ nome: 'Serviços', valor: Number(valores.servicos) }, { nome: 'Produtos', valor: Number(valores.produtos) }]} />;
}
