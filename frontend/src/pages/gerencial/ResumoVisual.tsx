import { Icone } from '../../components/Icone';
import { dinheiro } from './formatacao';
import type { SemanaHorario } from '../../services/horarios';

const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const percentual = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
const atendimentos = (v: number) => `${numero(v)} ${v === 1 ? 'atendimento' : 'atendimentos'}`;

export function Ranking({ titulo, itens, aoVer, indisponivel = false, porQuantidade = false }: {
  titulo: string; itens: { id: string; nome: string; quantidade: number; valor: string }[];
  aoVer: () => void; indisponivel?: boolean; porQuantidade?: boolean;
}) {
  const medida = (item: typeof itens[number]) => porQuantidade ? item.quantidade : Number(item.valor);
  const maximo = Math.max(...itens.map(medida), 0);
  return <section className="gerencial-painel gerencial-ranking"><header className="gerencial-secao"><h2>{titulo}</h2><button className="gerencial-link" onClick={aoVer}>Ver relatório <Icone nome="arrow_forward" /></button></header>
    {!itens.length ? <p className="gerencial-vazio">{indisponivel ? 'Ranking indisponível nesta consulta.' : 'Sem movimentação no período.'}</p> : <ol>{itens.map((item, i) => <li key={item.id}>
      <span className="gerencial-posicao">{String(i + 1).padStart(2, '0')}</span><div className="gerencial-ranking-corpo"><div><strong title={item.nome}>{item.nome}</strong><b>{dinheiro(item.valor)}</b></div>
        <small>{titulo.includes('Profission') ? atendimentos(item.quantidade) : `${numero(item.quantidade)} ${item.quantidade === 1 ? 'unidade' : 'unidades'}`}</small><div className="gerencial-trilho" aria-hidden="true"><span style={{ width: `${maximo ? medida(item) / maximo * 100 : 0}%` }} /></div>
      </div></li>)}</ol>}
  </section>;
}

export function Pagamentos({ formas }: { formas?: { forma: string; recebido: string }[] }) {
  const nomes: Record<string, string> = { pix: 'Pix', dinheiro: 'Dinheiro', credito: 'Crédito', debito: 'Débito', transferencia: 'Transferência' };
  const itens = [...(formas ?? [])].sort((a, b) => Number(b.recebido) - Number(a.recebido));
  const total = itens.reduce((s, i) => s + Number(i.recebido), 0);
  return <section className="gerencial-painel gerencial-pagamentos"><header className="gerencial-secao"><h2>Formas de pagamento</h2><small>Recebimentos brutos</small></header>
    {formas === undefined ? <p className="gerencial-vazio">Agregação indisponível nesta consulta.</p> : !total ? <p className="gerencial-vazio">Sem recebimentos no período.</p> : <>
      <strong className="gerencial-total">{dinheiro(String(total))}<small> recebidos</small></strong>
      <ul>{itens.map(item => <li key={item.forma}><span className="gerencial-metodo-icone"><Icone nome={item.forma === 'pix' ? 'pix' : item.forma === 'dinheiro' ? 'payments' : 'credit_card'} /></span>
        <div><div className="gerencial-metodo-rotulo"><strong>{nomes[item.forma] ?? item.forma}</strong><b>{dinheiro(item.recebido)}</b><small>{percentual(Number(item.recebido) / total * 100)}</small></div>
          <div className="gerencial-trilho" aria-hidden="true"><span style={{ width: `${Number(item.recebido) / total * 100}%` }} /></div></div>
      </li>)}</ul></>}
    <p className="gerencial-nota">Por data de recebimento. Estornos no relatório financeiro.</p>
  </section>;
}

