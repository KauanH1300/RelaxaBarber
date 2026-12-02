import { Icone } from '../../components/Icone';
import type { Comanda, IndicadoresComanda } from '../../services/comandas';
import { classificacaoComanda, dataAtendimento, identificarComanda, instanteRecife, moeda, statusAtendimento, statusApresentacao } from '../../services/comandas';
import { iniciaisAgenda } from '../../services/agenda';
import type { ReactNode } from 'react';
import { createContext, useContext, useId, useState } from 'react';
import { createPortal } from 'react-dom';

const DestinoHistoricos = createContext<HTMLElement | null>(null);

export function RegistroHistorico({ children }: { children: ReactNode }) {
  const destino = useContext(DestinoHistoricos);
  return destino ? createPortal(children, destino) : children;
}

export function HistoricosDetalhe({ children }: { children: ReactNode }) {
  const [destino, setDestino] = useState<HTMLDivElement | null>(null);
  return <DestinoHistoricos.Provider value={destino}>
    {children}
    <div className="pdv-historicos"><AcaoDetalhe titulo="Históricos e auditoria"><div ref={setDestino} /></AcaoDetalhe></div>
  </DestinoHistoricos.Provider>;
}

export function IconeComanda({ nome }: { nome: string }) {
  return <Icone nome={nome} />;
}

export function ListaItensDetalhe({ comanda, adicionar, inclusao, acoes }: {
  comanda: Comanda; adicionar?: ReactNode; inclusao?: ReactNode; acoes?: (item: Comanda['itens'][number]) => ReactNode;
}) {
  return <section className="pdv-itens" aria-label="Itens da comanda">
    <header><h3>{comanda.tipo === 'avulsa' ? 'Produtos' : 'Itens da comanda'} <small>{comanda.itens.length}</small></h3>{adicionar}</header>
    {inclusao}
    {comanda.itens.length ? <table className="pdv-tabela">
      <thead><tr><th scope="col">Descrição</th><th scope="col">Qtd.</th><th scope="col">Valor</th></tr></thead>
      <tbody>{comanda.itens.map(item => <tr key={item.id}>
        <th scope="row"><div className="pdv-item-descricao">
          <span className="pdv-item-icone" title={item.tipo === 'servico' ? 'Serviço' : 'Produto'}>
            <IconeComanda nome={item.tipo === 'servico' ? 'content_cut' : 'package'} />
          </span>
          <div className="pdv-item-nome"><strong>{item.descricao}</strong><small>{moeda(item.preco_unitario)} / un.
            {item.desconto_tipo === 'cortesia' ? ' · Cortesia' : Number(item.desconto_aplicado) > 0 ? ` · Desconto ${moeda(item.desconto_aplicado!)}` : ''}</small></div>
        </div></th>
        <td><div className="pdv-item-acoes"><span>{item.quantidade}</span>{acoes?.(item)}</div></td>
        <td className="pdv-item-subtotal">{moeda(item.subtotal)}</td>
      </tr>)}</tbody>
    </table> : <p className="comanda-sem-itens">Nenhum item registrado.</p>}
  </section>;
}

export function AcoesProdutoDetalhe({ item, bloqueado, ajustar, remover }: {
  item: Comanda['itens'][number]; bloqueado: boolean; ajustar: (quantidade: number) => void; remover: () => void;
}) {
  return <>
    <button type="button" disabled={bloqueado || item.quantidade <= 1} aria-label={`Diminuir ${item.descricao}`} onClick={() => ajustar(item.quantidade - 1)}>−</button>
    <button type="button" disabled={bloqueado || item.quantidade >= 999} aria-label={`Aumentar ${item.descricao}`} onClick={() => ajustar(item.quantidade + 1)}>+</button>
    <details className="pdv-menu-item"><summary aria-label={`Ações de ${item.descricao}`}>⋯</summary>
      <div><button type="button" disabled={bloqueado} onClick={remover}>Remover produto</button></div>
    </details>
  </>;
}

