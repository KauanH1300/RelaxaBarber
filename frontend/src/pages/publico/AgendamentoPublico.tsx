import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { guardarEscolhas, lerEscolhas, limparRascunhoConfirmado, hojeLocal, confirmarReserva, consultarReserva, filiaisPublicas, servicosDaFilial } from '../../services/agendamentoPublico';
import type { FilialPublica } from '../../services/agendamentoPublico';
import type { Servico } from '../../services/servico';
import type { EscolhasAgendamento, ReservaConfirmada } from '../../services/agendamentoPublico';
import { perfilCliente } from '../../services/portalCliente';
import type { PerfilCliente } from '../../services/portalCliente';
import { mensagemErro } from '../../services/erros';
import { useAgendaPublica } from './useAgendaPublica';
import { BarraAgendamento, EstruturaAgendamento, ResumoAgendamento } from './EstruturaAgendamento';
import { SelecaoServicosAgendamento, SeletorUnidade } from './SelecaoServicosAgendamento';
import { qualquerBarbeiro, SelecaoBarbeiroAgendamento } from './SelecaoBarbeiroAgendamento';
import { SelecaoHorarioAgendamento } from './SelecaoHorarioAgendamento';
import { dataSelecionavel, formatarDataAgendamento } from './datasAgendamento';
import { IdentificacaoAgendamento } from './IdentificacaoAgendamento';
import { RevisaoAgendamento } from './RevisaoAgendamento';
import { AgendamentoConfirmado } from './AgendamentoConfirmado';
import './publico.css';

const etapas = ['servico', 'barbeiro', 'horario', 'autenticacao', 'confirmacao'] as const;
const titulos = ['Escolha seus serviços', 'Escolha seu barbeiro', 'Escolha a data e o horário', 'Identificação do cliente', 'Revise seu agendamento'];