export function Movimento({ dias, horarios, inicio, fim, expediente, erroExpediente, aoVer }: {
  dias: Record<string, number>; horarios: Record<string, number>; inicio: string; fim: string;
  expediente: SemanaHorario | null; erroExpediente: boolean; aoVer: () => void;
}) {
  const nomes = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const total = Object.values(dias).reduce((s, n) => s + n, 0);
  const maxDia = Math.max(...Object.values(dias), 0);
  const maxHora = Math.max(...Object.values(horarios), 1);
  const todosHorarios = Array.from({ length: 24 }, (_, i) => i);
  const diasPeriodo = new Set<number>();
  const data = new Date(inicio + 'T12:00:00Z');
  const ultima = new Date(fim + 'T12:00:00Z');
  while (data <= ultima && diasPeriodo.size < 7) { diasPeriodo.add((data.getUTCDay() + 6) % 7); data.setUTCDate(data.getUTCDate() + 1); }
  const segundos = (valor: string) => valor.split(':').reduce((s, n, i) => s + Number(n) * [3600, 60, 1][i], 0);
  const faixas = expediente?.configurado ? expediente.dias.filter(d => diasPeriodo.has(d.dia_semana) && !d.fechado && d.hora_inicio && d.hora_fim) : [];
  const horasAbertas = new Set(todosHorarios.filter(h => faixas.some(d => h * 3600 < segundos(d.hora_fim!) && (h + 1) * 3600 > segundos(d.hora_inicio!))));
  const horas = expediente?.configurado ? todosHorarios.filter(h => horasAbertas.has(h) || (horarios[h] ?? 0) > 0) : todosHorarios;
  const foraExpediente = (h: number) => !!expediente?.configurado && !horasAbertas.has(h) && (horarios[h] ?? 0) > 0;
  const picosDias = nomes.filter((_, i) => dias[i] === maxDia);
  const picosHoras = horas.filter(i => horarios[i] === maxHora);
  return <section className="gerencial-painel gerencial-movimento"><header className="gerencial-secao"><div><h2>Movimento da barbearia</h2><p>Atendimentos concluídos por data e horário agendados.</p></div><button className="gerencial-link" onClick={aoVer}>Ver desempenho <Icone nome="arrow_forward" /></button></header>
    {!total ? <p className="gerencial-vazio">Sem atendimentos concluídos no período.</p> : <div className="gerencial-movimento-grid"><div><h3>Dia da semana</h3><div className="gerencial-dias">{nomes.map((nome, i) => <div key={nome} title={`${nome}: ${atendimentos(dias[i] ?? 0)}`}><b>{numero(dias[i] ?? 0)}</b><div><span style={{ height: `${(dias[i] ?? 0) / maxDia * 100}%` }} /></div><small>{nome}</small></div>)}</div>
      <p className="gerencial-nota">{total >= 3 && picosDias.length === 1 ? `Maior volume: ${picosDias[0]}, com ${atendimentos(maxDia)}.` : 'Sem concentração suficiente para destacar um dia.'}</p></div>
      <div><h3>Horário do atendimento</h3><div className="gerencial-horas">{horas.map(h => <div key={h} className={foraExpediente(h) ? 'gerencial-hora-extra' : undefined} tabIndex={0} title={`${String(h).padStart(2, '0')}h: ${atendimentos(horarios[h] ?? 0)}${foraExpediente(h) ? ' · Fora das faixas do expediente atual' : ''}`} style={{ background: `rgba(168,220,197,${0.06 + (horarios[h] ?? 0) / maxHora * 0.54})` }}><small>{String(h).padStart(2, '0')}</small><b>{numero(horarios[h] ?? 0)}</b></div>)}</div>
      <p className="gerencial-nota">{total >= 3 && picosHoras.length === 1 ? `Maior volume às ${picosHoras[0]}h, com ${atendimentos(maxHora)}.` : 'Sem concentração suficiente para destacar um horário.'} Contagens do período, sem projeções.</p>
      <p className="gerencial-nota">{expediente?.configurado ? 'Expediente atual nos dias do período. Registros fora dessas faixas também são exibidos.' : erroExpediente ? 'Não foi possível consultar o expediente. Todos os horários estão visíveis.' : expediente ? 'Expediente não configurado. Todos os horários estão visíveis.' : 'Consultando expediente. Todos os horários estão visíveis.'}</p></div>
    </div>}
  </section>;
}
