import { useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FormEvent } from 'react';
import type { Comanda } from '../../services/comandas';
import { instanteRecife, moeda } from '../../services/comandas';
import { useUsuario } from '../../services/usuario';
import { agoraLocal, centavos, chaveStorage, consultarFinanceiro, dataEfetiva, decimal, enviarFinanceiro, erroFinanceiro, formasPagamento, lerPendente, limparPendente, pagamentosComEstornos, podeConsultar, podeMovimentar, prepararRecebimentos, recuperarFinanceiro, resultadoIncerto, salvarPendente } from '../../services/financeiro';
import type { FormaPagamento, Intencao, ParcelaFormulario, Pendente, ResumoFinanceiro } from '../../services/financeiro';
import { HistoricoComanda } from './HistoricoComanda';
import { SeletorOpcoes } from '../portal/SeletoresReagendamento';
import { IconeComanda, RegistroHistorico } from './ComponentesComanda';
import { DestinosPagamento } from './destinosPagamento';

type Parcela = ParcelaFormulario & { id: string };
const novaParcela = (valor = 0): Parcela => ({ id: crypto.randomUUID(), valor: valor > 0 ? decimal(valor).replace('.', ',') : '', forma: 'pix', confirmado: false });
const iconePagamento: Record<FormaPagamento, string> = { pix: 'pix', dinheiro: 'payments', debito: 'credit_card', credito: 'credit_card' };

function somarParcelas(parcelas: ParcelaFormulario[]) {
  try { return parcelas.reduce((total, parcela) => total + (parcela.valor ? centavos(parcela.valor) : 0), 0); }
  catch { return null; }
}
const titulos = { pagamentos: 'Recuperar pagamento antigo', recebimentos: 'Registrar recebimentos confirmados', estornos: 'Registrar estorno', 'fechamento-financeiro': 'Receber e fechar comanda', 'habilitacao-financeira': 'Habilitar financeiro da reserva pública' };

interface Coordenacao { bloqueioExterno?: boolean; aoBloqueio?: (b: boolean, motivo?: string) => void }
export function FinanceiroComanda({ comanda, aoConfirmar, bloqueioExterno, aoBloqueio }: { comanda: Comanda; aoConfirmar?: () => void } & Coordenacao) {
  const usuario = useUsuario();
  if (!podeConsultar(usuario, comanda)) return <section className="comanda-financeiro"><h3>Financeiro</h3><p>Consulta financeira restrita às suas próprias comandas.</p></section>;
  return <PainelFinanceiro key={`${usuario.id}:${comanda.filial_id}:${comanda.id}`} comanda={comanda} usuarioId={usuario.id} admin={usuario.perfil === 'admin'} gestor={['admin', 'recepcao'].includes(usuario.perfil)} aoConfirmar={aoConfirmar} bloqueioExterno={bloqueioExterno} aoBloqueio={aoBloqueio} />;
}

