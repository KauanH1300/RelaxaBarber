import { NovaSenha } from '../../components/NovaSenha';
import { RecuperacaoSenha } from '../../components/RecuperacaoSenha';
import { estabelecimento } from '../../config/identidade';
import { MarcaEstabelecimento } from '../../components/MarcaEstabelecimento';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import * as portal from '../../services/portalCliente';
import type { PerfilCliente } from '../../services/portalCliente';
import { avisoPedidoCodigoIncerto, mensagemErro, pedidoCodigoIncerto } from '../../services/erros';
import { destinoAposLogin, sufixoRetorno } from '../../services/agendamentoPublico';
import { AcessoLayout, CamposLogin } from '../auth/AcessoLayout';
import { Icone } from '../../components/Icone';
import './portal.css';

type ModoAcesso = 'entrar' | 'cadastro' | 'ativar';

export function AcessoCliente({ modo }: { modo: ModoAcesso | 'recuperar' | 'redefinir' }) {
  return modo === 'recuperar' || modo === 'redefinir'
    ? <RecuperarCliente direto={modo === 'redefinir'} />
    : <EntrarOuAtivarCliente modo={modo} />;
}

function RecuperarCliente({ direto }: { direto: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const retorno = sufixoRetorno(location.search);
  const login = '/cliente/entrar' + retorno;
  return <RecuperacaoSenha publico="cliente" login={login} retornoAgendamento={Boolean(retorno)}
    entrada={{ direto, pedido: direto ? location.state as portal.PedidoCodigo | undefined : undefined }}
    solicitar={portal.recuperarConta} verificar={portal.verificarCodigoRecuperacao} redefinir={portal.redefinirSenhaCliente}
    aoConcluir={resposta => navigate(login, { state: resposta, replace: true })} />;
}

function EntrarOuAtivarCliente({ modo }: { modo: ModoAcesso }) {
  const navigate = useNavigate(); const location = useLocation();
  const retorno = sufixoRetorno(location.search);
  const [nome, setNome] = useState(''); const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState(''); const [senha, setSenha] = useState(''); const [codigo, setCodigo] = useState('');
  const [id, setId] = useState((location.state as { solicitacao_id?: string } | null)?.solicitacao_id ?? '');
  const [erro, setErro] = useState(''); const [mensagem, setMensagem] = useState((location.state as { mensagem?: string } | null)?.mensagem ?? '');
  const [ocupado, setOcupado] = useState(false); const [incerto, setIncerto] = useState(false); const trava = useRef(false);
  const confirma = modo === 'ativar';
  const titulos = { entrar: 'Entre na sua conta', cadastro: 'Crie sua conta', ativar: 'Confirme seu e-mail' };
  async function enviar(e: React.FormEvent) {
    e.preventDefault(); if (trava.current || incerto) return;
    trava.current = true; setOcupado(true); setErro(''); setMensagem('');
    try {
      if (modo === 'entrar') { await portal.entrarCliente(email, senha); navigate(destinoAposLogin(location.search), { replace: true }); }
      else if (modo === 'cadastro') {
        const resposta = await portal.cadastrarConta({ nome, telefone, email, senha });
        setSenha('');
        navigate('/cliente/ativar' + retorno, { state: resposta });
      } else {
        const resposta = await portal.confirmarConta(id, codigo);
        setSenha(''); setCodigo(''); navigate('/cliente/entrar' + retorno, { state: resposta, replace: true });
      }
    } catch (falha) {
      const desconhecido = pedidoCodigoIncerto(falha);
      // Não repetir automaticamente pedidos de código, confirmação ou redefinição.
      setIncerto(desconhecido);
      setErro(mensagemErro(falha, 'Não foi possível concluir. Tente novamente mais tarde.') + (desconhecido ? ' ' + avisoPedidoCodigoIncerto : ''));
    } finally { trava.current = false; setOcupado(false); }
  }
  if (modo === 'entrar') return <AcessoLayout publico="cliente">
    {mensagem && <p role="status">{mensagem}</p>}{erro && <p role="alert">{erro}</p>}
    <form className="acesso-form" onSubmit={e => void enviar(e)}><fieldset disabled={ocupado || incerto}><legend className="acesso-sr">Entre na sua conta · {estabelecimento.nome}</legend>
      <CamposLogin email={email} senha={senha} onEmail={setEmail} onSenha={setSenha} recuperacao={'/cliente/recuperar' + retorno} />
      <button className="acesso-submit" type="submit" disabled={ocupado || incerto}>{ocupado ? 'Aguarde…' : 'Entrar'}<Icone nome="arrow_forward" /></button>
    </fieldset></form>
    <div className="acesso-footer"><span><Icone nome="person" />Ainda não possui conta?</span><Link to={'/cliente/cadastro' + retorno}>Criar Nova Conta<Icone nome="chevron_right" /></Link></div>
    {retorno === '?retorno=agendamento' && <p className="acesso-nota"><Link to="/agendar?etapa=horario">Voltar às minhas escolhas</Link></p>}
  </AcessoLayout>;
  return <main className="portal-cliente"><header><Link to="/cliente/entrar"><MarcaEstabelecimento /></Link><Link to="/login">Acesso da equipe</Link></header>
    <section className="portal-cartao"><p className="portal-sobrancelha">Seu espaço na {estabelecimento.nome}</p><h1>{titulos[modo]}</h1>
      {mensagem && <p role="status">{mensagem}</p>}{erro && <p role="alert">{erro}</p>}
      {modo === 'cadastro' && <p>Confirme seu e-mail para ativar sua conta online. Você pode usar um telefone já cadastrado na recepção.</p>}
      {confirma && <p>O código tem seis dígitos, expira em dez minutos e só pode ser usado uma vez. Não compartilhe com ninguém.</p>}
      <form onSubmit={e => void enviar(e)}><fieldset disabled={ocupado || incerto}>
        <legend className="portal-sr">Dados de acesso</legend>
        {modo === 'cadastro' && <><label>Nome<input required maxLength={150} autoComplete="name" value={nome} onChange={e => setNome(e.target.value)} /></label><label>Telefone com DDD<input required type="tel" maxLength={25} autoComplete="tel" value={telefone} onChange={e => setTelefone(e.target.value)} /></label></>}
        {!confirma && <label>E-mail<input required type="email" maxLength={255} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>}
        {confirma && <><label>Identificador do pedido<input required value={id} onChange={e => setId(e.target.value)} autoComplete="off" /></label><label>Código recebido<input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={codigo} onChange={e => setCodigo(e.target.value)} /></label></>}
        {modo === 'cadastro' && <NovaSenha rotulo="Senha" minimo={8} valor={senha} alterar={setSenha} />}
        <button type="submit">{ocupado ? 'Aguarde…' : confirma ? 'Confirmar' : 'Enviar código'}</button>
      </fieldset></form>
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