export function AcaoDetalhe({ titulo, destrutiva = false, children }: { titulo: string; destrutiva?: boolean; children: ReactNode }) {
  const [aberta, setAberta] = useState(false);
  const id = useId();
  return <div className={`pdv-acao-contextual${destrutiva ? ' pdv-acao-destrutiva' : ''}`}>
    <button type="button" aria-expanded={aberta} aria-controls={id} onClick={() => setAberta(valor => !valor)}>
      <IconeComanda nome={destrutiva ? 'event_busy' : 'edit'} /><span>{titulo}</span><IconeComanda nome="chevron_right" />
    </button>
    <div id={id} hidden={!aberta}>{children}</div>
  </div>;
}
export function Indicadores({ dados, carregando }: { dados: IndicadoresComanda | null; carregando: boolean }) {
  const valor = (numero: number | undefined) => dados ? String(numero ?? 0) : '—';
  return <div className="comandas-indicadores" aria-label="Indicadores do período" aria-busy={carregando}>
    <article className="comanda-indicador"><div><h2>Comandas abertas</h2><IconeComanda nome="receipt_long" /></div>
      <strong>{dados?.pagamentos_disponiveis ? valor(dados.abertas_verificadas) : '—'}</strong><p>Comandas ainda em aberto</p></article>
    <article className="comanda-indicador comanda-indicador-indisponivel"><div><h2>Aguardando pagamento</h2><IconeComanda nome="credit_card_off" /></div>
      <strong>{dados?.pagamentos_disponiveis ? valor(dados.aguardando_pagamento) : carregando ? '—' : 'Indisponível'}</strong><p>Atendimentos concluídos com saldo pendente</p></article>
    <article className="comanda-indicador"><div><h2>Saldo a receber</h2><IconeComanda nome="payments" /></div>
      <strong>{dados?.pagamentos_disponiveis ? moeda(dados.valor_abertas) : '—'}</strong><p>Total que falta receber</p></article>
    <article className="comanda-indicador"><div><h2>Recebido no período</h2><IconeComanda nome="task_alt" /></div>
      <strong>{dados?.pagamentos_disponiveis && dados.recebido_no_periodo != null ? moeda(dados.recebido_no_periodo) : '—'}</strong><p>Pagamentos confirmados menos estornos</p></article>
  </div>;
}
export function ItensComanda({ comanda, tabela = false }: { comanda: Comanda; tabela?: boolean }) {
  if (tabela && comanda.itens.length) return <div className="comanda-tabela-rolagem" tabIndex={0} role="region" aria-label="Itens da comanda, role horizontalmente em telas pequenas"><table className="comanda-tabela-itens">
    <caption>Itens registrados e preços históricos</caption><thead><tr><th scope="col">Descrição</th><th scope="col">Categoria</th><th scope="col">Quantidade</th><th scope="col">Valor unitário</th><th scope="col">Subtotal</th></tr></thead>
    <tbody>{comanda.itens.map((item) => <tr key={item.id}><th scope="row">{item.descricao}{item.desconto_tipo === 'cortesia' ? <small> · Cortesia integral</small> : Number(item.desconto_aplicado) > 0 && <small> · Desconto: {moeda(item.desconto_aplicado!)}</small>}</th><td data-campo="Categoria">{item.tipo === 'servico' ? 'Serviço' : item.tipo === 'produto' ? 'Produto' : item.tipo}</td><td data-campo="Quantidade">{item.quantidade}</td><td data-campo="Unitário">{moeda(item.preco_unitario)}</td><td data-campo="Subtotal">{moeda(item.subtotal)}</td></tr>)}</tbody>
  </table></div>;
  return comanda.itens.length ? <ul className="comanda-itens">{comanda.itens.map((item) => <li key={item.id}>
    <div><span className="comanda-quantidade">{item.quantidade}×</span><span>{item.descricao}</span></div>
    <div className="comanda-item-preco"><small>{moeda(item.preco_unitario)} / un.{item.desconto_tipo === 'cortesia' ? ' · Cortesia integral' : Number(item.desconto_aplicado) > 0 ? ` · Desconto: ${moeda(item.desconto_aplicado!)}` : ''}</small><strong>{moeda(item.subtotal)}</strong></div>
  </li>)}</ul> : <p className="comanda-sem-itens">Nenhum item registrado.</p>;
}
export function CardComanda({ comanda, aoDetalhar }: { comanda: Comanda; aoDetalhar: (id: string) => void }) {
  const estado = classificacaoComanda(comanda);
  const avulsa = comanda.tipo === 'avulsa';
  const cliente = comanda.cliente?.nome ?? 'Cliente não identificado';
  const titulo = avulsa ? 'Venda avulsa' : cliente;
  const atendimento = comanda.atendimento;
  const itensVisiveis = comanda.itens.slice(0, 4);
  const adicionais = comanda.itens.length - itensVisiveis.length;
  const saldo = estado !== 'restrito' && comanda.saldo_financeiro != null && Number(comanda.saldo_financeiro) > 0
    ? moeda(comanda.saldo_financeiro) : null;
  return <article className={`comanda-card comanda-card-${estado}`}>
    <header><div className="comanda-card-identificacao"><span tabIndex={0} title={comanda.id} aria-label={`Identificador completo da comanda: ${comanda.id}`}>{identificarComanda(comanda.id)}<span className="comanda-id-completo">{comanda.id}</span></span>
      <span className={`comanda-status comanda-status-${estado}`}>{statusApresentacao[estado]}</span></div>
      <div className="comanda-pessoa"><span className="comanda-avatar" aria-hidden="true">
        {avulsa && !comanda.cliente ? <IconeComanda nome="receipt_long" /> : iniciaisAgenda(cliente)}
      </span><div><h2>{titulo}</h2>
        {avulsa && comanda.cliente && <p>{cliente}</p>}
        {comanda.profissional ? <p><IconeComanda nome="person" />{comanda.profissional.nome}</p> : <p>{comanda.filial.nome}</p>}
      </div></div>
      {atendimento ? <>
        <p className="comanda-agendamento"><IconeComanda nome="schedule" />{dataAtendimento(atendimento.data)} · {atendimento.hora_inicio.slice(0, 5)}–{atendimento.hora_fim.slice(0, 5)}</p>
        <p className="comanda-atendimento-status">Atendimento: {statusAtendimento[atendimento.status] ?? atendimento.status}</p>
      </> : comanda.data_abertura && <p className="comanda-agendamento"><IconeComanda nome="schedule" />{instanteRecife(comanda.data_abertura)}</p>}
    </header>
    <div className="comanda-card-corpo"><h3>{avulsa ? 'Produtos' : 'Itens da comanda'} <span>({comanda.itens.length})</span></h3>
      {itensVisiveis.length ? <ul className="comanda-itens">{itensVisiveis.map(item => <li key={item.id}>
        <div><span className="comanda-quantidade">{item.quantidade}×</span><span>{item.descricao}
          {item.desconto_tipo === 'cortesia' && <small>Cortesia integral</small>}
          {item.desconto_tipo !== 'cortesia' && Number(item.desconto_aplicado) > 0 && <small>Desconto: {moeda(item.desconto_aplicado!)}</small>}
        </span></div><strong title={`Valor unitário: ${moeda(item.preco_unitario)}`}>{moeda(item.subtotal)}</strong>
      </li>)}</ul> : <p className="comanda-sem-itens">Nenhum item registrado.</p>}
      {adicionais > 0 && <p className="comanda-itens-adicionais">+{adicionais} {adicionais === 1 ? 'item nos detalhes' : 'itens nos detalhes'}</p>}
    </div>
    <footer><div><span>Total dos itens</span><strong>{moeda(comanda.total)}</strong>
      {saldo && <small>Saldo pendente: {saldo}</small>}</div>
      <button type="button" onClick={() => aoDetalhar(comanda.id)} aria-label={avulsa ? `Ver comanda avulsa, ${comanda.id}` : `Ver comanda de ${cliente}, ${comanda.id}`}>
        Ver comanda <IconeComanda nome="arrow_forward" /></button></footer>
  </article>;
}
