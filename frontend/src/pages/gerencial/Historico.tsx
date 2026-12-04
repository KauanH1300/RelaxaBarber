import { useEffect, useState } from 'react';
import { Icone } from '../../components/Icone';
import { PaginacaoListagem } from '../../components/PaginacaoListagem';
import { ClienteOverlay } from '../unidade/ClienteOverlay';
import '../unidade/ClienteOverlay.css';
import { dinheiro } from './formatacao';

export type EventoHistorico = {
  id: string; tipo: string; tipo_nome?: string; referencia: string; registrado_em: string; autor: string | null;
  autor_cliente: boolean; autor_nome?: string | null; autor_perfil?: string | null; autor_categoria?: string;
  motivo: string | null; referencia_nome?: string; referencia_descricao?: string; cliente_nome?: string | null;
  profissional_nome?: string | null; profissional_repasse?: string | null; produto_unidade?: string | null;
  codigo_atendimento?: string | null; abertura_avulsa?: string | null; contexto?: Record<string, string | boolean | null>;
};
export type HistoricoDados = { total: number; pagina?: number; tamanho: number; itens: EventoHistorico[];
  responsaveis?: { valor: string; nome: string; perfil: string | null }[] };
export type FiltrosHistorico = { busca: string; tipo: string; responsavel: string };
export const tiposHistorico: Record<string, { nome: string; icone: string; cor: string }> = {
  recebimento: { nome: 'Recebimento', icone: 'payments', cor: 'positivo' },
  estorno: { nome: 'Estorno de recebimento', icone: 'credit_card_off', cor: 'negativo' },
  fechamento: { nome: 'Fechamento financeiro', icone: 'receipt_long', cor: 'destaque' },
  habilitacao: { nome: 'Habilitação financeira', icone: 'shield', cor: 'neutro' },
  beneficio: { nome: 'Benefício', icone: 'credit_card', cor: 'neutro' },
  inclusao_servico: { nome: 'Inclusão de serviço', icone: 'content_cut', cor: 'neutro' },
  alteracao_item: { nome: 'Alteração de item', icone: 'edit', cor: 'destaque' },
  cancelamento_comanda: { nome: 'Cancelamento de comanda', icone: 'event_busy', cor: 'negativo' },
  estoque: { nome: 'Movimento de estoque', icone: 'package', cor: 'neutro' },
  repasse_fechamento: { nome: 'Fechamento de repasse', icone: 'group', cor: 'destaque' },
  repasse_pagamento: { nome: 'Pagamento de repasse', icone: 'payments', cor: 'positivo' },
  repasse_estorno: { nome: 'Estorno de repasse', icone: 'credit_card_off', cor: 'negativo' },
  cancelamento_agendamento: { nome: 'Cancelamento de agenda', icone: 'event_busy', cor: 'negativo' },
  reagendamento: { nome: 'Reagendamento', icone: 'calendar_today', cor: 'destaque' },
  nao_comparecimento: { nome: 'Não comparecimento', icone: 'person', cor: 'negativo' },
};
const cargos: Record<string, string> = { admin: 'Administrador', recepcao: 'Recepção', barbeiro: 'Barbeiro', barbeiro_chefe: 'Barbeiro-chefe', cliente: 'Cliente' };
const rotulos: Record<string, string> = { valor: 'Valor registrado', total: 'Total registrado', total_anterior: 'Total anterior', total_resultante: 'Total resultante', recebido_liquido: 'Recebido líquido no fechamento', forma: 'Forma de pagamento', metodo: 'Forma de repasse', recebido_em: 'Recebido em', efetivado_em: 'Efetivado em', data_pagamento: 'Pagamento realizado em', quantidade: 'Quantidade movimentada', saldo_apos: 'Saldo após movimento', inicio: 'Início do período', fim: 'Fim do período', tipo: 'Movimentação', acao: 'Ação registrada', data_atendimento: 'Data do atendimento', hora_inicio: 'Horário agendado', data_anterior: 'Data anterior', data_nova: 'Nova data', hora_inicio_anterior: 'Horário anterior', hora_inicio_nova: 'Novo horário' };
const monetarios = new Set(['valor', 'total', 'total_anterior', 'total_resultante', 'recebido_liquido']);
function Evento({ evento }: { evento: EventoHistorico }) {
  const meta = tiposHistorico[evento.tipo];
  return <span className={`gerencial-historico-evento ${meta?.cor ?? 'neutro'}`}><Icone nome={meta?.icone ?? 'history'} /><span>{evento.tipo_nome ?? meta?.nome ?? 'Evento registrado'}{evento.contexto?.execucao_automatica === true && <small>Automático após recebimento</small>}</span></span>;
}

