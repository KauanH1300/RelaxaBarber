import { useEffect, useState } from 'react';
import api from '../../services/api';
import { mensagemErro } from '../../services/erros';
import { useFilial } from '../../services/filialEstado';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import { consultarHorarios, type SemanaHorario } from '../../services/horarios';
import { dinheiro, diaLocal } from './formatacao';
import { AlertasEstoque } from '../../components/AlertasEstoque';
import { Icone } from '../../components/Icone';
import '../unidade/ListagemClientes.css';
import '../../components/ListagemPainel.css';
import { Barras, Composicao, Evolucao } from './Evolucao';
import { Movimento, Pagamentos, Ranking } from './ResumoVisual';
import './Gerencial.css';

type Valores = { bruto: string; faturado: string; recebido: string; estornos: string; recebido_liquido: string };
type Comissoes = { gerada: string; liberada: string; elegivel: string; paga: string };
type Resumo = {
  a_receber_clientes?: string | null; comandas_sem_verificacao?: number; comissoes_a_pagar?: string; comissoes_aguardando_cliente?: string;
  indicadores: Valores & { concluidos: number; clientes: number; cancelados: number; agendamentos: number;
    faltas: number; taxa_falta: string | null; taxa_cancelamento: string | null; ticket_medio: string | null; base_ticket: number };
  periodos: (Valores & { periodo: string })[];
  servicos: { id: string; nome: string; quantidade: number; faturado: string }[];
  formas_pagamento?: { forma: string; recebido: string }[];
  produtos?: { id: string; nome: string; quantidade: number; faturado: string }[];
  composicao?: { servicos: string; produtos: string };
  profissionais: (Valores & Comissoes & { id: string | null; nome: string; concluidos: number })[];
  dias: Record<string, number>; horarios: Record<string, number>; comissoes: Comissoes;
};
type Evento = { id: string; tipo: string; referencia: string; registrado_em: string; autor: string | null; autor_cliente: boolean; motivo: string | null };
type Historico = { total: number; tamanho: number; itens: Evento[] };
type Profissional = { id: string; nome: string };
const tipos: Record<string, string> = {
  recebimento: 'Recebimento', estorno: 'Estorno de recebimento', fechamento: 'Fechamento financeiro',
  habilitacao: 'Habilitação financeira', beneficio: 'Benefício', inclusao_servico: 'Inclusão de serviço',
  alteracao_item: 'Alteração de item', cancelamento_comanda: 'Cancelamento de comanda',
  estoque: 'Movimento de estoque', repasse_fechamento: 'Fechamento de repasse',
  repasse_pagamento: 'Pagamento de repasse', repasse_estorno: 'Estorno de repasse',
  cancelamento_agendamento: 'Cancelamento de agenda', reagendamento: 'Reagendamento', nao_comparecimento: 'Não comparecimento',
};
const dias = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const atalhosPeriodo = ['Hoje', 'Últimos 7 dias', 'Este mês', 'Mês anterior', 'Personalizado'];
function periodoAtalho(nome: string) {
  const hoje = diaLocal(), data = new Date(hoje + 'T12:00:00Z');
  let inicio = hoje, fim = hoje;
  if (nome === 'Últimos 7 dias') { data.setUTCDate(data.getUTCDate() - 6); inicio = data.toISOString().slice(0, 10); }
  if (nome === 'Este mês') inicio = hoje.slice(0, 8) + '01';
  if (nome === 'Mês anterior') { fim = new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), 0)).toISOString().slice(0, 10); inicio = fim.slice(0, 8) + '01'; }
  return { inicio, fim };
}

