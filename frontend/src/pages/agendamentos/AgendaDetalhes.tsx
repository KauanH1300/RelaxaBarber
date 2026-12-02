import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Icone } from '../../components/Icone';
import { consultarComandas, dataAtendimento, moeda, statusAtendimento, statusComanda } from '../../services/comandas';
import type { Comanda } from '../../services/comandas';
import { consultarFinanceiro, podeConsultar } from '../../services/financeiro';
import type { ResumoFinanceiro } from '../../services/financeiro';
import type { UsuarioAgenda } from '../../services/permissoesAgenda';
import { DetalheComanda } from '../comandas/DetalheComanda';
import '../comandas/Comandas.css';
import { LinhaTempoCliente } from '../unidade/LinhaTempoCliente';
import { contextoAtual } from '../../services/filialAtiva';
import { consultarReagendamento } from '../../services/reagendamento';
import type { HistoricoReagendamento } from '../../services/reagendamento';
import { mensagemErro } from '../../services/erros';

interface Reserva {
  id: string;
  codigoPublico?: string;
  status: string;
  clienteId: string;
  cliente: string;
  contato: string;
  barbeiroId: string;
  barbeiroNome: string;
  data: string;
  horario: string;
  termino: string;
  servicos: string[];
  observacoes: string | null;
}

interface Props {
  item: Reserva;
  usuario: UsuarioAgenda;
  filialId: string;
  filialNome?: string;
  revisao: number;
  aoFechar: () => void;
  aoAtualizar: () => void;
  modalAberto: boolean;
  acaoPrincipal?: ReactNode;
  acoesSecundarias?: ReactNode;
  acaoAdicional?: ReactNode;
  editarObservacoes?: ReactNode;
  formularioObservacoes?: ReactNode;
  children: ReactNode;
}

const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

