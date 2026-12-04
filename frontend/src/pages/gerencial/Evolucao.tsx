import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, Pie, PieChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dinheiro } from './formatacao';

const cores = ['#f8e273', '#a8dcc5'];
const monetario = (valor: unknown) => dinheiro(String(valor));
const estilo = { background: '#24282d', border: '1px solid #ffffff25', borderRadius: 8, color: '#e1e2e8' };
const escala = (v: unknown) => 'R$ ' + Number(v).toLocaleString('pt-BR', { notation: 'compact' });

export function Evolucao({ valores }: { valores: { periodo: string; faturado: string; recebido_liquido: string }[] }) {
  const [modo, setModo] = useState('linhas');
  const dados = valores.map(v => ({ data: v.periodo, faturado: Number(v.faturado), recebido: Number(v.recebido_liquido) }));
  return <section className="gerencial-painel">
    <header className="gerencial-secao"><h2>Evolução financeira</h2><div role="group" aria-label="Tipo de gráfico">
      {['linhas', 'barras'].map(tipo => <button type="button" key={tipo} aria-pressed={modo === tipo} onClick={() => setModo(tipo)}>{tipo === 'linhas' ? 'Linhas' : 'Barras'}</button>)}
    </div></header>
    <p>Faturamento por fechamento financeiro. Caixa pelas datas efetivas de recebimentos e estornos.</p>
    {dados.length ? <div className="gerencial-chart"><ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={dados} margin={{ top: 10, right: 12, left: 12, bottom: 5 }}>
        <CartesianGrid stroke="#ffffff10" vertical={false} />
        <XAxis dataKey="data" tickFormatter={v => String(v).slice(5).split('-').reverse().join('/')} stroke="#aab2c1" fontSize={12} minTickGap={28} />
        <YAxis tickFormatter={escala} stroke="#aab2c1" fontSize={11} width={70} />
        <ReferenceLine y={0} stroke="#ffffff35" />
        <Tooltip formatter={monetario} labelFormatter={v => String(v).split('-').reverse().join('/')} contentStyle={estilo} />
        <Legend />
        {modo === 'linhas' ? <>
          <Line isAnimationActive={false} name="Faturamento" dataKey="faturado" stroke={cores[0]} strokeWidth={3} dot={false} />
          <Line isAnimationActive={false} name="Recebido líquido" dataKey="recebido" stroke={cores[1]} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 2 }} />
        </> : <><Bar isAnimationActive={false} name="Faturamento" dataKey="faturado" fill={cores[0]} />
          <Bar isAnimationActive={false} name="Recebido líquido" dataKey="recebido" fill={cores[1]} /></>}
      </ComposedChart>
    </ResponsiveContainer></div> : <p className="gerencial-vazio">Sem movimentação no período.</p>}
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
          <XAxis type="number" stroke="#aab2c1" fontSize={11} tickFormatter={moeda ? escala : String} />
          <YAxis type="category" dataKey="nome" width={110} stroke="#aab2c1" fontSize={11} />
          <Tooltip formatter={v => moeda ? monetario(v) : String(v)} contentStyle={estilo} cursor={{ fill: '#ffffff08' }} />
          <Bar isAnimationActive={false} dataKey="valor" name={moeda ? 'Valor' : 'Atendimentos'} fill={cores[0]} radius={[0, 3, 3, 0]} />
        </BarChart>
      </ResponsiveContainer></div> : <p className="gerencial-vazio">Nenhuma movimentação nesta seleção.</p>}
  </section>;
}

export function Composicao({ valores }: { valores?: { servicos: string; produtos: string } }) {
  const dados = valores && [{ nome: 'Serviços', valor: Number(valores.servicos) }, { nome: 'Produtos', valor: Number(valores.produtos) }];
  return <section className="gerencial-painel"><h2>Composição do faturamento</h2>
    <p>Comandas fechadas no período, após descontos e cortesias.</p>
    {!dados ? <p className="gerencial-vazio">Agregação indisponível nesta consulta. Atualize o relatório.</p>
      : dados.every(d => !d.valor) ? <p className="gerencial-vazio">Sem faturamento no período.</p>
      : <div className="gerencial-chart"><ResponsiveContainer width="100%" height="100%">
        <PieChart><Pie isAnimationActive={false} data={dados} nameKey="nome" dataKey="valor" innerRadius="50%" outerRadius="78%" paddingAngle={2}>
          {dados.map((d, i) => <Cell key={d.nome} fill={cores[i]} />)}
        </Pie><Tooltip formatter={monetario} contentStyle={estilo} /><Legend /></PieChart>
      </ResponsiveContainer></div>}
  </section>;
}
