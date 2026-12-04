import { Icone } from '../../components/Icone';
import { dinheiro } from './formatacao';
import type { SemanaHorario } from '../../services/horarios';
import type { ReactNode } from 'react';
import { AjudaGerencial } from './AjudaGerencial';

const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const percentual = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
const atendimentos = (v: number) => `${numero(v)} ${v === 1 ? 'atendimento' : 'atendimentos'}`;

export function Ranking({ titulo, itens, aoVer, indisponivel = false, porQuantidade = false, controles, comIniciais = false, tipoQuantidade, rodape }: {
  titulo: string; itens: { id: string; nome: string; quantidade: number; valor: string }[];
  aoVer: () => void; indisponivel?: boolean; porQuantidade?: boolean;
  controles?: ReactNode; comIniciais?: boolean; tipoQuantidade?: 'atendimentos' | 'unidades';
  rodape?: ReactNode;
}) {
  const medida = (item: typeof itens[number]) => porQuantidade ? item.quantidade : Number(item.valor);
  const maximo = Math.max(...itens.map(medida), 0);
  return <section className="gerencial-painel gerencial-ranking"><header className="gerencial-secao"><h2>{titulo}</h2>{controles}<button className="gerencial-link" onClick={aoVer}>Ver relatório <Icone nome="arrow_forward" /></button></header>
    {!itens.length ? <p className="gerencial-vazio">{indisponivel ? 'Ranking indisponível nesta consulta.' : 'Sem movimentação no período.'}</p> : <ol>{itens.map((item, i) => <li key={item.id}>
      <span className={comIniciais ? 'gerencial-ranking-avatar' : 'gerencial-posicao'} aria-hidden="true">{comIniciais ? item.nome.trim().split(/\s+/).filter((_, n, nomes) => n === 0 || n === nomes.length - 1).map(n => n[0]).join('').toLocaleUpperCase('pt-BR') : String(i + 1).padStart(2, '0')}</span><div className="gerencial-ranking-corpo"><div><strong title={item.nome}>{item.nome}</strong><b>{dinheiro(item.valor)}</b></div>
        <small>{tipoQuantidade === 'atendimentos' || titulo.includes('Profission') ? atendimentos(item.quantidade) : `${numero(item.quantidade)} ${item.quantidade === 1 ? 'unidade' : 'unidades'}`}</small><div className="gerencial-trilho" aria-hidden="true"><span style={{ width: `${maximo ? medida(item) / maximo * 100 : 0}%` }} /></div>
      </div></li>)}</ol>}
    {rodape}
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

export function Movimento({ dias, horarios, inicio, fim, expediente, erroExpediente, aoVer, integrado = false, mapaCalor }: {
  dias: Record<string, number>; horarios: Record<string, number>; inicio: string; fim: string;
  expediente: SemanaHorario | null; erroExpediente: boolean; aoVer?: () => void;
  integrado?: boolean; mapaCalor?: { dia_semana: number; hora: number; quantidade: number }[];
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
  const cruzamento = new Map(mapaCalor?.map(c => [`${c.dia_semana}-${c.hora}`, c.quantidade]));
  const mapaCompleto = mapaCalor !== undefined && cruzamento.size === mapaCalor.length && mapaCalor.reduce((s, c) => s + c.quantidade, 0) === total;
  const maxCelula = Math.max(...(mapaCalor ?? []).map(c => c.quantidade), 1);
  return <section className="gerencial-painel gerencial-movimento"><header className="gerencial-secao"><div><h2>Movimento da barbearia</h2><p>Atendimentos concluídos por data e horário agendados.</p></div>{aoVer && <button className="gerencial-link" onClick={aoVer}>Ver desempenho <Icone nome="arrow_forward" /></button>}</header>
    {!total ? <p className="gerencial-vazio">Sem atendimentos concluídos no período.</p> : <div className="gerencial-movimento-grid"><div><h3>Dia da semana</h3><div className="gerencial-dias">{nomes.map((nome, i) => <div key={nome} title={`${nome}: ${atendimentos(dias[i] ?? 0)}`}><b>{numero(dias[i] ?? 0)}</b><div><span style={{ height: `${(dias[i] ?? 0) / maxDia * 100}%` }} /></div><small>{nome}</small></div>)}</div>
      <p className="gerencial-nota">{total >= 3 && picosDias.length === 1 ? `Maior volume: ${picosDias[0]}, com ${atendimentos(maxDia)}.` : 'Sem concentração suficiente para destacar um dia.'}</p></div>
      <div><h3>{integrado ? 'Dia da semana × horário' : 'Horário do atendimento'}</h3>{integrado ? !mapaCompleto ? <p className="gerencial-vazio">Cruzamento entre dias e horários indisponível nesta consulta.</p> : <div className="gerencial-mapa"><table aria-label="Atendimentos concluídos por dia da semana e horário"><thead><tr><th scope="col">Dia</th>{horas.map(h => <th key={h} scope="col">{String(h).padStart(2, '0')}h</th>)}</tr></thead><tbody>{nomes.map((nome, dia) => <tr key={nome}><th scope="row">{nome}</th>{horas.map(h => {
        const qtd = cruzamento.get(`${dia}-${h}`) ?? 0;
        const faixa = expediente?.dias.find(d => d.dia_semana === dia);
        const fora = !!expediente?.configurado && (!faixa || faixa.fechado || !faixa.hora_inicio || !faixa.hora_fim || !(h * 3600 < segundos(faixa.hora_fim) && (h + 1) * 3600 > segundos(faixa.hora_inicio)));
        const situacao = !expediente?.configurado ? 'Expediente não confirmado' : fora ? 'Fora das faixas do expediente atual' : qtd === 0 ? 'Horário disponível sem atendimentos' : 'Dentro do expediente atual';
        return <td key={h} tabIndex={0} data-quantidade={qtd} data-faixa={expediente?.configurado ? fora ? 'fora' : 'disponivel' : 'desconhecida'} className={fora && qtd > 0 ? 'gerencial-hora-extra' : undefined} title={`${nome}, ${String(h).padStart(2, '0')}h: ${atendimentos(qtd)} · ${situacao}`} style={{ backgroundColor: `rgba(168,220,197,${0.04 + qtd / maxCelula * 0.5})` }}>{qtd}</td>;
      })}</tr>)}</tbody></table></div> : <div className="gerencial-horas">{horas.map(h => <div key={h} className={foraExpediente(h) ? 'gerencial-hora-extra' : undefined} tabIndex={0} title={`${String(h).padStart(2, '0')}h: ${atendimentos(horarios[h] ?? 0)}${foraExpediente(h) ? ' · Fora das faixas do expediente atual' : ''}`} style={{ background: `rgba(168,220,197,${0.06 + (horarios[h] ?? 0) / maxHora * 0.54})` }}><small>{String(h).padStart(2, '0')}</small><b>{numero(horarios[h] ?? 0)}</b></div>)}</div>}
      <p className="gerencial-nota">{total >= 3 && picosHoras.length === 1 ? `Maior volume às ${picosHoras[0]}h, com ${atendimentos(maxHora)}.` : 'Sem concentração suficiente para destacar um horário.'} Contagens do período, sem projeções.</p>
      {integrado && mapaCompleto && <div className="gerencial-mapa-legenda" aria-label="Legenda de intensidade e expediente"><span>Menor volume</span><span className="gerencial-mapa-escala" aria-hidden="true">{[0, 1, 2, 3, 4].map(n => <i key={n} style={{ backgroundColor: `rgba(168,220,197,${0.04 + n / 4 * 0.5})` }} />)}</span><span>Maior volume · até {atendimentos(maxCelula)}</span>{expediente?.configurado && <><span><i className="gerencial-mapa-livre" />Disponível sem atendimentos</span><span><i className="gerencial-mapa-fora" />Fora do expediente</span></>}</div>}
      {integrado ? <p className="gerencial-nota">{expediente?.configurado ? 'Expediente atual; registros fora dele preservados.' : erroExpediente ? 'Expediente indisponível; horários preservados.' : expediente ? 'Expediente não configurado.' : 'Consultando expediente.'} <AjudaGerencial rotulo="Sobre o expediente no mapa" texto="As faixas são do expediente atualmente cadastrado para a filial, não de um histórico de funcionamento. A intensidade representa contagens reais de atendimentos concluídos por dia e hora agendados. Horários fora das faixas usam hachuras; atendimentos registrados fora delas continuam visíveis. Sem expediente confirmado, não classificamos as células como disponíveis ou fora do expediente." /></p> : <p className="gerencial-nota">{expediente?.configurado ? 'Expediente atual nos dias do período. Registros fora dessas faixas também são exibidos.' : erroExpediente ? 'Não foi possível consultar o expediente. Todos os horários estão visíveis.' : expediente ? 'Expediente não configurado. Todos os horários estão visíveis.' : 'Consultando expediente. Todos os horários estão visíveis.'}</p>}</div>
    </div>}
  </section>;
}