function PainelFinanceiro({ comanda, usuarioId, admin, gestor, aoConfirmar, bloqueioExterno, aoBloqueio }: { comanda: Comanda; usuarioId: string; admin: boolean; gestor: boolean; aoConfirmar?: () => void } & Coordenacao) {
  const storage = chaveStorage(usuarioId, comanda);
  const [resumo, setResumo] = useState<ResumoFinanceiro | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [revisao, setRevisao] = useState(0);
  const [recuperacao] = useState(() => {
    try { return { pendente: lerPendente(storage), erro: '' }; }
    catch { return { pendente: null, erro: 'Não foi possível recuperar o registro temporário. Preserve os dados e procure o administrador antes de lançar novamente.' }; }
  });
  const [pendente, setPendente] = useState<Pendente | null>(recuperacao.pendente);
  const [confirmacao, setConfirmacao] = useState<Intencao | null>(null);
  const [pagamentoAberto, setPagamentoAberto] = useState(false);
  const destinos = useContext(DestinosPagamento);
  const formularioPagamento = useId();
  const voltarPagamento = useRef<HTMLButtonElement>(null);
  const tituloPagamento = useRef<HTMLHeadingElement>(null);
  const iniciarPagamento = useRef<HTMLButtonElement>(null);
  const [parcelas, setParcelas] = useState<Parcela[]>(() => [novaParcela()]);
  const [data, setData] = useState(agoraLocal);
  const [motivo, setMotivo] = useState('');
  const [conferido, setConferido] = useState(false);
  const [valorEstorno, setValorEstorno] = useState('');
  const [motivoEstorno, setMotivoEstorno] = useState('');
  const [dataEstorno, setDataEstorno] = useState(agoraLocal);
  const [pagamentoId, setPagamentoId] = useState('');
  const formularioEstorno = useRef<HTMLDetailsElement>(null);
  const trava = useRef(false);
  const montado = useRef(true);
  useEffect(() => {
    if (pagamentoAberto) (voltarPagamento.current ?? tituloPagamento.current)?.focus();
  }, [pagamentoAberto, confirmacao]);
  useEffect(() => { montado.current = true; return () => { montado.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    consultarFinanceiro(comanda, controller.signal).then((dados) => {
      if (!controller.signal.aborted) setResumo(dados);
    }).catch((falha: unknown) => {
      if (!controller.signal.aborted) {
        setResumo(null);
        const status = (falha as { response?: { status?: number } })?.response?.status;
        setErro(status && status < 500 ? erroFinanceiro(falha) : 'Não foi possível consultar o financeiro. Use Consultar estado para atualizar os dados, sem refazer uma cobrança já confirmada.');
      }
    }).finally(() => { if (!controller.signal.aborted) setCarregando(false); });
    return () => controller.abort();
  }, [comanda, revisao]);
  function atualizar() { setCarregando(true); setConfirmacao(null); setConferido(false); setRevisao((n) => n + 1); }
  const movimentavel = resumo && podeMovimentar(comanda, resumo);
  const bloqueado = ocupado || carregando || !!pendente || !!recuperacao.erro || !!confirmacao || !!bloqueioExterno;
  useEffect(() => {
    const motivo = ocupado ? 'Uma operação financeira está em andamento. Aguarde a confirmação antes de adicionar serviços.'
      : carregando ? 'Aguarde a consulta financeira antes de adicionar serviços.'
      : pendente ? 'Há uma operação financeira aguardando confirmação. Recupere a operação original antes de adicionar serviços.'
      : recuperacao.erro ? 'Não foi possível recuperar o registro financeiro temporário. Preserve os dados e procure o administrador.'
      : confirmacao ? 'Conclua ou cancele a revisão da operação financeira antes de adicionar serviços.' : '';
    aoBloqueio?.(ocupado || carregando || !!pendente || !!recuperacao.erro || !!confirmacao, motivo);
  }, [ocupado, carregando, pendente, recuperacao.erro, confirmacao, aoBloqueio]);
  const pagamentos = resumo && resumo.situacao !== 'nao_verificado' ? pagamentosComEstornos(resumo.historico) : [];
  const pagamentosElegiveis = pagamentos.filter((p) => centavos(p.liquido) > 0);
  function selecionarEstorno(id: string) {
    setPagamentoId(id); setValorEstorno('');
    if (formularioEstorno.current) {
      formularioEstorno.current.open = true;
      formularioEstorno.current.querySelector<HTMLButtonElement>('.agenda-seletor-controle')?.focus();
    }
  }
  function alterarParcela(id: string, mudanca: Partial<ParcelaFormulario>) {
    setParcelas((atuais) => atuais.map((p) => p.id === id ? { ...p, ...mudanca, confirmado: mudanca.confirmado ?? false } : p));
  }
  function preparar(event: FormEvent) {
    event.preventDefault();
    if (!resumo || !movimentavel || bloqueado) return;
    setErro(''); setAviso('');
    try {
      const payload = prepararRecebimentos(resumo, parcelas, data, admin);
      setConfirmacao({ operacao: 'recebimentos', payload });
    } catch (falha) { setErro((falha as Error).message); }
  }
  function prepararEstorno(event: FormEvent) {
    event.preventDefault();
    if (!admin || !movimentavel || bloqueado) return;
    setErro(''); setAviso('');
    try {
      const pagamento = pagamentos.find((p) => p.id === pagamentoId);
      const quantia = centavos(valorEstorno);
      if (!pagamento || quantia <= 0 || quantia > centavos(pagamento.liquido)) throw new Error('Selecione um pagamento e um valor dentro do limite disponível.');
      if (!motivoEstorno.trim()) throw new Error('Informe o motivo do estorno.');
      setConfirmacao({ operacao: 'estornos', payload: { pagamento_id: pagamento.id, valor: decimal(quantia), motivo: motivoEstorno.trim(), efetivado_em: dataEfetiva(dataEstorno, true, pagamento.recebido_em) } });
    } catch (falha) { setErro((falha as Error).message); }
  }
  async function enviar(operacao: Pendente, recuperar = false) {
    if (trava.current) return;
    trava.current = true; setOcupado(true); setErro(''); setAviso('');
    try {
      // Não substituir uma intenção anterior nem emitir POST sem persistência.
      if (!recuperar) salvarPendente(storage, operacao);
      setPendente(operacao); setConfirmacao(null);
    } catch {
      setErro('Não foi possível preservar a operação. Nenhuma requisição foi enviada. Confira o armazenamento e a pendência anterior.');
      trava.current = false; setOcupado(false); return;
    }
    let confirmada = false;
    try {
      if (recuperar) await recuperarFinanceiro(comanda, storage);
      else if (operacao.operacao !== 'pagamentos') await enviarFinanceiro(comanda, operacao);
      else throw new Error('Pagamento antigo deve ser recuperado do registro original.');
      confirmada = true;
      // Uma nova montagem pode já ter carregado esta intenção. A instância
      // desmontada não a apaga por trás do diálogo reaberto durante o POST.
      if (montado.current) {
        try { limparPendente(storage, operacao); setPendente(null); }
        catch { setErro('Operação confirmada, mas o registro temporário não pôde ser removido. Preserve a chave original para recuperação.'); }
        setAviso('Operação confirmada. Atualizando comanda, resumo e indicadores.');
        setParcelas([novaParcela()]); setMotivo(''); setPagamentoId(''); setValorEstorno(''); setMotivoEstorno(''); setData(agoraLocal());
        if (operacao.operacao === 'recebimentos') setPagamentoAberto(false);
      }
    } catch (falha) {
      if (montado.current) setErro(erroFinanceiro(falha));
      if (montado.current && !recuperar && !resultadoIncerto(falha)) {
        try { limparPendente(storage, operacao); if (montado.current) setPendente(null); }
        catch { if (montado.current) setErro('Preserve o registro temporário e procure o administrador.'); }
      }
    } finally {
      if (montado.current) { setResumo(null); atualizar(); setOcupado(false); }
      trava.current = false;
    }
    if (confirmada) aoConfirmar?.();
  }
  const soma = somarParcelas(parcelas);
  const saldoCentavos = resumo?.saldo == null ? 0 : centavos(resumo.saldo);
  const restante = soma === null ? null : saldoCentavos - soma;
  const integral = restante === 0 && saldoCentavos > 0;
  let erroParcelas = '';
  if (pagamentoAberto && resumo && movimentavel && saldoCentavos > 0 && !pendente) {
    try {
      prepararRecebimentos(resumo, parcelas.map(parcela => ({ ...parcela, confirmado: true })), data, admin);
    } catch (falha) { erroParcelas = (falha as Error).message; }
  }
  const podeRevisar = !bloqueado && !erroParcelas && parcelas.every(parcela => parcela.confirmado);
  const dataLocalFormatada = data && Number.isFinite(new Date(data).getTime())
    ? new Date(data).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Data não informada';
  const quitada = resumo?.saldo === '0.00';
  const antesAtendimento = ['pendente', 'aguardando'].includes(comanda.atendimento?.status ?? '');
  const restricoes = resumo ? [
    resumo.situacao === 'nao_verificado' && (resumo.habilitacao ? 'Reserva pública aguardando conferência financeira da equipe autorizada.' :
      'Conciliação específica necessária para movimentar esta comanda. A habilitação de reservas públicas não está disponível neste estado.'),
    antesAtendimento && 'Pagamentos somente após o início do atendimento. A habilitação financeira é apenas administrativa e não autoriza recebimentos antecipados.',
    resumo.situacao === 'aberto' && !movimentavel && !antesAtendimento && 'Movimentação indisponível neste estado.',
    comanda.tipo === 'avulsa' && resumo.historico.pagamentos.length > 0 && 'Após qualquer pagamento, os itens não podem ser alterados. Estorno financeiro não devolve produtos ao estoque.',
    comanda.tipo === 'avulsa' && resumo.situacao === 'fechado' && 'O fechamento é imutável. Estorno posterior exige tratamento financeiro específico ainda indisponível.',
    resumo.situacao === 'aberto' && resumo.total === '0.00' && 'Comanda sem valor a receber. Gratuidade exige fluxo próprio.',
  ].filter((texto): texto is string => typeof texto === 'string') : [];
  const voltar = <button type="button" ref={voltarPagamento} disabled={ocupado} onClick={() => {
    setPagamentoAberto(false); setConfirmacao(null); setErro('');
    requestAnimationFrame(() => iniciarPagamento.current?.focus());
  }}><IconeComanda nome="arrow_back" />Voltar à comanda</button>;
  const totaisRodape = <dl aria-live="polite">
    <div><dt>Total informado</dt><dd>{soma === null ? '—' : moeda(decimal(soma))}</dd></div>
    <div><dt>Saldo após confirmação</dt><dd>{restante === null || restante < 0 ? '—' : moeda(decimal(restante))}</dd></div>
  </dl>;
  const rodapeRevisar = <div className="pdv-pagamento-rodape" data-integral={integral || undefined}>
    <div>{totaisRodape}
      <small className={erroParcelas ? 'financeiro-erro' : undefined}>{erroParcelas || (integral ? 'A quitação fecha a comanda automaticamente.' : 'Pagamento parcial mantém a comanda aberta.')}</small>
    </div>
    <button type="submit" form={formularioPagamento} className="comandas-botao-dourado" disabled={!podeRevisar}>
      {integral ? 'Revisar quitação' : 'Revisar pagamento'}{soma !== null && soma > 0 ? ` · ${moeda(decimal(soma))}` : ''}
    </button>
  </div>;
  const acoesConfirmacao = confirmacao && <>
    <button type="button" disabled={ocupado} onClick={() => setConfirmacao(null)}>{pagamentoAberto ? 'Editar recebimentos' : 'Voltar'}</button>
    <button type="button" className="comandas-botao-dourado" disabled={ocupado || carregando || bloqueioExterno}
      onClick={() => void enviar({ ...confirmacao, chave: crypto.randomUUID() })}>
      {confirmacao.operacao === 'recebimentos' ? `Confirmar ${moeda(decimal(confirmacao.payload.pagamentos.reduce((total, pagamento) => total + centavos(pagamento.valor), 0)))}` : 'Confirmar operação'}
    </button>
  </>;
  return <section className="comanda-financeiro" data-pagamento={pagamentoAberto || undefined} aria-labelledby="financeiro-titulo" aria-busy={ocupado || carregando}>
    <header className={pagamentoAberto && destinos.cabecalho ? 'pdv-cabecalho-financeiro-interno' : undefined}>
      <h3 id="financeiro-titulo" ref={tituloPagamento} tabIndex={-1}>{pagamentoAberto ? 'Registrar pagamento' : 'Resumo financeiro'}</h3>
      {pagamentoAberto ? !destinos.cabecalho && voltar : <button type="button" disabled={ocupado || carregando} onClick={() => { setErro(''); atualizar(); }}>Consultar estado</button>}
    </header>
    {pagamentoAberto && destinos.cabecalho && createPortal(voltar, destinos.cabecalho)}
    {carregando && <p role="status">Consultando financeiro…</p>}
    {erro && <p role="alert" className="financeiro-erro">{erro}</p>}
    {recuperacao.erro && <p role="alert">{recuperacao.erro}</p>}
    {aviso && <p role="status">{aviso}</p>}
    {resumo && !carregando && !pagamentoAberto && <>
      <dl className="financeiro-resumo">
        {comanda.descontos && <>
          <div><dt>Subtotal bruto</dt><dd>{moeda(comanda.descontos.total_bruto)}</dd></div>
          <div><dt>Descontos e cortesias dos itens</dt><dd>{moeda(comanda.descontos.desconto_itens)}</dd></div>
          <div><dt>Desconto geral</dt><dd>{moeda(comanda.descontos.desconto_geral)}</dd></div>
        </>}
        <div className="financeiro-total"><dt>Valor total</dt><dd>{moeda(resumo.total)}</dd></div>
        <div className="financeiro-recebido" data-recebido={Number(resumo.recebido_liquido) > 0 || undefined}><dt>Valor recebido</dt><dd>{resumo.recebido_liquido === null ? 'Não verificado' : moeda(resumo.recebido_liquido)}</dd></div>
        <div className="financeiro-saldo"><dt>Saldo a receber</dt><dd>{resumo.saldo === null ? 'Não verificado' : moeda(resumo.saldo)}</dd></div>
      </dl>
      {movimentavel && !quitada && !pendente && !recuperacao.erro && <button type="button" ref={iniciarPagamento}
        className="comandas-botao-dourado financeiro-acao-principal" disabled={bloqueado} onClick={() => {
          if (parcelas.length === 1 && !parcelas[0].valor) {
            setParcelas([novaParcela(saldoCentavos)]);
            setData(agoraLocal());
          }
          setErro(''); setPagamentoAberto(true);
        }}>Registrar pagamento</button>}
      {restricoes.length > 0 && <div className="financeiro-restricoes" role="status"><IconeComanda nome="info" />
        <div>{restricoes.map(texto => <p key={texto}>{texto}</p>)}</div>
      </div>}
      {resumo.habilitado_em && <p>Habilitação financeira registrada em {instanteRecife(resumo.habilitado_em)} · Responsável: {resumo.habilitado_por}.</p>}
    </>}
    {!pagamentoAberto && gestor && resumo?.habilitacao && resumo.situacao === 'nao_verificado' && !pendente && !recuperacao.erro && <form className="financeiro-form" onSubmit={event => {
      event.preventDefault();
      if (!conferido || !motivo.trim() || bloqueado) return;
      setConfirmacao({ operacao: 'habilitacao-financeira', payload: { conferencia: resumo.habilitacao!.conferencia, confirmado: true, motivo: motivo.trim() } });
    }}><fieldset disabled={bloqueado}><legend>Habilitar financeiro da reserva pública</legend>
      <p>Origem: portal público · Atendimento: {comanda.atendimento?.id} · Situação: {resumo.habilitacao.situacao}.</p>
      <ul>{resumo.habilitacao.itens.map(item => <li key={item.id}>{item.descricao} · {item.quantidade} × {moeda(item.preco)}</li>)}</ul>
      <p>Total conferido: <strong>{moeda(resumo.habilitacao.total)}</strong>. Nenhum pagamento será registrado. A comanda não será quitada nem fechada.</p>
      <label>Motivo da habilitação<textarea required maxLength={1000} value={motivo} onChange={event => { setMotivo(event.target.value); setConferido(false); }} /></label>
      <label className="financeiro-check"><input type="checkbox" required checked={conferido} onChange={event => setConferido(event.target.checked)} />Conferi a origem, os itens, os valores e a situação desta reserva.</label>
      <button type="submit" disabled={!conferido || !motivo.trim()}>Revisar habilitação financeira</button>
    </fieldset></form>}
    {pendente && <aside className="financeiro-pendente" role="status"><strong>Operação aguardando confirmação</strong><p>{titulos[pendente.operacao]}. Não inicie outra cobrança. Consulte o estado e recupere a operação com a chave e os dados originais. Mantenha esta aba aberta até resolver a confirmação.</p>
      {pendente.operacao === 'pagamentos' && <p>Registro antigo: a recuperação consulta o lançamento original. Se ele não existia, o backend rejeita a criação avulsa. Preserve a pendência para revisão com o administrador.</p>}
      <small>Chave: {pendente.chave}</small><button type="button" disabled={ocupado || carregando || !resumo} onClick={() => void enviar(pendente, true)}>Recuperar operação original</button></aside>}
    {movimentavel && !pendente && !recuperacao.erro && <>
      {pagamentoAberto && !quitada && !confirmacao && <form id={formularioPagamento} onSubmit={preparar} className="financeiro-form pdv-pagamento" data-operacao="recebimentos">
        <div className="pdv-pagamento-resumo">
          <div><span>Saldo a receber</span><strong>{moeda(resumo.saldo!)}</strong></div>
          <dl><div><dt>Total da comanda</dt><dd>{moeda(resumo.total)}</dd></div>
            <div><dt>Já recebido</dt><dd>{resumo.recebido_liquido === null ? 'Não verificado' : moeda(resumo.recebido_liquido)}</dd></div></dl>
        </div>
        <fieldset disabled={bloqueado}>
          {parcelas.map((p, indice) => {
            const distribuidos = somarParcelas(parcelas.filter(item => item.id !== p.id));
            const disponivel = distribuidos === null ? 0 : Math.max(0, saldoCentavos - distribuidos);
            return <div className="financeiro-parcela" key={p.id} role="group" aria-label={`Recebimento ${indice + 1}`}>
              <div className="pdv-pagamento-parcela-topo"><span>Forma de pagamento</span>
                {parcelas.length > 1 && <button type="button" onClick={() => setParcelas(atuais => atuais.filter(item => item.id !== p.id))}>Remover</button>}
              </div>
              <div className="pdv-pagamento-metodos">
                {(Object.keys(formasPagamento) as FormaPagamento[]).map(forma => <button key={forma} type="button" aria-pressed={p.forma === forma}
                  onClick={() => { if (p.forma !== forma) alterarParcela(p.id, { forma }); }}>
                  <IconeComanda nome={iconePagamento[forma]} />{formasPagamento[forma]}
                </button>)}
              </div>
              <div className="pdv-pagamento-valor">
                <label htmlFor={`${formularioPagamento}-valor-${p.id}`}>Valor recebido (R$)</label>
                <button type="button" disabled={disponivel <= 0} onClick={() => alterarParcela(p.id, { valor: decimal(disponivel).replace('.', ',') })}>Usar saldo disponível</button>
                <input id={`${formularioPagamento}-valor-${p.id}`} required inputMode="decimal" value={p.valor}
                  onChange={e => alterarParcela(p.id, { valor: e.target.value })} placeholder="0,00" />
              </div>
              <label className="financeiro-check"><input type="checkbox" checked={p.confirmado}
                onChange={e => alterarParcela(p.id, { confirmado: e.target.checked })} />Confirmo que recebi este valor por {formasPagamento[p.forma]}</label>
            </div>;
          })}
          <button type="button" className="pdv-pagamento-adicionar" disabled={parcelas.length >= 16} onClick={() => {
            setParcelas(atuais => {
              const informado = somarParcelas(atuais);
              return atuais.length < 16 ? [...atuais, novaParcela(informado === null ? 0 : Math.max(0, saldoCentavos - informado))] : atuais;
            });
          }}><IconeComanda nome="add" />Adicionar recebimento</button>
          <details className="pdv-pagamento-data"><summary><IconeComanda nome="schedule" /><span>Data e hora · {dataLocalFormatada}</span><strong>Editar</strong></summary>
            <label>Data e hora · fuso deste dispositivo<input required type="datetime-local" value={data}
              onChange={e => { setData(e.target.value); setParcelas(atuais => atuais.map(p => ({ ...p, confirmado: false }))); }} /></label>
          </details>
        </fieldset>
        {destinos.rodape ? createPortal(rodapeRevisar, destinos.rodape) : rodapeRevisar}
      </form>}
      {!pagamentoAberto && admin && (comanda.tipo === 'avulsa' || comanda.atendimento?.status === 'concluido') && pagamentosElegiveis.length > 0 && <details ref={formularioEstorno} className="financeiro-estorno"><summary>Estornar pagamento histórico</summary>
        <form onSubmit={prepararEstorno} className="financeiro-form" data-operacao="estornos"><fieldset disabled={bloqueado}><legend>Estorno administrativo</legend><p>Registre somente uma devolução confirmada. Este registro não realiza transferências Pix nem reembolsos no cartão.</p>
          <SeletorOpcoes rotulo="Pagamento elegível para estorno" selecionado={pagamentoId} alterar={setPagamentoId} painelFixo desabilitado={bloqueado}
            opcoes={[{ id: '', nome: 'Selecione um pagamento' }, ...pagamentosElegiveis.map(p => ({
              id: p.id, nome: `${formasPagamento[p.forma]} · ${instanteRecife(p.recebido_em)} · Disponível: ${moeda(p.liquido)} · ${p.id.slice(-8)}`,
            }))]} />
          <label>Valor do estorno (R$)<input required inputMode="decimal" value={valorEstorno} onChange={(e) => setValorEstorno(e.target.value)} /></label>
          <label>Data/hora do estorno · fuso deste dispositivo<input required type="datetime-local" value={dataEstorno} onChange={(e) => setDataEstorno(e.target.value)} /></label>
          <label>Motivo do estorno<textarea required value={motivoEstorno} onChange={(e) => setMotivoEstorno(e.target.value)} /></label>
          <button type="submit" disabled={!pagamentoId}>Revisar estorno</button>
        </fieldset></form>
      </details>}
    </>}
    {pagamentoAberto && resumo && !carregando && (quitada || !movimentavel) && !pendente &&
      <p role="status">A comanda não tem pagamentos disponíveis para registrar neste estado.</p>}
    {confirmacao && <div className="financeiro-confirmacao" role="group" aria-label="Confirmação financeira"><h4>{pagamentoAberto ? 'Revise os recebimentos' : `Confirmar: ${titulos[confirmacao.operacao]}`}</h4>
      {confirmacao.operacao === 'recebimentos' ? <>
        {resumo?.saldo != null && <p>Saldo antes deste pagamento: <strong>{moeda(resumo.saldo)}</strong></p>}
        <ul>{confirmacao.payload.pagamentos.map((p, i) => <li key={i}>{formasPagamento[p.forma]} · {moeda(p.valor)} · {instanteRecife(p.recebido_em)}</li>)}</ul>
        <p>{integral ? 'A confirmação quita e fecha a comanda.' : 'Após a confirmação, a comanda continua aberta com o saldo restante.'}</p>
      </> : confirmacao.operacao === 'fechamento-financeiro' ? <><p>Os recebimentos abaixo e o fechamento serão confirmados juntos.</p>
        {confirmacao.payload.pagamentos?.length ? <ul>{confirmacao.payload.pagamentos.map((p, i) => <li key={i}>{formasPagamento[p.forma]} · {moeda(p.valor)} · {instanteRecife(p.recebido_em)}</li>)}</ul> : <p>Sem nova cobrança: quitação já registrada.</p>}
        <p>Após fechar, novos pagamentos e estornos estarão bloqueados.</p>
      </> : confirmacao.operacao === 'habilitacao-financeira' ? <p>Confirmar a conferência desta reserva pública e liberar seu controle financeiro? Esta operação não recebe valores, não quita saldos e não fecha a comanda.</p> : <p>Estornar {moeda(confirmacao.payload.valor)} do pagamento {confirmacao.payload.pagamento_id} · {instanteRecife(confirmacao.payload.efetivado_em)}</p>}
      {'motivo' in confirmacao.payload && <p>Motivo: {confirmacao.payload.motivo || 'Sem motivo adicional'}</p>}
      {pagamentoAberto && destinos.rodape
        ? createPortal(<div className="pdv-pagamento-rodape" data-integral={integral || undefined}>{totaisRodape}
          <div className="pdv-pagamento-acoes">{acoesConfirmacao}</div></div>, destinos.rodape)
        : acoesConfirmacao}
    </div>}
    {resumo && !carregando && !pagamentoAberto && <RegistroHistorico><details className="financeiro-historico-area"><summary>Histórico financeiro e estornos</summary><HistoricoComanda resumo={resumo} aoEstornar={admin && movimentavel && (comanda.tipo === 'avulsa' || comanda.atendimento?.status === 'concluido') && !bloqueado ? selecionarEstorno : undefined} /><p>Valor Recebido considera pagamentos menos estornos.</p></details></RegistroHistorico>}
  </section>;
}