export function AgendaDetalhes({ item, usuario, filialId, filialNome, revisao, aoFechar, aoAtualizar, modalAberto,
  acaoPrincipal, acoesSecundarias, acaoAdicional, editarObservacoes, formularioObservacoes, children }: Props) {
  const fechar = useRef<HTMLButtonElement>(null);
  const abrirHistorico = useRef<HTMLButtonElement>(null);
  const dialogoHistorico = useRef<HTMLDialogElement>(null);
  const [resultado, setResultado] = useState<{ comanda: Comanda | null; financeiro?: ResumoFinanceiro; erro?: string }>();
  const [tentativa, setTentativa] = useState(0);
  const [abrirComanda, setAbrirComanda] = useState(false);
  const [historico, setHistorico] = useState<'cliente' | 'reagendamentos' | null>(null);
  const podeVerComanda = ['admin', 'recepcao'].includes(usuario.perfil) || usuario.id === item.barbeiroId;
  const telefone = item.contato?.replace(/\D/g, '') ?? '';
  const whatsapp = telefone.length === 10 || telefone.length === 11 ? '55' + telefone : telefone;
  const nacional = /^55\d{10,11}$/.test(telefone) ? telefone.slice(2) : telefone;
  const telefoneFormatado = /^(\d{2})(\d{4,5})(\d{4})$/.test(nacional)
    ? nacional.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3') : item.contato;
  const iniciais = item.cliente.trim().split(/\s+/).filter(Boolean);
  const avatar = [iniciais[0], iniciais.length > 1 ? iniciais.at(-1) : undefined].map(nome => nome?.[0]).join('').toLocaleUpperCase('pt-BR');
  const duracao = minutos(item.termino) - minutos(item.horario);

  useEffect(() => { fechar.current?.focus(); }, []);

  useEffect(() => {
    if (!historico) return;
    const dialogo = dialogoHistorico.current;
    const botao = historico === 'cliente' ? abrirHistorico.current : document.activeElement;
    dialogo?.showModal();
    return () => {
      dialogo?.close();
      if (botao instanceof HTMLElement && botao.isConnected) botao.focus({ preventScroll: true });
    };
  }, [historico]);

  useEffect(() => {
    if (!podeVerComanda) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function carregar() {
      const filtros = { busca: item.cliente.slice(0, 100), profissional_id: item.barbeiroId, data_inicio: '', data_fim: '', status: '' as const };
      let pagina = 1;
      let comanda: Comanda | undefined;
      try {
        while (!signal.aborted) {
          const resposta = await consultarComandas(filtros, pagina, signal);
          comanda = resposta.itens.find(c => c.agendamento_id === item.id);
          if (comanda || pagina * resposta.tamanho >= resposta.total || !resposta.itens.length) break;
          pagina++;
        }
        if (signal.aborted) return;
        setResultado({ comanda: comanda ?? null });
        if (comanda && podeConsultar(usuario, comanda)) {
          try {
            const financeiro = await consultarFinanceiro(comanda, signal);
            if (!signal.aborted) setResultado({ comanda, financeiro });
          } catch {
            if (!signal.aborted) setResultado({ comanda, erro: 'Resumo financeiro indisponível.' });
          }
        }
      } catch {
        if (!signal.aborted) setResultado({ comanda: null, erro: 'Não foi possível consultar a comanda.' });
      }
    }
    void carregar();
    return () => controller.abort();
  }, [item.id, item.cliente, item.barbeiroId, usuario, podeVerComanda, revisao, tentativa]);

  const comanda = resultado?.comanda;
  const financeiro = resultado?.financeiro;
  const dados = [
    { rotulo: 'Profissional', valor: item.barbeiroNome, icone: 'person' },
    { rotulo: 'Unidade', valor: filialNome, icone: 'location_on' },
    { rotulo: 'Data', valor: dataAtendimento(item.data), icone: 'calendar_today' },
    { rotulo: 'Horário', valor: `${item.horario}–${item.termino}${duracao > 0 ? ` · ${duracao} min` : ''}`, icone: 'schedule' },
  ];
  return <>
    <aside className="agenda-detalhes" aria-label="Detalhes do agendamento" inert={modalAberto || abrirComanda}
      onKeyDown={e => { if (e.key === 'Escape') aoFechar(); }}>
      <header className="agenda-detalhes-topo">
        <div><p className="agenda-identidade">{item.codigoPublico ?? 'Agendamento'}</p><h2>Detalhes do atendimento</h2></div>
        <button ref={fechar} className="agenda-detalhes-fechar" type="button" aria-label="Fechar detalhes" onClick={aoFechar}><Icone nome="close" /></button>
        <span className="agenda-status" data-status={item.status}>{statusAtendimento[item.status] ?? item.status}</span>
      </header>
      <div className="agenda-detalhes-corpo">
        <section className="agenda-detalhes-card">
          <div className="agenda-detalhes-cliente">
            <span className="agenda-detalhes-avatar" aria-hidden="true">{avatar}</span>
            <div><h3>{item.cliente}</h3>{telefoneFormatado && <p>{telefoneFormatado}</p>}</div>
            {whatsapp.length >= 12 && whatsapp.length <= 15 &&
              <a className="agenda-whatsapp" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">
                <Icone nome="chat" /> WhatsApp
              </a>}
          </div>
          {!!item.clienteId && <button ref={abrirHistorico} type="button" className="agenda-historico"
            aria-haspopup="dialog" onClick={() => setHistorico('cliente')}><Icone nome="history" /> Histórico de atendimentos</button>}
        </section>
        <section className="agenda-detalhes-card">
          <h3>Dados do agendamento</h3>
          <dl className="agenda-detalhes-dados">{dados.filter(dado => dado.valor).map(dado => <div key={dado.rotulo}>
            <dt><Icone nome={dado.icone} />{dado.rotulo}</dt><dd>{dado.valor}</dd>
          </div>)}</dl>
          <section className="agenda-detalhes-subsecao">
            <h4><Icone nome="content_cut" /> Serviços</h4>
            <ul>{item.servicos.map((nome, i) => <li key={i}>{nome}</li>)}</ul>
          </section>
          <section className="agenda-detalhes-subsecao">
            <div className="agenda-detalhes-linha"><h4>Observações</h4>{editarObservacoes}</div>
            {formularioObservacoes ?? <p className="agenda-observacoes">{item.observacoes || 'Sem observações.'}</p>}
          </section>
        </section>
        {podeVerComanda && <section className="agenda-detalhes-card">
          <div className="agenda-detalhes-linha"><h3><Icone nome="receipt_long" /> Comanda vinculada</h3>
            {comanda && <span className="agenda-status agenda-comanda-status">{statusComanda[comanda.status]}</span>}
          </div>
          {!resultado && <p role="status">Carregando comanda…</p>}
          {resultado && !comanda && !resultado.erro && <p>Nenhuma comanda vinculada encontrada.</p>}
          {comanda && <dl className="agenda-detalhes-valores">
              <dt>Total</dt><dd>{moeda(financeiro?.total ?? comanda.total)}</dd>
              {financeiro?.recebido_liquido != null && <><dt>Recebido</dt><dd>{moeda(financeiro.recebido_liquido)}</dd></>}
              {financeiro?.saldo != null && <><dt className="agenda-saldo">Saldo pendente</dt><dd className="agenda-saldo">{moeda(financeiro.saldo)}</dd></>}
            </dl>}
          {resultado?.erro && <><p role="status">{resultado.erro}</p>
            <button type="button" onClick={() => { setResultado(undefined); setTentativa(n => n + 1); }}>
              <Icone nome="refresh" /> Tentar novamente
            </button></>}
        </section>}
        <div className="agenda-detalhes-acoes">{children}
          <button type="button" aria-haspopup="dialog" onClick={() => setHistorico('reagendamentos')}>
            <Icone nome="history" /> Histórico de reagendamentos
          </button>
        </div>
      </div>
      {(acaoPrincipal || acoesSecundarias || acaoAdicional || comanda) && <footer className="agenda-detalhes-rodape">
        {acoesSecundarias}
        {comanda && <button type="button" className={acaoPrincipal && item.status !== 'em_atendimento' ? 'agenda-acao-secundaria' : 'btn-novo'}
          onClick={() => setAbrirComanda(true)}>
          <Icone nome="receipt_long" />{item.status === 'em_atendimento' ? 'Gerenciar comanda' : 'Visualizar comanda'}
        </button>}
        {acaoPrincipal}
        {acaoAdicional}
      </footer>}
    </aside>
    {historico && <dialog ref={dialogoHistorico} className="agenda-historico-dialogo" aria-labelledby="agenda-historico-titulo"
      onCancel={e => { e.preventDefault(); setHistorico(null); }}>
      <header>
        <Icone nome="history" />
        <div><h2 id="agenda-historico-titulo">{historico === 'cliente' ? 'Histórico de atendimentos' : 'Histórico de reagendamentos'}</h2><p>{item.cliente}</p></div>
        <button type="button" autoFocus aria-label="Fechar histórico" onClick={() => setHistorico(null)}><Icone nome="close" /></button>
      </header>
      <div className="agenda-historico-conteudo">
        {historico === 'cliente' ? <LinhaTempoCliente clienteId={item.clienteId} filialId={filialId} mostrarTitulo={false} />
          : <HistoricoReserva id={item.id} />}
      </div>
    </dialog>}
    {abrirComanda && comanda && <DetalheComanda id={comanda.id} aoFechar={() => { setAbrirComanda(false); aoAtualizar(); }}
      aoAtualizar={aoAtualizar} />}
  </>;
}