export function AgendamentoPublico() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const [escolhas, setEscolhas] = useState<EscolhasAgendamento>(() => lerEscolhas());
  const [filiais, setFiliais] = useState<FilialPublica[] | null>(null);
  const servicoInicial = useRef(params.get('servico'));
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [estado, setEstado] = useState<'carregando' | 'erro' | 'pronto'>('carregando');
  const [erro, setErro] = useState('');
  const [reserva, setReserva] = useState<ReservaConfirmada | null>(null);
  const [chaveRecibo] = useState(() => {
    const chave = (location.state as { chaveRecibo?: unknown } | null)?.chaveRecibo;
    return params.get('etapa') === 'confirmacao' && typeof chave === 'string' && /^[0-9a-f-]{36}$/i.test(chave)
      ? chave : undefined;
  });
  const [chaveRetomada, setChaveRetomada] = useState(chaveRecibo ?? escolhas.chave);
  const [erroRecibo, setErroRecibo] = useState(false);
  const rascunhoNaSaida = useRef<EscolhasAgendamento | null>(escolhas);
  const montado = useRef(false);
  const [revisao, setRevisao] = useState(0);
  const [ocupado, setOcupado] = useState(false); const [incerto, setIncerto] = useState(false); const trava = useRef(false);
  const [sessao, setSessao] = useState<'carregando' | 'autenticado' | 'anonimo' | 'erro'>('carregando');
  const [cliente, setCliente] = useState<PerfilCliente | null>(null);
  const [revisaoSessao, setRevisaoSessao] = useState(0);
  useEffect(() => { rascunhoNaSaida.current = reserva ? null : escolhas; }, [escolhas, reserva]);
  useEffect(() => {
    montado.current = true;
    function salvarAoSair() {
      const rascunho = rascunhoNaSaida.current;
      if (rascunho && (rascunho.servicos.length || rascunho.chave)) guardarEscolhas(rascunho);
    }
    function restaurar(evento: PageTransitionEvent) {
      if (evento.persisted && rascunhoNaSaida.current?.servicos.length && !lerEscolhas().servicos.length) {
        rascunhoNaSaida.current = null;
        window.location.reload();
      }
    }
    window.addEventListener('pagehide', salvarAoSair);
    window.addEventListener('pageshow', restaurar);
    return () => {
      montado.current = false;
      salvarAoSair();
      window.removeEventListener('pagehide', salvarAoSair);
      window.removeEventListener('pageshow', restaurar);
    };
  }, []);
  useEffect(() => { const c = new AbortController(); filiaisPublicas(c.signal).then(rows => {
    if (c.signal.aborted) return; setFiliais(rows);
    if (rows.length === 1) setEscolhas(old => old.filial === rows[0].id ? old : { ...old, filial: rows[0].id, servicos: [], barbeiro: '', hora: '', chave: undefined });
  }).catch(() => { if (!c.signal.aborted) setErro('Não foi possível carregar as filiais.'); }); return () => c.abort(); }, []);
  useEffect(() => { if (!escolhas.filial) return; const c = new AbortController();
    servicosDaFilial(escolhas.filial, c.signal).then(rows => { if (!c.signal.aborted) {
      setServicos(rows); setEstado('pronto');
      const inicial = servicoInicial.current; servicoInicial.current = null;
      if (inicial && rows.some(s => s.id === inicial)) setEscolhas(old => old.servicos.length ? old : { ...old, servicos: [inicial] });
    } })
      .catch(() => { if (!c.signal.aborted) setEstado('erro'); }); return () => c.abort(); }, [escolhas.filial]);
  const selecionados = servicos.filter(s => escolhas.servicos.includes(s.id));
  const duracaoTotal = selecionados.reduce((total, s) => total + s.tempo_estimado, 0);
  const servico = selecionados.length === escolhas.servicos.length && selecionados.length > 0 && duracaoTotal <= 480 && selecionados.length <= 20;
  const hoje = hojeLocal();
  const dataValida = dataSelecionavel(escolhas.data, hoje) ? escolhas.data : '';
  const solicitado = etapas.indexOf(params.get('etapa') as typeof etapas[number]);
  const dataConsultada = solicitado === 2 && !dataValida ? hoje : dataValida;
  const emIdentificacao = params.get('etapa') === 'autenticacao';
  const { equipe, agenda } = useAgendaPublica(escolhas.filial, servico ? escolhas.servicos.join(',') : '', escolhas.barbeiro, dataConsultada, `${revisao}:${emIdentificacao}`);
  const profissionalValido = escolhas.barbeiro === 'qualquer' ? !!equipe?.itens.length : !!equipe?.itens.some(p => p.id === escolhas.barbeiro);
  const retomando = solicitado === 4 && !!chaveRetomada && (chaveRetomada === escolhas.chave || chaveRetomada === chaveRecibo);
  const maximo = !servico ? 0 : !escolhas.barbeiro ? 1 : !dataValida || !escolhas.hora ? 2 : 4;
  const etapa = Math.min(solicitado < 0 ? 0 : solicitado, maximo);
  useEffect(() => {
    if (!retomando || !chaveRetomada) return;
    const controller = new AbortController();
    consultarReserva(chaveRetomada, controller.signal).then(resultado => {
      if (controller.signal.aborted) return;
      rascunhoNaSaida.current = null;
      limparRascunhoConfirmado(chaveRetomada);
      if (chaveRetomada !== chaveRecibo) {
        setParams({ etapa: 'confirmacao' }, { replace: true, state: { chaveRecibo: chaveRetomada } });
      }
      setReserva(resultado);
      setChaveRetomada(undefined);
    }).catch(falha => {
      if (controller.signal.aborted) return;
      if (chaveRetomada === chaveRecibo) {
        setErroRecibo(true);
        setChaveRetomada(undefined);
        return;
      }
      const status = axios.isAxiosError(falha) ? falha.response?.status : undefined;
      if (status === 401) setSessao('anonimo');
      if (status !== 404) {
        setIncerto(true);
        setErro('Não foi possível verificar o resultado do pedido. Use Verificar confirmação para consultar novamente.');
      }
      setChaveRetomada(undefined);
    });
    return () => controller.abort();
  }, [retomando, chaveRetomada, chaveRecibo, setParams]);
  useEffect(() => {
    if (etapa < 3) return;
    let consulta: AbortController | undefined;
    function consultarSessao() {
      consulta?.abort();
      const controller = new AbortController();
      consulta = controller;
      perfilCliente(controller.signal).then(dados => {
        if (controller.signal.aborted) return;
        setCliente(dados);
        setSessao('autenticado');
      }).catch(falha => {
        if (controller.signal.aborted) return;
        setCliente(null);
        setSessao(axios.isAxiosError(falha) && falha.response?.status === 401 ? 'anonimo' : 'erro');
      });
    }
    consultarSessao();
    if (etapa === 3) window.addEventListener('focus', consultarSessao);
    return () => { consulta?.abort(); window.removeEventListener('focus', consultarSessao); };
  }, [etapa, revisaoSessao]);
  function atualizarSessao() {
    setSessao('carregando');
    setRevisaoSessao(atual => atual + 1);
  }
  function alterar(campos: Partial<EscolhasAgendamento>) {
    if (campos.filial && campos.filial !== escolhas.filial) { setEstado('carregando'); setServicos([]); }
    const novas = { ...escolhas, ...campos, chave: undefined };
    rascunhoNaSaida.current = novas;
    setEscolhas(novas); guardarEscolhas(novas); setErro('');
  }
  function preservarEscolhas(rascunho: EscolhasAgendamento) {
    if (guardarEscolhas(rascunho)) {
      rascunhoNaSaida.current = rascunho;
      return true;
    }
    setErro('Não foi possível guardar suas escolhas neste navegador. Habilite o armazenamento da sessão antes de continuar.');
    return false;
  }
  function navegar(indice: number, rascunho = escolhas) {
    if (!preservarEscolhas(rascunho)) return;
    if (rascunho !== escolhas) setEscolhas(rascunho);
    setParams({ etapa: etapas[indice] }); setErro('');
  }
  async function reservar(verificar = false) {
    if (trava.current || reserva || (incerto && !verificar)) return;
    trava.current = true; setOcupado(true); setErro('');
    const pedido = { ...escolhas, chave: escolhas.chave || crypto.randomUUID() };
    try {
      if (!guardarEscolhas(pedido)) { setErro('Não foi possível guardar a identificação do pedido. Habilite o armazenamento antes de confirmar.'); return; }
      rascunhoNaSaida.current = pedido;
      setEscolhas(pedido);
      const resultado = verificar ? await consultarReserva(pedido.chave) : await confirmarReserva(pedido);
      rascunhoNaSaida.current = null;
      limparRascunhoConfirmado(pedido.chave);
      if (montado.current) setParams({ etapa: 'confirmacao' }, { replace: true, state: { chaveRecibo: pedido.chave } });
      setReserva(resultado); setIncerto(false);
    } catch (e) {
      const status = axios.isAxiosError(e) ? e.response?.status : undefined;
      if (status === 409 || status === 422) {
        alterar({ hora: '' }); setRevisao(n => n + 1); setParams({ etapa: 'horario' });
      }
      if (status === 401) setSessao('anonimo');
      const duvida = status === undefined || status === 408 || status >= 500;
      setIncerto(duvida || (incerto && !(verificar && status === 404)));
      setErro(verificar && status === 404 ? 'Nenhuma reserva confirmada para este pedido. Você pode tentar confirmar novamente com a mesma identificação.' : mensagemErro(e, 'Não foi possível confirmar a reserva.') + (duvida ? ' Não repita a confirmação. Use Verificar confirmação para consultar o resultado.' : ''));
    } finally { trava.current = false; setOcupado(false); }
  }
  if (reserva) return reserva.status.toLowerCase() === 'cancelado'
    ? <Navigate to="/cliente/agendamentos" replace />
    : <AgendamentoConfirmado reserva={reserva} />;
  if (erroRecibo && solicitado === 4) return <EstruturaAgendamento etapa={4} maximo={4} bloqueado navegar={() => {}}
    titulo="Não foi possível consultar a confirmação" descricao="Confira o resultado na sua área do cliente.">
    <Link className="publico-botao" to="/cliente/agendamentos">Meus agendamentos</Link>
  </EstruturaAgendamento>;
  if (retomando) return <EstruturaAgendamento etapa={4} maximo={4} bloqueado navegar={() => {}}
    titulo="Verificando seu agendamento" descricao="Estamos consultando o resultado do pedido anterior.">
    <p role="status">Consultando confirmação…</p>
  </EstruturaAgendamento>;
  if (etapa < 2) {
    const selecionandoBarbeiro = etapa === 1;
    const unidade = filiais?.find(f => f.id === escolhas.filial);
    const total = selecionados.reduce((soma, item) => soma + Number(item.preco), 0);
    const avancar = () => navegar(etapa + 1);
    const podeAvancar = selecionandoBarbeiro ? profissionalValido : servico;
    const rotuloAvanco = selecionandoBarbeiro ? 'Escolher data e horário' : undefined;
    const profissional = escolhas.barbeiro === 'qualquer'
      ? qualquerBarbeiro : equipe?.itens.find(p => p.id === escolhas.barbeiro)?.nome;
    const alternar = (id: string, ativo: boolean) => alterar({
      servicos: ativo ? [...escolhas.servicos, id] : escolhas.servicos.filter(item => item !== id),
      barbeiro: '',
      hora: '',
    });
    return <EstruturaAgendamento etapa={etapa} maximo={maximo} bloqueado={ocupado || incerto || !!reserva}
      navegar={navegar} titulo={titulos[etapa]} descricao={selecionandoBarbeiro
        ? 'Selecione um profissional ou escolha qualquer barbeiro.'
        : 'Selecione a unidade e os serviços para o seu atendimento.'}
      resumo={<ResumoAgendamento unidade={unidade} servicos={selecionados} duracao={duracaoTotal}
        total={total} avancar={avancar} podeAvancar={podeAvancar} rotuloAvanco={rotuloAvanco}
        remover={selecionandoBarbeiro ? undefined : id => alternar(id, false)}
        profissional={selecionandoBarbeiro ? profissional ?? '' : undefined}
        voltar={selecionandoBarbeiro ? () => navegar(0) : undefined} voltarBloqueado={ocupado || incerto} />}
      barra={<BarraAgendamento total={total} avancar={avancar} podeAvancar={podeAvancar} rotuloAvanco={rotuloAvanco} />}>
      {erro && <p role="alert">{erro}</p>}
      {selecionandoBarbeiro ? <SelecaoBarbeiroAgendamento equipe={equipe} escolhido={escolhas.barbeiro}
        selecionar={id => alterar({ barbeiro: id, hora: '' })} /> : <>
        {!filiais && !erro && <p role="status">Carregando unidades…</p>}
        {filiais?.length === 0 && <p>Nenhuma unidade está disponível para agendamento online.</p>}
        {!!filiais?.length && <SeletorUnidade unidades={filiais} selecionada={unidade}
          alterar={id => alterar({ filial: id, servicos: [], barbeiro: '', hora: '' })} />}
        {escolhas.filial && <>
          {estado === 'carregando' && <p role="status">Carregando catálogo…</p>}
          {estado === 'erro' && <p role="alert">Não foi possível carregar os serviços.</p>}
          {estado === 'pronto' && !servicos.length && <p>Nenhum serviço disponível nesta unidade.</p>}
          {estado === 'pronto' && !!servicos.length && <SelecaoServicosAgendamento key={escolhas.filial}
            servicos={servicos} selecionados={escolhas.servicos} alternar={alternar} />}
          {(duracaoTotal > 480 || selecionados.length > 20) && <p role="alert">Escolha até 20 serviços com duração total de até 8 horas.</p>}
        </>}
      </>}
    </EstruturaAgendamento>;
  }
  if (etapa === 2) {
    const bloqueado = ocupado || incerto || !!reserva;
    const hora = dataValida && agenda?.horarios.includes(escolhas.hora) ? escolhas.hora : '';
    const podeAvancar = !!hora && !bloqueado;
    const avancar = () => navegar(3);
    const total = selecionados.reduce((soma, item) => soma + Number(item.preco), 0);
    const profissional = escolhas.barbeiro === 'qualquer'
      ? qualquerBarbeiro : equipe?.itens.find(p => p.id === escolhas.barbeiro)?.nome;
    return <EstruturaAgendamento etapa={etapa} maximo={podeAvancar ? maximo : 2} bloqueado={bloqueado}
      navegar={navegar} titulo={titulos[etapa]}
      descricao="Consulte os horários disponíveis para os serviços e o profissional escolhidos."
      resumo={<ResumoAgendamento unidade={filiais?.find(f => f.id === escolhas.filial)} servicos={selecionados}
        duracao={duracaoTotal} total={total} profissional={profissional ?? ''}
        horario={hora ? `${formatarDataAgendamento(dataValida)} às ${hora}` : ''}
        avancar={avancar} podeAvancar={podeAvancar} rotuloAvanco="Continuar"
        voltar={() => navegar(1)} rotuloVoltar="Voltar aos barbeiros" voltarBloqueado={bloqueado} />}
      barra={<BarraAgendamento total={total} avancar={avancar} podeAvancar={podeAvancar} rotuloAvanco="Continuar" />}>
      {erro && <p role="alert">{erro}</p>}
      <SelecaoHorarioAgendamento hoje={hoje} data={dataConsultada} hora={hora} agenda={agenda}
        selecionarData={data => { if (data !== dataValida) alterar({ data, hora: '' }); }}
        selecionarHora={hora => alterar({ data: dataConsultada, hora })} />
    </EstruturaAgendamento>;
  }
  if (etapa === 3) {
    const bloqueado = ocupado || incerto || !!reserva;
    const horarioDisponivel = !!agenda?.horarios.includes(escolhas.hora);
    const podeAvancar = sessao === 'autenticado' && horarioDisponivel && !bloqueado;
    const avancar = () => navegar(4);
    const voltarAoHorario = () => navegar(2, agenda && !agenda.erro && !horarioDisponivel
      ? { ...escolhas, hora: '', chave: undefined } : escolhas);
    const total = selecionados.reduce((soma, item) => soma + Number(item.preco), 0);
    const profissional = escolhas.barbeiro === 'qualquer'
      ? qualquerBarbeiro : equipe?.itens.find(p => p.id === escolhas.barbeiro)?.nome;
    return <EstruturaAgendamento etapa={etapa} maximo={podeAvancar ? maximo : 3} bloqueado={bloqueado}
      navegar={indice => { if (indice === 2) voltarAoHorario(); else navegar(indice); }}
      titulo={titulos[etapa]} descricao="Acesse sua conta e confira seus dados antes de revisar o agendamento."
      resumo={<ResumoAgendamento unidade={filiais?.find(f => f.id === escolhas.filial)} servicos={selecionados}
        duracao={duracaoTotal} total={total} profissional={profissional ?? ''}
        horario={`${formatarDataAgendamento(dataValida)} às ${escolhas.hora}`}
        avancar={avancar} podeAvancar={podeAvancar} rotuloAvanco="Revisar agendamento"
        voltar={voltarAoHorario} rotuloVoltar="Alterar data e horário" voltarBloqueado={bloqueado} />}
      barra={<BarraAgendamento total={total} avancar={avancar} podeAvancar={podeAvancar} rotuloAvanco="Revisar agendamento" />}>
      {erro && <p role="alert">{erro}</p>}
      {!agenda && <p role="status">Verificando a disponibilidade do horário…</p>}
      {agenda && !horarioDisponivel && <div className="agendar-identificacao-aviso" role="alert">
        <p>{agenda.erro ?? 'Este horário não está mais disponível. Escolha outro horário para continuar.'}</p>
        <button type="button" onClick={voltarAoHorario} disabled={bloqueado}>Voltar à seleção de horário</button>
      </div>}
      {sessao === 'carregando' && <p role="status">Verificando seu acesso de cliente…</p>}
      {sessao === 'erro' && <div className="agendar-identificacao-aviso" role="alert">
        <p>Não foi possível verificar sua sessão.</p>
        <button type="button" onClick={atualizarSessao}>Tentar novamente</button>
      </div>}
      {(sessao === 'anonimo' || sessao === 'autenticado') && <IdentificacaoAgendamento
        cliente={sessao === 'autenticado' ? cliente : null}
        preservarEscolhas={() => preservarEscolhas(escolhas)}
        aoEntrar={() => { atualizarSessao(); setRevisao(atual => atual + 1); }} />}
    </EstruturaAgendamento>;
  }
  const unidade = filiais?.find(f => f.id === escolhas.filial);
  const profissional = escolhas.barbeiro === 'qualquer'
    ? qualquerBarbeiro : equipe?.itens.find(p => p.id === escolhas.barbeiro)?.nome;
  const total = selecionados.reduce((soma, item) => soma + Number(item.preco), 0);
  const horarioDisponivel = !!agenda?.horarios.includes(escolhas.hora);
  const horarioIndisponivel = agenda && !agenda.erro && !horarioDisponivel;
  const bloqueado = ocupado || incerto;
  const autenticado = sessao === 'autenticado' && !!cliente;
  const podeConfirmar = autenticado && !!unidade && profissionalValido && horarioDisponivel && !bloqueado;
  const confirmar = () => { if (podeConfirmar) void reservar(); };
  const rotuloAvanco = ocupado ? 'Aguarde…' : 'Confirmar agendamento';
  const data = formatarDataAgendamento(dataValida);
  function editar(indice: number) {
    if (bloqueado) return;
    navegar(indice, indice === 2 && horarioIndisponivel ? { ...escolhas, hora: '', chave: undefined } : escolhas);
  }
  return <EstruturaAgendamento etapa={etapa} maximo={maximo} bloqueado={bloqueado} navegar={editar}
    titulo={titulos[etapa]} descricao="Confira seus dados e os detalhes do atendimento antes de confirmar."
    resumo={<ResumoAgendamento unidade={unidade} servicos={selecionados} duracao={duracaoTotal} total={total}
      profissional={profissional ?? ''} horario={horarioIndisponivel ? '' : `${data} às ${escolhas.hora}`}
      avancar={confirmar} podeAvancar={podeConfirmar} rotuloAvanco={rotuloAvanco}
      voltar={() => editar(3)} rotuloVoltar="Voltar à identificação" voltarBloqueado={bloqueado} />}
    barra={<BarraAgendamento total={total} avancar={confirmar} podeAvancar={podeConfirmar} rotuloAvanco={rotuloAvanco} />}>
    {erro && <p role="alert">{erro}</p>}
    {ocupado && <p role="status">{incerto ? 'Consultando o resultado…' : 'Enviando a confirmação…'}</p>}
    {sessao === 'carregando' && <p role="status">Verificando seu acesso de cliente…</p>}
    {sessao === 'erro' && <div className="agendar-revisao-acoes">
      <p role="alert">Não foi possível verificar sua sessão.</p>
      <button type="button" onClick={atualizarSessao}>Tentar verificar a sessão novamente</button>
    </div>}
    {sessao === 'anonimo' && (incerto
      ? <IdentificacaoAgendamento cliente={null} preservarEscolhas={() => preservarEscolhas(escolhas)} aoEntrar={atualizarSessao} />
      : <div className="agendar-revisao-acoes">
        <p>Suas escolhas estão guardadas nesta aba. Identifique-se para confirmar o agendamento.</p>
        <button type="button" onClick={() => editar(3)}>Ir para identificação</button>
      </div>)}
    {incerto && autenticado && <div className="agendar-revisao-acoes">
      <button type="button" disabled={ocupado} onClick={() => void reservar(true)}>Verificar confirmação</button>
    </div>}
    {!incerto && !ocupado && !agenda && <p role="status">Verificando a disponibilidade do horário…</p>}
    {!bloqueado && (agenda?.erro || horarioIndisponivel) && <div className="agendar-revisao-acoes">
      <p role="alert">{agenda?.erro ?? 'Este horário não está mais disponível. Escolha outro horário para continuar.'}</p>
      <button type="button" onClick={() => editar(2)}>Voltar à seleção de horário</button>
    </div>}
    <RevisaoAgendamento cliente={autenticado ? cliente : null} unidade={unidade} servicos={selecionados}
      profissional={profissional} data={data} hora={escolhas.hora} navegar={editar} bloqueado={bloqueado} />
  </EstruturaAgendamento>;
}