export function Gerencial() {
  const { filialId, filiais } = useFilial();
  const [aba,setAba] = useState('Visão geral');
  const [filtros, setFiltros] = useState(() => {
    const hoje = diaLocal();
    return { inicio: hoje.slice(0, 8) + '01', fim: hoje, profissional_id: '', busca: '', ordem: 'quantidade', ordem_equipe: 'faturado', granularidade: 'dia' };
  });
  const [form, setForm] = useState(filtros);
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [anterior, setAnterior] = useState<Resumo['indicadores'] | null>(null);
  const [erroComparacao, setErroComparacao] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [periodoDados, setPeriodoDados] = useState('');
  const [equipe, setEquipe] = useState<Profissional[]>([]);
  const [expediente, setExpediente] = useState<SemanaHorario | null>(null);
  const [erroExpediente, setErroExpediente] = useState(false);
  const [historico, setHistorico] = useState<Historico | null>(null);
  const [tipo, setTipo] = useState('');
  const [pagina, setPagina] = useState(1);
  const [paginaServicos,setPaginaServicos] = useState(1);
  const [erro, setErro] = useState('');
  const [erroEquipe, setErroEquipe] = useState('');
  const [erroHistorico, setErroHistorico] = useState('');
  const [erroExportacao, setErroExportacao] = useState('');
  const [exportando, setExportando] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const { inicio, fim } = filtros;

  useEffect(() => {
    setResumo(null);
    setHistorico(null);
    setEquipe([]);
    setErro('');
    setErroEquipe('');
    setErroHistorico('');
    setPagina(1);
  }, [filialId]);

  useEffect(() => {
    const controller = new AbortController();
    setExpediente(null); setErroExpediente(false);
    if (!filialId) return;
    consultarHorarios(filialId, controller.signal)
      .then(data => { if (!controller.signal.aborted) setExpediente(data); })
      .catch(() => { if (!controller.signal.aborted) setErroExpediente(true); });
    return () => controller.abort();
  }, [filialId, tentativa]);

  useEffect(() => {
    const controller = new AbortController();
    api.get<Profissional[]>('/usuarios/barbeiros', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) { setEquipe(data); setErroEquipe(''); } })
      .catch((e: unknown) => { if (!controller.signal.aborted) setErroEquipe(mensagemErro(e, 'Não foi possível carregar profissionais.')); });
    return () => controller.abort();
  }, [filialId, tentativa]);

  useEffect(() => {
    const controller = new AbortController();
    setCarregando(true);
    api.get<Resumo>('/gerencial/resumo', { params: { ...filtros, profissional_id: filtros.profissional_id || undefined, filial_id: filialId }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) { setResumo(data); setPeriodoDados(filtros.inicio + ' a ' + filtros.fim); setErro(''); } })
      .catch((e: unknown) => { if (!controller.signal.aborted) setErro(mensagemErro(e, 'Não foi possível carregar o relatório.')); })
      .finally(() => { if (!controller.signal.aborted) setCarregando(false); });
    return () => controller.abort();
  }, [filialId, filtros, tentativa]);

  useEffect(() => {
    const controller = new AbortController();
    setAnterior(null); setErroComparacao(false);
    const de = new Date(inicio + 'T12:00:00Z');
    const dias = (new Date(fim + 'T12:00:00Z').getTime() - de.getTime()) / 86400000 + 1;
    if (!Number.isFinite(dias) || dias < 1 || dias > 366) return;
    const ate = new Date(de.getTime() - 86400000).toISOString().slice(0, 10);
    const desde = new Date(de.getTime() - dias * 86400000).toISOString().slice(0, 10);
    api.get<Resumo>('/gerencial/resumo', { params: { inicio: desde, fim: ate, filial_id: filialId,
      profissional_id: filtros.profissional_id || undefined }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setAnterior(data.indicadores); })
      .catch(() => { if (!controller.signal.aborted) setErroComparacao(true); });
    return () => controller.abort();
  }, [filialId, inicio, fim, filtros.profissional_id, tentativa]);

  useEffect(() => {
    const controller = new AbortController();
    api.get<Historico>('/gerencial/historico', { params: { inicio, fim, filial_id: filialId, tipo: tipo || undefined, pagina }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) { setHistorico(data); setErroHistorico(''); } })
      .catch((e: unknown) => { if (!controller.signal.aborted) setErroHistorico(mensagemErro(e, 'Não foi possível carregar o histórico.')); });
    return () => controller.abort();
  }, [filialId, inicio, fim, tipo, pagina, tentativa]);

  async function exportar() {
    const contexto = contextoAtual();
    setErroExportacao('');
    setExportando(true);
    try {
      const resposta = await api.get<Blob>('/gerencial/resumo', {
        params: { ...filtros, profissional_id: filtros.profissional_id || undefined, filial_id: filialId, formato: 'csv' },
        responseType: 'blob',
      });
      if (!contextoValido(contexto)) return;
      const url = URL.createObjectURL(resposta.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'relatorio-gerencial.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      if (contextoValido(contexto)) setErroExportacao('Não foi possível exportar o CSV.');
    } finally {
      setExportando(false);
    }
  }

  const valores = resumo?.indicadores;
  const percentual = (v: string | null) => v === null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
  const periodoTexto = inicio.split('-').reverse().join('/') + ' a ' + fim.split('-').reverse().join('/');
  const indicadores = valores && [
    ['Faturamento', dinheiro(valores.faturado), 'Comandas com fechamento financeiro no período, após descontos e cortesias.'],
    ['Recebido líquido', dinheiro(valores.recebido_liquido), 'Recebimentos menos estornos pelas respectivas datas efetivas.'],
    ['A receber dos clientes', resumo?.a_receber_clientes == null ? 'Indisponível' : dinheiro(resumo.a_receber_clientes),
      'Saldo atual das comandas originadas no período. Indisponível quando há comandas sem verificação financeira.'],
    ['Comissões a pagar', resumo?.comissoes_a_pagar === undefined ? 'Indisponível' : dinheiro(resumo.comissoes_a_pagar),
      'Saldo liberado e ainda não repassado, incluindo valores consolidados, por origem no período.'],
    ['Atendimentos concluídos', String(valores.concluidos), 'Atendimentos com status concluído e data no período.'],
    ['Clientes atendidos', String(valores.clientes), 'Clientes distintos dos atendimentos concluídos.'],
    ['Ticket médio', dinheiro(valores.ticket_medio), 'Média dos atendimentos com fechamento financeiro no período.'],
    ['Taxa de cancelamento', percentual(valores.taxa_cancelamento), 'Cancelamentos divididos pelos agendamentos do período.'],
  ];
  const metodos: Record<string, string> = { pix: 'Pix', dinheiro: 'Dinheiro', credito: 'Crédito', debito: 'Débito', transferencia: 'Transferência' };
  const formas = <Barras titulo="Recebimentos por forma de pagamento" moeda
    indisponivel={resumo?.formas_pagamento === undefined}
    dados={(resumo?.formas_pagamento ?? []).map(p => ({ nome: metodos[p.forma] ?? p.forma, valor: Number(p.recebido) }))} />;
  const ranking = [...(resumo?.servicos ?? [])].sort((a, b) => Number(b.faturado) - Number(a.faturado));
  const graficoServicos = <Barras titulo="Serviços com maior faturamento" moeda dados={ranking.slice(0, 6).map(p => ({ nome: p.nome, valor: Number(p.faturado) }))} />;
  const paginasServicos = Math.max(1, Math.ceil((resumo?.servicos.length ?? 0) / 10));
  const paginaAtual = Math.min(paginaServicos, paginasServicos);
  const iconesIndicadores = ['receipt_long', 'payments', 'schedule', 'group', 'task_alt', 'person', 'credit_card', 'event_busy'];
  const complementos = ['Após descontos e cortesias', 'Recebimentos menos estornos',
    resumo?.a_receber_clientes == null ? (resumo?.comandas_sem_verificacao ? `${resumo.comandas_sem_verificacao} ${resumo.comandas_sem_verificacao === 1 ? 'comanda aguarda' : 'comandas aguardam'} verificação` : 'Agregação indisponível nesta consulta') : 'Saldo atual por origem no período',
    'Liberadas e ainda não repassadas', 'Pela data do atendimento', 'Clientes distintos no período', 'Por atendimento faturado', 'Sobre os agendamentos do período'];
  function comparacao(indice: number) {
    const campos = ['faturado', 'recebido_liquido', null, null, 'concluidos', 'clientes', 'ticket_medio', 'taxa_cancelamento'] as const;
    const campo = campos[indice];
    if (!campo || carregando || erro) return null;
    if (erroComparacao) return <small className="gerencial-comparacao">Comparação indisponível</small>;
    if (!anterior || !valores || anterior[campo] === null || valores[campo] === null) return null;
    const base = Number(anterior[campo]), atual = Number(valores[campo]);
    if (!base && indice !== 7) return <small className="gerencial-comparacao">Sem base anterior para comparar</small>;
    const variacao = indice === 7 ? atual - base : (atual - base) / Math.abs(base) * 100;
    return <small className={`gerencial-comparacao ${variacao === 0 ? '' : (indice === 7 ? variacao < 0 : variacao > 0) ? 'positiva' : 'negativa'}`} title="Comparação com o período imediatamente anterior, de mesma duração, com a mesma filial e profissional. Taxa de cancelamento em pontos percentuais.">
      {variacao > 0 ? '+' : ''}{variacao.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}{indice === 7 ? ' p.p.' : '%'} <span>vs. período anterior</span>
    </small>;
  }
  function agrupar(valor: string) {
    setFiltros(f => ({ ...f, granularidade: valor }));
    setForm(f => ({ ...f, granularidade: valor }));
  }

  function aplicar() {
    if (inicio !== form.inicio || fim !== form.fim) setPagina(1);
    setPaginaServicos(1);
    setFiltros({ ...form });
    setErroExportacao('');
  }
  function atalho(nome: string) {
    if (nome === 'Personalizado') { const seletor = document.querySelector<HTMLDetailsElement>('.gerencial-periodo-seletor'); if (seletor) seletor.open = true; document.querySelector<HTMLInputElement>('.gerencial-filtros input')?.focus(); return; }
    const novo = { ...filtros, ...periodoAtalho(nome) };
    setForm(novo); setFiltros(novo); setPagina(1); setPaginaServicos(1);
  }
  const atalhoSelecionado = atalhosPeriodo.slice(0, -1).find(nome => {
    const periodo = periodoAtalho(nome);
    return periodo.inicio === inicio && periodo.fim === fim;
  }) ?? 'Personalizado';

  return <main className="clientes-unidade clientes-pagina gerencial">
    <header className="clientes-topo">
      <div><h1>Gerencial</h1><p>Acompanhe os resultados da sua barbearia.</p>
        <p className="clientes-unidade-ativa"><Icone nome="location_on" />{filiais.find(f => f.id === filialId)?.nome}</p></div>
      <div className="clientes-topo-acoes">
        {filialId && <AlertasEstoque filialId={filialId} compacto />}
        <button disabled={exportando || !resumo} onClick={() => void exportar()}>{exportando ? 'Exportando…' : 'Exportar relatório'}</button>
      </div>
    </header>
    <form className="gerencial-painel gerencial-filtros gerencial-filtros-globais" onSubmit={e => { e.preventDefault(); aplicar(); document.querySelector<HTMLDetailsElement>('.gerencial-periodo-seletor')?.removeAttribute('open'); }}>
      <div className="gerencial-filtros-linha"><div className="gerencial-campo-periodo"><span>Período</span>
      <details className="gerencial-periodo-seletor"><summary><Icone nome="calendar_today" /><strong>{periodoTexto}</strong><Icone nome="expand_more" /></summary><div className="gerencial-periodo-campos">
      <label>Data inicial<input type="date" required value={form.inicio} onChange={e => setForm({ ...form, inicio: e.target.value })} /></label>
      <label>Data final<input type="date" required min={form.inicio} value={form.fim} onChange={e => setForm({ ...form, fim: e.target.value })} /></label>
      </div></details></div>
      <label>Profissional<select value={form.profissional_id} onChange={e => setForm({ ...form, profissional_id: e.target.value })}>
        <option value="">Todos</option>{equipe.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select></label>
      <button type="submit">Aplicar filtros</button></div>
      <div className="gerencial-atalhos" role="group" aria-label="Período rápido"><span>Período rápido</span>{atalhosPeriodo.map(nome =>
        <button type="button" key={nome} aria-pressed={atalhoSelecionado === nome} onClick={() => atalho(nome)}>{nome}</button>)}</div>
    </form>
    <div className="gerencial-abas" role="group" aria-label="Seções gerenciais">
      {['Visão geral', 'Financeiro', 'Desempenho', 'Histórico'].map(nome =>
        <button aria-pressed={aba === nome} key={nome} onClick={() => setAba(nome)}>{nome}</button>)}
    </div>
    {resumo && (carregando || erro) && <p role="status">{carregando ? 'Atualizando relatório.' : 'Falha na atualização.'} Os dados exibidos são da consulta anterior, de {periodoDados}.</p>}
    {(erro || erroEquipe || erroExportacao) && <div className="gerencial-painel">
      <p role="alert">{erro || erroEquipe || erroExportacao}</p><button onClick={() => setTentativa(n => n + 1)}>Tentar novamente</button>
    </div>}
    {!resumo && !erro && <div className="gerencial-skeleton" role="status" aria-label="Carregando relatório">{Array.from({ length: 8 }, (_, i) => <span key={i} />)}</div>}
    {resumo && valores && <>
      {aba === 'Visão geral' && <>
        <dl className="gerencial-indicadores gerencial-indicadores-resumo">{indicadores?.map(([nome, valor, explicacao], i) =>
          <div key={nome} className={i < 2 ? 'gerencial-indicador-destaque' : ''}><dt><span className="gerencial-indicador-icone"><Icone nome={iconesIndicadores[i]} /></span><span>{nome}</span><span className="gerencial-ajuda" tabIndex={0} title={explicacao} aria-label={explicacao}><Icone nome="info" /></span></dt><dd className={valor === 'Indisponível' || valor === '—' ? 'gerencial-indisponivel' : ''}>{valor === 'Indisponível' ? 'A verificar' : valor}</dd><small>{complementos[i]}</small>{comparacao(i)}</div>)}</dl>
        <Evolucao valores={resumo.periodos} total={valores.faturado} agrupamento={filtros.granularidade} aoAgrupar={agrupar} />
        <div className="gerencial-graficos"><Composicao valores={resumo.composicao} /><Pagamentos formas={resumo.formas_pagamento} />
          <Ranking titulo="Serviços com maior faturamento" aoVer={() => setAba('Desempenho')} itens={ranking.filter(p => Number(p.faturado) > 0).slice(0, 5).map(p => ({ ...p, valor: p.faturado }))} />
          <Ranking titulo="Profissionais em destaque" aoVer={() => setAba('Desempenho')} itens={[...resumo.profissionais].filter(p => p.id !== null && (p.concluidos > 0 || Number(p.faturado) > 0)).sort((a,b) => Number(b.faturado) - Number(a.faturado) || b.concluidos - a.concluidos).slice(0, 5).map(p => ({ id: p.id!, nome: p.nome, quantidade: p.concluidos, valor: p.faturado }))} />
        </div>
        <Movimento dias={resumo.dias} horarios={resumo.horarios} inicio={inicio} fim={fim} expediente={expediente?.filial_id === filialId ? expediente : null} erroExpediente={erroExpediente} aoVer={() => setAba('Desempenho')} />
        {!!resumo.produtos?.length && <Ranking titulo="Produtos mais vendidos" porQuantidade aoVer={() => setAba('Desempenho')} itens={[...resumo.produtos].filter(p => p.quantidade > 0).sort((a,b) => b.quantidade - a.quantidade).slice(0, 3).map(p => ({ ...p, valor: p.faturado }))} />}
      </>}
      {aba === 'Financeiro' && <>
        <div className="gerencial-painel gerencial-filtros"><label>Agrupamento<select value={filtros.granularidade}
          onChange={e => { setFiltros({ ...filtros, granularidade: e.target.value }); setForm({ ...form, granularidade: e.target.value }); }}>
          <option value="dia">Dia</option><option value="semana">Semana</option><option value="mes">Mês</option>
        </select></label></div>
        <Evolucao valores={resumo.periodos} />
        <div className="gerencial-graficos">{formas}<Composicao valores={resumo.composicao} /></div>
        <section className="gerencial-painel"><h2>Faturamento e caixa</h2>
          <p>Faturamento por fechamento. Caixa e estornos por data efetiva. Recebimentos por forma de pagamento são brutos.</p>
          <div className="gerencial-tabela"><table><thead><tr>{['Data', 'Bruto', 'Faturamento', 'Recebimentos', 'Estornos', 'Recebido líquido'].map(n => <th key={n}>{n}</th>)}</tr></thead>
            <tbody>{resumo.periodos.map(p => <tr key={p.periodo}><th>{p.periodo.split('-').reverse().join('/')}</th>
              {[p.bruto, p.faturado, p.recebido, p.estornos, p.recebido_liquido].map((v, i) => <td key={i}>{dinheiro(v)}</td>)}</tr>)}</tbody></table></div>
          {!resumo.periodos.length && <p>Sem movimentação no período.</p>}
          <p>Estornos no período: {dinheiro(valores.estornos)}</p>
        </section>
        <section className="gerencial-painel"><h2>Comissões</h2><p>Posição atual por origem no período. Pagamentos ao profissional líquidos de estornos de repasse.</p>
          <dl className="gerencial-indicadores">{[
            ['Total de comissões', resumo.comissoes.gerada],
            ['Aguardando pagamento do cliente', resumo.comissoes_aguardando_cliente],
            ['A pagar ao profissional', resumo.comissoes_a_pagar],
            ['Pago ao profissional', resumo.comissoes.paga],
          ].map(([nome, valor]) => <div key={nome}><dt>{nome}</dt><dd>{valor === undefined ? 'Indisponível' : dinheiro(valor)}</dd></div>)}</dl>
        </section>
      </>}
      {aba === 'Desempenho' && <>
        <div className="gerencial-graficos">{graficoServicos}
          <Barras titulo="Atendimentos por dia da semana" dados={dias.map((nome, i) => ({ nome, valor: resumo.dias[i] ?? 0 }))} />
          <Barras titulo="Atendimentos por horário" dados={Object.entries(resumo.horarios).map(([hora, valor]) => ({ nome: hora.padStart(2, '0') + ':00', valor }))} />
        </div>
        <section className="gerencial-painel"><h2>Ranking de serviços</h2>
          <form className="gerencial-filtros" onSubmit={e => { e.preventDefault(); aplicar(); }}>
            <label>Buscar serviço<input type="search" maxLength={100} value={form.busca} onChange={e => setForm({ ...form, busca: e.target.value })} /></label>
            <label>Ordenar serviços<select value={form.ordem} onChange={e => setForm({ ...form, ordem: e.target.value })}><option value="quantidade">Quantidade</option><option value="faturado">Faturamento</option></select></label>
            <label>Ordenar profissionais<select value={form.ordem_equipe} onChange={e => setForm({ ...form, ordem_equipe: e.target.value })}>
              <option value="faturado">Faturamento</option><option value="concluidos">Atendimentos</option><option value="recebido_liquido">Recebido líquido</option><option value="liberada">Comissão liberada</option>
            </select></label><button>Aplicar</button>
          </form>
          <div className="gerencial-tabela"><table><thead><tr><th>Serviço</th><th>Quantidade</th><th>Faturamento</th></tr></thead><tbody>
            {resumo.servicos.slice((paginaAtual - 1) * 10, paginaAtual * 10).map(s => <tr key={s.id}><th>{s.nome}</th><td>{s.quantidade}</td><td>{dinheiro(s.faturado)}</td></tr>)}
          </tbody></table></div>
          {!resumo.servicos.length && <p>Nenhum serviço encontrado.</p>}
          {paginasServicos > 1 && <div className="gerencial-atalhos"><button disabled={paginaAtual === 1} onClick={() => setPaginaServicos(paginaAtual - 1)}>Anterior</button>
            <span>Página {paginaAtual} de {paginasServicos}</span><button disabled={paginaAtual === paginasServicos} onClick={() => setPaginaServicos(paginaAtual + 1)}>Próxima</button></div>}
        </section>
        <section className="gerencial-painel"><h2>Desempenho por profissional</h2>
          <p>Faturamento e caixa seguem o profissional da comanda. Comissões seguem o profissional registrado nos eventos.</p>
          <div className="gerencial-tabela"><table><thead><tr><th>Profissional</th><th>Atendimentos</th><th>Faturamento</th><th>Recebido líquido</th><th>Total de comissões</th><th>Pago ao profissional</th></tr></thead><tbody>
            {resumo.profissionais.map(p => <tr key={p.id ?? 'sem'}><th>{p.nome}</th><td>{p.concluidos}</td><td>{dinheiro(p.faturado)}</td><td>{dinheiro(p.recebido_liquido)}</td><td>{dinheiro(p.gerada)}</td><td>{dinheiro(p.paga)}</td></tr>)}
          </tbody></table></div>
        </section>
        <section className="gerencial-painel"><h2>Produtos mais vendidos</h2>
          {!resumo.produtos ? <p>Agregação indisponível nesta consulta.</p> : !resumo.produtos.length ? <p>Sem produtos faturados no período.</p> :
            <div className="gerencial-tabela"><table><thead><tr><th>Produto</th><th>Quantidade</th><th>Faturamento</th></tr></thead><tbody>
              {[...resumo.produtos].sort((a, b) => b.quantidade - a.quantidade).slice(0, 10).map(p => <tr key={p.id}><th>{p.nome}</th><td>{p.quantidade}</td><td>{dinheiro(p.faturado)}</td></tr>)}
            </tbody></table></div>}
        </section>
        <section className="gerencial-painel"><h2>Ocorrências da agenda</h2>
          <p>Taxa de cancelamento: {percentual(valores.taxa_cancelamento)} · Taxa de faltas: {percentual(valores.taxa_falta)}</p>
          <p>Base: {valores.agendamentos} agendamentos. Cancelados: {valores.cancelados}. Faltas: {valores.faltas}.</p>
        </section>
      </>}
    </>}
    {aba === 'Histórico' && <section className="gerencial-painel"><h2>Histórico da filial</h2><p>Eventos pela data de registro, para todos os profissionais.</p>
      <label>Tipo de evento<select value={tipo} onChange={e => { setTipo(e.target.value); setPagina(1); }}>
        <option value="">Todos</option>{Object.entries(tipos).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
      </select></label>
      {erroHistorico && <div><p role="alert">{erroHistorico}</p><button onClick={() => setTentativa(n => n + 1)}>Tentar novamente</button></div>}
      {!historico ? <p role="status">Carregando histórico…</p> : <>
        <div className="gerencial-tabela"><table><thead><tr><th>Registro</th><th>Evento</th><th>Referência</th><th>Autor</th><th>Motivo</th></tr></thead>
          <tbody>{historico.itens.map(h => <tr key={h.tipo + h.id}><td>{new Date(h.registrado_em).toLocaleString('pt-BR', { timeZone: 'America/Recife' })}</td>
            <td>{tipos[h.tipo] ?? h.tipo}</td><td>{h.referencia}</td><td>{h.autor ?? '—'}{h.autor_cliente ? ' (cliente)' : ''}</td><td>{h.motivo ?? '—'}</td></tr>)}</tbody></table></div>
        {!historico.itens.length && <p>Nenhum evento nesta página.</p>}
        <div className="gerencial-atalhos"><button disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
          <span>Página {pagina} de {Math.max(1, Math.ceil(historico.total / historico.tamanho))}</span>
          <button disabled={pagina * historico.tamanho >= historico.total} onClick={() => setPagina(pagina + 1)}>Próxima</button></div>
      </>}
    </section>}
  </main>;
}