function HistoricoReserva({ id }: { id: string }) {
  const [registros, setRegistros] = useState<HistoricoReagendamento[]>();
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    consultarReagendamento(id, contextoAtual(), controller.signal).then(({ historico }) => {
      if (!controller.signal.aborted) setRegistros(historico);
    }).catch(falha => {
      if (!controller.signal.aborted) setErro(mensagemErro(falha, 'Não foi possível consultar o histórico de reagendamentos.'));
    });
    return () => controller.abort();
  }, [id, tentativa]);
  if (erro) return <><p role="alert">{erro}</p><button type="button" onClick={() => {
    setErro(''); setTentativa(n => n + 1);
  }}>Tentar novamente</button></>;
  if (!registros) return <p role="status">Consultando histórico…</p>;
  if (!registros.length) return <p>Nenhum reagendamento registrado.</p>;
  return <ol className="cliente-linha-tempo">{registros.map(registro => <li key={registro.id}><article>
    <h4>{dataAtendimento(registro.data_anterior)} · {registro.hora_inicio_anterior.slice(0, 5)} → {dataAtendimento(registro.data_nova)} · {registro.hora_inicio_nova.slice(0, 5)}</h4>
    <p>{registro.motivo || 'Sem motivo adicional'}</p>
    {registro.registrado_em && <p>{new Date(registro.registrado_em).toLocaleString('pt-BR')}</p>}
    <p>Autor: {registro.registrado_por || registro.registrado_por_cliente || 'Não informado'}</p>
  </article></li>)}</ol>;
}