export function HistoricoGerencial({ dados, filtros, pagina, carregando, erro, aoFiltrar, aoPaginar, tentar, contexto, fuso }: {
  dados: HistoricoDados | null; filtros: FiltrosHistorico; pagina: number; carregando: boolean; erro: string;
  aoFiltrar: (f: FiltrosHistorico) => void; aoPaginar: (n: number) => void; tentar: () => void; contexto: string; fuso: string;
}) {
  const [form, setForm] = useState(filtros);
  const [selecionado, setSelecionado] = useState<EventoHistorico | null>(null);
  useEffect(() => { setSelecionado(null); }, [contexto]);
  const instante = (valor: string) => new Date(valor).toLocaleString('pt-BR', { timeZone: fuso });
  const autor = (e: EventoHistorico) => e.autor_nome || (e.autor_cliente ? 'Cliente não identificado' : 'Responsável não identificado');
  const paginas = Math.max(1, Math.ceil((dados?.total ?? 0) / 7));
  const paginaExibida = dados?.pagina ?? pagina;
  const inicio = (paginaExibida - 1) * 7;
  function valorDetalhe(chave: string, valor: string | boolean | null) {
    if (valor === null) return 'Não informado';
    if (monetarios.has(chave)) return dinheiro(String(valor));
    if (['data_atendimento', 'data_anterior', 'data_nova', 'inicio', 'fim'].includes(chave)) return String(valor).split('-').reverse().join('/');
    if (['recebido_em', 'efetivado_em', 'data_pagamento'].includes(chave)) return instante(String(valor));
    if (['quantidade', 'saldo_apos'].includes(chave)) return Number(valor).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + (selecionado?.produto_unidade ? ` ${selecionado.produto_unidade}` : '');
    const nomes: Record<string, string> = { pix: 'Pix', dinheiro: 'Dinheiro', credito: 'Crédito', debito: 'Débito', transferencia: 'Transferência', entrada: 'Entrada', baixa: 'Baixa', ajuste: 'Ajuste' };
    return nomes[String(valor)] ?? String(valor);
  }
  return <section className="gerencial-painel gerencial-historico">
    <header className="gerencial-secao"><div><h2>Histórico da filial</h2><p>Pela data do registro · todos os profissionais.</p></div><span className="gerencial-historico-total">{dados ? `${dados.total} ${dados.total === 1 ? 'registro' : 'registros'}` : 'Consultando registros'}</span></header>
    <form className="gerencial-filtros gerencial-historico-filtros" onSubmit={e => { e.preventDefault(); aoFiltrar(form); }}>
      <label>Buscar no histórico<input type="search" maxLength={150} placeholder="Evento, referência, responsável ou motivo" value={form.busca} onChange={e => setForm({ ...form, busca: e.target.value })} /></label>
      <label>Tipo de evento<select value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value })}><option value="">Todos os eventos</option>{Object.entries(tiposHistorico).map(([id, t]) => <option key={id} value={id}>{t.nome}</option>)}</select></label>
      <label>Responsável<select value={form.responsavel} onChange={e => setForm({ ...form, responsavel: e.target.value })}><option value="">Todos os responsáveis</option>{form.responsavel && !dados?.responsaveis?.some(r => r.valor === form.responsavel) && <option value={form.responsavel}>Responsável selecionado · sem eventos no período</option>}{dados?.responsaveis?.map(r => <option key={r.valor} value={r.valor}>{r.nome}{r.perfil ? ` · ${cargos[r.perfil] ?? r.perfil}` : ''}</option>)}</select></label>
      <button type="submit">Aplicar</button>
    </form>
    {erro && <div role="alert" className="gerencial-historico-erro"><p>{erro}</p><button onClick={tentar}>Tentar novamente</button></div>}
    {carregando && dados && <p role="status">Atualizando histórico. Os registros da consulta anterior continuam visíveis.</p>}
    {!dados && !erro && <div className="gerencial-historico-skeleton" role="status" aria-label="Carregando histórico">{Array.from({ length: 7 }, (_, i) => <span key={i} />)}</div>}
    {dados && <><div className="gerencial-tabela"><table><thead><tr>{['Data e hora', 'Evento', 'Referência', 'Responsável', 'Ações'].map(c => <th key={c} scope="col">{c}</th>)}</tr></thead><tbody>
      {dados.itens.map(e => <tr key={e.tipo + e.id}><td data-coluna="Data e hora"><time dateTime={e.registrado_em}>{instante(e.registrado_em)}</time></td><td data-coluna="Evento"><Evento evento={e} /></td>
        <td data-coluna="Referência"><strong>{e.referencia_nome || 'Referência não identificada'}</strong><small>{e.referencia_descricao || e.abertura_avulsa || 'Detalhes no registro'}</small></td>
        <td data-coluna="Responsável"><strong>{autor(e)}</strong><small title="Cargo atualmente cadastrado">{e.autor_perfil ? cargos[e.autor_perfil] ?? e.autor_perfil : 'Cargo não informado'}</small></td>
        <td data-coluna="Ações"><button type="button" className="gerencial-historico-detalhar" title="Visualizar detalhes do registro" aria-label={`Visualizar detalhes: ${e.tipo_nome ?? tiposHistorico[e.tipo]?.nome ?? 'registro'}`} onClick={() => setSelecionado(e)}><Icone nome="visibility" /></button></td></tr>)}
    </tbody></table></div>
      {!dados.itens.length && !carregando && <div className="gerencial-historico-vazio"><Icone nome="history" /><strong>Nenhum registro encontrado</strong><p>Revise o período e os filtros selecionados.</p></div>}
      <footer className="clientes-rodape listagem-paginacao"><span role="status">{dados.itens.length ? `Mostrando ${inicio + 1}–${inicio + dados.itens.length} de ${dados.total} ${dados.total === 1 ? 'registro' : 'registros'}` : `0 registros nesta página · ${dados.total} no período filtrado`}</span><span>Página {paginaExibida} de {paginas}</span><PaginacaoListagem rotulo="Paginação do histórico" pagina={paginaExibida} total={paginas} mudar={aoPaginar} compacta /></footer>
    </>}
    {selecionado && <ClienteOverlay fechar={() => setSelecionado(null)} rotulo="Detalhes do registro de auditoria"><div className="gerencial-historico-detalhe">
      <header><div><h2>Detalhes do registro</h2><p>{instante(selecionado.registrado_em)}</p></div><button type="button" aria-label="Fechar detalhes do registro" onClick={() => setSelecionado(null)}><Icone nome="close" /></button></header>
      <div className="gerencial-historico-conteudo"><Evento evento={selecionado} /><dl>
        <div><dt>Referência</dt><dd>{selecionado.referencia_nome || 'Não identificada'}{selecionado.referencia_descricao && <small>{selecionado.referencia_descricao}</small>}</dd></div>
        <div><dt>Responsável</dt><dd>{autor(selecionado)}{selecionado.autor_perfil && <small>{cargos[selecionado.autor_perfil] ?? selecionado.autor_perfil}</small>}</dd></div>
        <div><dt>Motivo registrado</dt><dd>{selecionado.motivo || 'Não informado no registro original'}</dd></div>
        {selecionado.contexto?.execucao_automatica === true && <div><dt>Execução</dt><dd>Fechamento automático após recebimentos confirmados. O responsável indicado iniciou a operação de recebimento.</dd></div>}
        {selecionado.profissional_repasse && <div><dt>Profissional do repasse</dt><dd>{selecionado.profissional_repasse}</dd></div>}
        {Object.entries(selecionado.contexto ?? {}).filter(([k]) => k in rotulos).map(([k, v]) => <div key={k}><dt>{rotulos[k]}</dt><dd>{valorDetalhe(k, v)}</dd></div>)}
      </dl><p className="gerencial-historico-nota">Nomes e cargos refletem o cadastro atual. Datas, valores e motivos são dos registros de auditoria. Ausência de autor não comprova execução automática.</p>
      <details className="gerencial-historico-tecnicos"><summary>Identificadores técnicos</summary><dl>{Object.entries({ evento_id: selecionado.id, tipo: selecionado.tipo, referencia_id: selecionado.referencia, autor_id: selecionado.autor,
        ...Object.fromEntries(Object.entries(selecionado.contexto ?? {}).filter(([k]) => k.endsWith('_id'))) }).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v == null ? 'Não informado' : String(v)}</dd></div>)}</dl></details></div>
      <footer><button type="button" onClick={() => setSelecionado(null)}>Fechar</button></footer>
    </div></ClienteOverlay>}
  </section>;
}
