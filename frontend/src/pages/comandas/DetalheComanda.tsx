import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Comanda } from '../../services/comandas';
import { classificacaoComanda, dataAtendimento, detalharComanda, erroConsultaComanda, identificarComanda, instanteRecife, moeda, statusApresentacao, statusAtendimento, statusComanda } from '../../services/comandas';
import { FinanceiroComanda } from './FinanceiroComanda';
import { AcaoDetalhe, HistoricosDetalhe, IconeComanda, ListaItensDetalhe, RegistroHistorico } from './ComponentesComanda';
import { AdicionarServico } from './AdicionarServico';
import { EditarServicos } from './EditarServicos';
import { BeneficiosComanda } from './BeneficiosComanda';
import { CancelarComanda } from './CancelarComanda';
import { VendaAvulsaDetalhe } from './VendaAvulsa';
import { ProdutosAgendados } from './ProdutosAgendados';
import './DetalheComanda.css';
import { DestinosPagamento } from './destinosPagamento';

export function ConteudoDetalhe({ comanda, acoes }: { comanda: Comanda; acoes?: ReactNode }) {
  return <>
    <section className="pdv-identificacao" aria-label="Identificação da comanda">
    <div className="comanda-detalhe-pessoas">
      <section className="comanda-detalhe-pessoa" aria-label="Cliente da comanda">
        <span className="comanda-avatar" aria-hidden="true">{comanda.cliente.nome.trim().split(/\s+/).slice(0, 2).map((nome) => nome[0]).join('')}</span>
        <div><p>Cliente</p><h3>{comanda.cliente.nome}</h3></div>
      </section>
      <section className="comanda-detalhe-profissional" aria-label="Profissional responsável">
        <span className="comanda-avatar" aria-hidden="true"><IconeComanda nome="person" /></span>
        <div><p>Profissional responsável</p><h3>{comanda.profissional.nome}</h3></div>
      </section>
    </div>
    <dl className="comanda-detalhe-dados">
      <div><dt>Filial</dt><dd>{comanda.filial.nome}</dd></div>
      <div><dt>Data do atendimento</dt><dd>{dataAtendimento(comanda.atendimento.data)}</dd></div>
      <div><dt>Horário</dt><dd>{comanda.atendimento.hora_inicio.slice(0, 5)}–{comanda.atendimento.hora_fim.slice(0, 5)}</dd></div>
      {comanda.data_abertura && <div><dt>Abertura</dt><dd>{instanteRecife(comanda.data_abertura)}</dd></div>}
      <div><dt>Atendimento</dt><dd>{statusAtendimento[comanda.atendimento.status] ?? comanda.atendimento.status}</dd></div>
    </dl>
    </section>
    {acoes ?? <ListaItensDetalhe comanda={comanda} />}
    {comanda.descontos && <details className="comanda-identificadores"><summary>Composição dos descontos</summary>
      <dl aria-label="Composição dos descontos"><dt>Total bruto histórico</dt><dd>{moeda(comanda.descontos.total_bruto)}</dd><dt>Descontos individuais e cortesias</dt><dd>{moeda(comanda.descontos.desconto_itens)}</dd><dt>Subtotal após benefícios individuais</dt><dd>{moeda(comanda.descontos.subtotal)}</dd><dt>Desconto geral</dt><dd>{moeda(comanda.descontos.desconto_geral)}</dd></dl>
    </details>}
    <RegistroHistorico><details className="comanda-identificadores"><summary>Histórico e identificação</summary>
      <dl className="comanda-auditoria"><dt>Estado operacional histórico</dt><dd>{statusComanda[comanda.status]}</dd>
        <dt>Fechamento operacional histórico</dt><dd>{instanteRecife(comanda.data_fechamento)}</dd>
        <dt>Fechamento financeiro comprovado</dt><dd>{instanteRecife(comanda.fechamento_financeiro_em ?? null)}</dd>
      </dl>
      <dl><dt>Comanda</dt><dd>{comanda.id}</dd><dt>Agendamento</dt><dd>{comanda.agendamento_id}</dd></dl>
    </details></RegistroHistorico>
  </>;
}

