import { RecuperacaoSenha } from '../../components/RecuperacaoSenha';
import { estabelecimento } from '../../config/identidade';
import { MarcaEstabelecimento } from '../../components/MarcaEstabelecimento';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import * as portal from '../../services/portalCliente';
import type { PerfilCliente } from '../../services/portalCliente';
import { avisoPedidoCodigoIncerto, mensagemErro, pedidoCodigoIncerto } from '../../services/erros';
import { destinoAposLogin, sufixoRetorno } from '../../services/agendamentoPublico';
import { AcessoLayout, CamposLogin } from '../auth/AcessoLayout';
import { Icone } from '../../components/Icone';
import './portal.css';
import './CadastroCliente.css';

const ForcaSenha = lazy(() => import('../../components/ForcaSenha'));

function SenhaCadastro({ id, rotulo, placeholder, valor, alterar, orientacao }: {
  id: string;
  rotulo: string;
  placeholder: string;
  valor: string;
  alterar: (valor: string) => void;
  orientacao?: string;
}) {
  const [visivel, setVisivel] = useState(false);
  return <div className="acesso-campo">
    <label className="acesso-rotulo" htmlFor={id}>{rotulo}</label>
    <div className="acesso-input">
      <input id={id} type={visivel ? 'text' : 'password'} autoComplete="new-password" required
        placeholder={placeholder} value={valor} onChange={e => alterar(e.target.value)}
        aria-describedby={orientacao} />
      <button className="acesso-visibilidade" type="button" aria-controls={id}
        aria-label={visivel ? `Ocultar: ${rotulo}` : `Mostrar: ${rotulo}`}
        aria-pressed={visivel} onClick={() => setVisivel(!visivel)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {visivel && <path d="m3 3 18 18" />}
        </svg>
      </button>
    </div>
  </div>;
}

type ModoAcesso = 'entrar' | 'cadastro' | 'ativar';

type AcessoEmAgendamento = {
  pedido?: portal.PedidoCodigo;
  mensagem?: string;
  aoOcupar: (ocupado: boolean) => void;
  preservarEscolhas: () => boolean;
  aoEntrar: () => void;
  aoCadastrar: (pedido: portal.PedidoCodigo) => void;
  aoAtivar: (mensagem: string) => void;
  reiniciarCadastro: () => void;
};

export function AcessoCliente({ modo }: { modo: ModoAcesso | 'recuperar' | 'redefinir' }) {
  return modo === 'recuperar' || modo === 'redefinir'
    ? <RecuperarCliente direto={modo === 'redefinir'} />
    : <EntrarOuAtivarCliente modo={modo} />;
}

function RecuperarCliente({ direto }: { direto: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const retorno = sufixoRetorno(location.search);
  const identificacao = new URLSearchParams(location.search).get('retorno') === 'identificacao';
  const login = identificacao ? '/agendar?etapa=autenticacao' : '/cliente/entrar' + retorno;
  return <RecuperacaoSenha publico="cliente" login={login} retornoAgendamento={Boolean(retorno)}
    voltarAgendamento={identificacao ? login : undefined}
    cadastroCliente={identificacao ? login + '&modo=cadastro' : undefined}
    entrada={{ direto, pedido: direto ? location.state as portal.PedidoCodigo | undefined : undefined }}
    solicitar={portal.recuperarConta} verificar={portal.verificarCodigoRecuperacao} redefinir={portal.redefinirSenhaCliente}
    aoConcluir={resposta => navigate(login, { state: resposta, replace: true })} />;
}

export function EntrarOuAtivarCliente({ modo, agendamento }: { modo: ModoAcesso; agendamento?: AcessoEmAgendamento }) {
  const navigate = useNavigate(); const location = useLocation();
  const retorno = sufixoRetorno(location.search);
  const [nome, setNome] = useState(''); const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState(''); const [senha, setSenha] = useState(''); const [codigo, setCodigo] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [id, setId] = useState((location.state as { solicitacao_id?: string } | null)?.solicitacao_id ?? '');
  const [erro, setErro] = useState(''); const [mensagem, setMensagem] = useState(agendamento ? agendamento.pedido?.mensagem ?? agendamento.mensagem ?? '' : (location.state as { mensagem?: string } | null)?.mensagem ?? '');
  const [ocupado, setOcupado] = useState(false); const [incerto, setIncerto] = useState(false); const trava = useRef(false);
  async function enviar(e: React.FormEvent) {
    e.preventDefault(); if (trava.current || incerto) return;
    if (modo === 'cadastro') {
      const tamanho = Array.from(senha).length;
      if (tamanho < 8 || tamanho > 128) {
        setErro('Use uma senha de 8 a 128 caracteres.');
        return;
      }
      if (senha !== confirmacao) {
        setErro('As senhas não coincidem.');
        return;
      }
    }
    trava.current = true; setOcupado(true); agendamento?.aoOcupar(true); setErro(''); setMensagem('');
    try {
      if (modo === 'entrar') {
        await portal.entrarCliente(email, senha);
        if (agendamento) agendamento.aoEntrar();
        else navigate(destinoAposLogin(location.search), { replace: true });
      }
      else if (modo === 'cadastro') {
        const resposta = await portal.cadastrarConta({ nome, telefone, email, senha });
        setSenha('');
        if (agendamento) agendamento.aoCadastrar(resposta);
        else navigate('/cliente/ativar' + retorno, { state: resposta });
      } else {
        const resposta = await portal.confirmarConta(agendamento?.pedido?.solicitacao_id ?? id, codigo);
        setSenha(''); setCodigo('');
        if (agendamento) agendamento.aoAtivar(resposta.mensagem);
        else navigate('/cliente/entrar' + retorno, { state: resposta, replace: true });
      }
    } catch (falha) {
      const desconhecido = pedidoCodigoIncerto(falha);
      // Não repetir automaticamente pedidos de código, confirmação ou redefinição.
      setIncerto(desconhecido);
      setErro(mensagemErro(falha, 'Não foi possível concluir. Tente novamente mais tarde.') + (desconhecido ? ' ' + avisoPedidoCodigoIncerto : ''));
    } finally { trava.current = false; setOcupado(false); agendamento?.aoOcupar(false); }
  }
  if (modo === 'entrar') {
    const formulario = <>
    {mensagem && <p role="status">{mensagem}</p>}{erro && <p role="alert">{erro}</p>}
    <form className="acesso-form" onSubmit={e => void enviar(e)}><fieldset disabled={ocupado || incerto}><legend className="acesso-sr">Entre na sua conta · {estabelecimento.nome}</legend>
      <CamposLogin email={email} senha={senha} onEmail={setEmail} onSenha={setSenha}
        recuperacao={agendamento ? '/cliente/recuperar?retorno=identificacao' : '/cliente/recuperar' + retorno}
        aoRecuperar={agendamento && (evento => { if (!agendamento.preservarEscolhas()) evento.preventDefault(); })} />
      <button className="acesso-submit" type="submit" disabled={ocupado || incerto}>{ocupado ? 'Aguarde…' : 'Entrar na minha conta'}<Icone nome="arrow_forward" /></button>
    </fieldset></form></>;
    if (agendamento) return formulario;
    return <AcessoLayout publico="cliente" formularioLogin>
    {formulario}
    <div className="acesso-footer"><span><Icone nome="person" />Ainda não possui conta?</span><Link to={'/cliente/cadastro' + retorno}>Criar Nova Conta<Icone nome="chevron_right" /></Link></div>
    {retorno === '?retorno=agendamento' && <p className="acesso-nota"><Link to="/agendar?etapa=horario">Voltar às minhas escolhas</Link></p>}
  </AcessoLayout>;
  }
  if (modo === 'cadastro') {
    const formulario = <>
    {erro && <p role="alert">{erro}</p>}
    <form className="acesso-form cadastro-cliente" onSubmit={e => void enviar(e)}>
      <fieldset disabled={ocupado || incerto}>
        <legend>Todos os campos são obrigatórios.</legend>
        <div className="cadastro-cliente-campos">
          <div className="acesso-campo cadastro-cliente-nome">
            <label className="acesso-rotulo" htmlFor="cadastro-nome">Nome completo</label>
            <div className="acesso-input"><input id="cadastro-nome" required maxLength={150}
              autoComplete="name" placeholder="Ex.: Alexandre de Montes Claros"
              value={nome} onChange={e => setNome(e.target.value)} /></div>
          </div>
          <div className="acesso-campo">
            <label className="acesso-rotulo" htmlFor="cadastro-email">E-mail</label>
            <div className="acesso-input"><input id="cadastro-email" required type="email" maxLength={255}
              autoComplete="email" placeholder="seuemail@exemplo.com"
              value={email} onChange={e => setEmail(e.target.value)} /></div>
          </div>
          <div className="acesso-campo">
            <label className="acesso-rotulo" htmlFor="cadastro-telefone">Telefone / WhatsApp</label>
            <div className="acesso-input"><input id="cadastro-telefone" required type="tel" maxLength={25}
              autoComplete="tel" placeholder="(11) 99999-9999"
              value={telefone} onChange={e => setTelefone(e.target.value)} /></div>
          </div>
          <SenhaCadastro id="cadastro-senha" rotulo="Senha de acesso" placeholder="Mínimo de 8 caracteres"
            valor={senha} alterar={setSenha} orientacao="cadastro-orientacao-senha" />
          <SenhaCadastro id="cadastro-confirmacao" rotulo="Confirmar senha" placeholder="Repita a senha"
            valor={confirmacao} alterar={setConfirmacao} />
        </div>
        <div className="cadastro-cliente-seguranca">
          <small id="cadastro-orientacao-senha">Use de 8 a 128 caracteres.</small>
          {senha
            ? <Suspense fallback={<small>Calculando força…</small>}><ForcaSenha senha={senha} mostrarOrientacao={false} /></Suspense>
            : <small>Força da senha · Aguardando dados</small>}
        </div>
        <button className="acesso-submit" type="submit">
          {ocupado ? 'Aguarde…' : 'Concluir cadastro'}<Icone nome="arrow_forward" />
        </button>
      </fieldset>
    </form></>;
    if (agendamento) return formulario;
    return <AcessoLayout publico="cliente" titulo="Cadastro de cliente" mostrarAlternancia={false}
      descricao="Confirme seu e-mail. Você pode usar o telefone cadastrado na recepção.">
    {formulario}
    <div className="acesso-footer"><span><Icone nome="person" />Já tem uma conta?</span>
      <Link to={'/cliente/entrar' + retorno}>Fazer login<Icone nome="chevron_right" /></Link>
      {retorno && <Link to="/agendar?etapa=horario">Voltar às minhas escolhas</Link>}
    </div>
  </AcessoLayout>;
  }
  const formulario = <>
      {mensagem && <p role="status">{mensagem}</p>}{erro && <p role="alert">{erro}</p>}
      <p>O código tem seis dígitos, expira em dez minutos e só pode ser usado uma vez. Não compartilhe com ninguém.</p>
      <form className={agendamento ? 'acesso-form agendar-ativacao' : undefined} onSubmit={e => void enviar(e)}><fieldset disabled={ocupado || incerto}>
        <legend className="portal-sr">Dados de acesso</legend>
        {!agendamento && <label>Identificador do pedido<input required value={id} onChange={e => setId(e.target.value)} autoComplete="off" /></label>}
        <label>Código recebido<input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={codigo} onChange={e => setCodigo(e.target.value)} /></label>
        <button className={agendamento ? 'acesso-submit' : undefined} type="submit">{ocupado ? 'Aguarde…' : 'Confirmar'}</button>
      </fieldset></form></>;
  if (agendamento) return <>
    <h2>Confirme seu e-mail</h2>
    {formulario}
    {erro && <p>Se já tem uma conta, entre com seu e-mail ou{' '}
      <Link className="agendar-identificacao-reiniciar" to="/cliente/recuperar?retorno=identificacao"
        onClick={evento => { if (!agendamento.preservarEscolhas()) evento.preventDefault(); }}>
        recupere sua senha
      </Link>.
    </p>}
    <button className="agendar-identificacao-reiniciar" type="button" onClick={agendamento.reiniciarCadastro} disabled={ocupado}>
      Solicitar outro código
    </button>
  </>;
  return <main className="portal-cliente"><header><Link to="/cliente/entrar"><MarcaEstabelecimento /></Link><Link to="/login">Acesso da equipe</Link></header>
    <section className="portal-cartao"><p className="portal-sobrancelha">Seu espaço na {estabelecimento.nome}</p><h1>Confirme seu e-mail</h1>
      {formulario}
      <nav aria-label="Acesso do cliente"><Link to={'/cliente/entrar' + retorno}>Entrar</Link><Link to={'/cliente/cadastro' + retorno}>Criar conta</Link><Link to={'/cliente/recuperar' + retorno}>Esqueci minha senha</Link>{retorno && <Link to="/agendar?etapa=horario">Voltar às minhas escolhas</Link>}</nav>
      <p className="portal-ajuda">Se o e-mail não chegar ou seus dados estiverem diferentes, procure a recepção. O acesso só é ativado após a confirmação.</p>
    </section></main>;
}

export function InicioCliente() {
  const location = useLocation(); const navigate = useNavigate();
  const [cliente, setCliente] = useState<PerfilCliente | null>(null); const [semSessao, setSemSessao] = useState(false);
  const [erro, setErro] = useState(''); const [saindo, setSaindo] = useState(false); const trava = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    portal.perfilCliente(controller.signal).then(dados => { if (!controller.signal.aborted) setCliente(dados); })
      .catch(falha => { if (!controller.signal.aborted) { if (axios.isAxiosError(falha) && falha.response?.status === 401) setSemSessao(true); else setErro(mensagemErro(falha, 'Não foi possível consultar sua conta.')); } });
    return () => controller.abort();
  }, []);
  async function sair() {
    if (trava.current) return;
    trava.current = true; setSaindo(true); setErro('');
    try { await portal.sairCliente(); navigate('/cliente/entrar', { replace: true }); }
    catch (falha) { setErro(mensagemErro(falha, 'Não foi possível encerrar a sessão. Tente novamente.')); }
    finally { trava.current = false; setSaindo(false); }
  }
  if (semSessao) return <Navigate to="/cliente/entrar" replace />;
  return <main className="portal-cliente"><header><Link to="/cliente"><MarcaEstabelecimento /></Link><button disabled={saindo} onClick={() => void sair()}>{saindo ? 'Saindo…' : 'Sair'}</button></header>
    <section className="portal-cartao">{erro && <p role="alert">{erro}</p>}{!cliente && !erro && <p role="status">Validando seu acesso…</p>}
      {cliente && <><nav aria-label="Área do cliente"><Link to="/cliente">Início</Link><Link to="/cliente/agendamentos">Meus Agendamentos</Link><Link to="/cliente/conta">Minha conta</Link><Link to="/agendar">Agendar horário</Link></nav>
        <p className="portal-sobrancelha">Bem-vindo à {estabelecimento.nome}</p><h1>{location.pathname.endsWith('/conta') ? 'Minha conta' : `Olá, ${cliente.nome}`}</h1>
        <p>Seu acesso está ativo. Confira os dados do seu cadastro.</p><dl><dt>Nome</dt><dd>{cliente.nome}</dd><dt>E-mail confirmado</dt><dd>{cliente.email}</dd><dt>Telefone</dt><dd>{cliente.telefone}</dd></dl>
        <p>Para corrigir seus demais dados, procure a recepção.</p>{location.pathname.endsWith('/conta') && <Link to="/cliente/trocar-email">Alterar e-mail</Link>}<Link to="/cliente/recuperar">Redefinir minha senha</Link></>}
    </section></main>;
}