export function DetalheComanda({ id, aoFechar, aoAtualizar }: { id: string; aoFechar: () => void; aoAtualizar?: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [cabecalhoPagamento, setCabecalhoPagamento] = useState<HTMLDivElement | null>(null);
  const [rodapePagamento, setRodapePagamento] = useState<HTMLDivElement | null>(null);
  const [comanda, setComanda] = useState<Comanda | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [tentativa, setTentativa] = useState(0);
  const [financeiroBloqueado, setFinanceiroBloqueado] = useState(true);
  const [motivoFinanceiro, setMotivoFinanceiro] = useState('Aguarde a consulta financeira antes de adicionar serviços.');
  const atualizarBloqueioFinanceiro = useCallback((bloqueado: boolean, motivo?: string) => {
    setFinanceiroBloqueado(bloqueado); setMotivoFinanceiro(motivo ?? '');
  }, []);
  const [itensBloqueados, setItensBloqueados] = useState(true);
  const [edicaoBloqueada, setEdicaoBloqueada] = useState(false);
  const [beneficiosBloqueados, setBeneficiosBloqueados] = useState(false);
  const [cancelamentoBloqueado, setCancelamentoBloqueado] = useState(false);
  const [produtosBloqueados, setProdutosBloqueados] = useState(false);
  useEffect(() => {
    const alvo = dialogo.current;
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    alvo?.showModal();
    return () => { alvo?.close(); if (anterior?.isConnected) anterior.focus(); else document.querySelector<HTMLButtonElement>('.comandas-cabecalho button')?.focus(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    detalharComanda(id, controller.signal).then((dados) => {
      if (!controller.signal.aborted) { setComanda(dados); setErro(''); }
    }).catch((falha: unknown) => {
      if (!controller.signal.aborted) {
        setErro(erroConsultaComanda(falha, true));
        const status = (falha as { response?: { status?: number } })?.response?.status;
        if (status && [401, 403, 404].includes(status)) setComanda(null);
      }
    }).finally(() => { if (!controller.signal.aborted) setCarregando(false); });
    return () => controller.abort();
  }, [id, tentativa]);
  const estado = comanda ? classificacaoComanda(comanda) : null;
  function atualizar() {
    if (dialogo.current?.open) setTentativa(n => n + 1);
    aoAtualizar?.();
  }

  return <DestinosPagamento.Provider value={{ cabecalho: cabecalhoPagamento, rodape: rodapePagamento }}>
    <dialog ref={dialogo} className="comanda-dialogo comanda-pdv" aria-labelledby="comanda-detalhe-titulo" onCancel={(event) => { event.preventDefault(); aoFechar(); }}
    onKeyDown={(event) => {
      if (event.key !== 'Tab') return;
      const detalhesFechados = [...event.currentTarget.querySelectorAll('details:not([open])')];
      const controles = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, a[href], [tabindex="0"]')]
        .filter((elemento) => elemento.getClientRects().length > 0 && detalhesFechados.every((detalhe) => !detalhe.contains(elemento) || detalhe.querySelector(':scope > summary') === elemento));
      const primeiro = controles[0];
      const ultimo = controles.at(-1);
      if (event.shiftKey && document.activeElement === primeiro) { event.preventDefault(); ultimo?.focus(); }
      else if (!event.shiftKey && document.activeElement === ultimo) { event.preventDefault(); primeiro?.focus(); }
    }}>
    <header><div>
      <div className="comanda-pdv-identidade"><h2 id="comanda-detalhe-titulo">
        <span className="pdv-titulo-detalhe">Detalhes da comanda</span><span className="pdv-titulo-pagamento">Registrar pagamento</span>
      </h2>
        {estado && <span className={`comanda-status comanda-status-${estado}`}>{statusApresentacao[estado]}</span>}</div>
      <p>{identificarComanda(id)}{comanda && <> · {comanda.tipo === 'avulsa' ? 'Venda avulsa' : 'Atendimento agendado'}</>}</p>
    </div>
      <div className="comanda-pdv-acoes-cabecalho">
        <div ref={setCabecalhoPagamento} className="pdv-cabecalho-pagamento" />
        <button type="button" autoFocus onClick={aoFechar} aria-label="Fechar detalhes"><IconeComanda nome="close" /></button>
        <button type="button" className="comanda-pdv-ir-financeiro" onClick={() => {
          const financeiro = dialogo.current?.querySelector('.comanda-financeiro');
          financeiro?.scrollIntoView({ block: 'start' });
          financeiro?.querySelector<HTMLElement>('h3[tabindex]')?.focus({ preventScroll: true });
        }}>Financeiro</button>
      </div></header>
    <div className="comanda-dialogo-conteudo" aria-busy={carregando}>
      {carregando ? <p role="status">Carregando detalhes da comanda…</p> : <>
        {erro && <div className="comandas-estado"><p role="alert">{erro}</p><button onClick={() => { if (!comanda) setCarregando(true); setTentativa((n) => n + 1); }}>Tentar novamente</button></div>}
        {comanda && <HistoricosDetalhe>{comanda.tipo === 'avulsa' ? <VendaAvulsaDetalhe comanda={comanda} aoAtualizar={atualizar} /> : <div className="comanda-detalhe-layout"><div className="comanda-detalhe-operacional"><ConteudoDetalhe comanda={comanda} acoes={<>
          <ProdutosAgendados comanda={comanda} bloqueado={financeiroBloqueado || itensBloqueados || edicaoBloqueada || beneficiosBloqueados || cancelamentoBloqueado || !!erro} aoBloqueio={setProdutosBloqueados} aoAtualizar={atualizar} />
          <AdicionarServico comanda={comanda} bloqueado={produtosBloqueados || financeiroBloqueado || edicaoBloqueada || beneficiosBloqueados || cancelamentoBloqueado || !!erro} motivoBloqueio={erro ? 'Não foi possível atualizar os detalhes da comanda. Tente novamente antes de adicionar serviços.' : motivoFinanceiro} aoBloqueio={setItensBloqueados} aoAtualizar={atualizar} />
          <AcaoDetalhe titulo="Ajustar serviços">
            <EditarServicos comanda={comanda} bloqueado={produtosBloqueados || financeiroBloqueado || itensBloqueados || beneficiosBloqueados || cancelamentoBloqueado || !!erro} aoBloqueio={setEdicaoBloqueada} aoAtualizar={atualizar} />
          </AcaoDetalhe>
          <AcaoDetalhe titulo="Descontos e cortesias">
            <BeneficiosComanda comanda={comanda} bloqueado={produtosBloqueados || financeiroBloqueado || itensBloqueados || edicaoBloqueada || cancelamentoBloqueado || !!erro} aoBloqueio={setBeneficiosBloqueados} aoAtualizar={atualizar} />
          </AcaoDetalhe>
          <AcaoDetalhe titulo="Cancelamento" destrutiva>
            <CancelarComanda comanda={comanda} bloqueado={produtosBloqueados || financeiroBloqueado || itensBloqueados || edicaoBloqueada || beneficiosBloqueados || !!erro} aoBloqueio={setCancelamentoBloqueado} aoAtualizar={atualizar} />
          </AcaoDetalhe>
        </>} /></div><FinanceiroComanda comanda={comanda} bloqueioExterno={produtosBloqueados || itensBloqueados || edicaoBloqueada || beneficiosBloqueados || cancelamentoBloqueado} aoBloqueio={atualizarBloqueioFinanceiro} aoConfirmar={atualizar} /></div>}
        </HistoricosDetalhe>}
      </>}
    </div>
    <footer className="pdv-rodape"><button type="button" className="pdv-fechar-rodape" onClick={aoFechar}>Fechar</button>
      <div ref={setRodapePagamento} className="pdv-area-rodape-pagamento" />
    </footer>
  </dialog></DestinosPagamento.Provider>;
}
