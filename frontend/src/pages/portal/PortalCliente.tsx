import { NovaSenha } from '../../components/NovaSenha';
import { estabelecimento } from '../../config/identidade';
import { MarcaEstabelecimento } from '../../components/MarcaEstabelecimento';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import * as portal from '../../services/portalCliente';
import type { PerfilCliente } from '../../services/portalCliente';
import { mensagemErro } from '../../services/erros';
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

export function AcessoCliente({ modo }: { modo: 'entrar' | 'cadastro' | 'recuperar' | 'ativar' | 'redefinir' }) {
  const navigate = useNavigate(); const location = useLocation();
  const retorno = sufixoRetorno(location.search);
  const [nome, setNome] = useState(''); const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState(''); const [senha, setSenha] = useState(''); const [codigo, setCodigo] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [id, setId] = useState((location.state as { solicitacao_id?: string } | null)?.solicitacao_id ?? '');
  const [erro, setErro] = useState(''); const [mensagem, setMensagem] = useState((location.state as { mensagem?: string } | null)?.mensagem ?? '');
  const [ocupado, setOcupado] = useState(false); const [incerto, setIncerto] = useState(false); const trava = useRef(false);
  const confirma = modo === 'ativar' || modo === 'redefinir';
  const titulos = { entrar: 'Entre na sua conta', cadastro: 'Crie sua conta', recuperar: 'Recupere seu acesso', ativar: 'Confirme seu e-mail', redefinir: 'Defina sua nova senha' };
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
    trava.current = true; setOcupado(true); setErro(''); setMensagem('');
    try {
      if (modo === 'entrar') { await portal.entrarCliente(email, senha); navigate(destinoAposLogin(location.search), { replace: true }); }
      else if (modo === 'cadastro' || modo === 'recuperar') {
        const resposta = modo === 'cadastro' ? await portal.cadastrarConta({ nome, telefone, email, senha }) : await portal.recuperarConta(email);
        setSenha('');
        navigate((modo === 'cadastro' ? '/cliente/ativar' : '/cliente/redefinir') + retorno, { state: resposta });
      } else {
        const resposta = modo === 'ativar' ? await portal.confirmarConta(id, codigo) : await portal.redefinirSenhaCliente(id, codigo, senha);
        setSenha(''); setCodigo(''); navigate('/cliente/entrar' + retorno, { state: resposta, replace: true });
      }
    } catch (falha) {
      const desconhecido = axios.isAxiosError(falha) && (!falha.response || falha.response.status >= 500);
      // Não repetir automaticamente pedidos de código, confirmação ou redefinição.
      setIncerto(desconhecido && !falhaIsEntregaIndisponivel(falha));
      setErro(mensagemErro(falha, 'Não foi possível concluir. Tente novamente mais tarde.') + (desconhecido && !falhaIsEntregaIndisponivel(falha) ? ' O resultado não foi confirmado. Confira seu e-mail ou tente entrar antes de reiniciar o pedido.' : ''));
    } finally { trava.current = false; setOcupado(false); }
  }
  if (modo === 'entrar') return <AcessoLayout publico="cliente" formularioLogin>
    {mensagem && <p role="status">{mensagem}</p>}{erro && <p role="alert">{erro}</p>}
    <form className="acesso-form" onSubmit={e => void enviar(e)}><fieldset disabled={ocupado || incerto}><legend className="acesso-sr">Entre na sua conta · {estabelecimento.nome}</legend>
      <CamposLogin email={email} senha={senha} onEmail={setEmail} onSenha={setSenha} recuperacao={'/cliente/recuperar' + retorno} />
      <button className="acesso-submit" type="submit" disabled={ocupado || incerto}>{ocupado ? 'Aguarde…' : 'Entrar na minha conta'}<Icone nome="arrow_forward" /></button>
    </fieldset></form>
    <div className="acesso-footer"><span><Icone nome="person" />Ainda não possui conta?</span><Link to={'/cliente/cadastro' + retorno}>Criar Nova Conta<Icone nome="chevron_right" /></Link></div>
    {retorno === '?retorno=agendamento' && <p className="acesso-nota"><Link to="/agendar?etapa=horario">Voltar às minhas escolhas</Link></p>}
  </AcessoLayout>;
  if (modo === 'cadastro') return <AcessoLayout publico="cliente" titulo="Cadastro de cliente" mostrarAlternancia={false}
    descricao="Confirme seu e-mail. Você pode usar o telefone cadastrado na recepção.">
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
    </form>
    <div className="acesso-footer"><span><Icone nome="person" />Já tem uma conta?</span>
      <Link to={'/cliente/entrar' + retorno}>Fazer login<Icone nome="chevron_right" /></Link>
      {retorno && <Link to="/agendar?etapa=horario">Voltar às minhas escolhas</Link>}
    </div>
  </AcessoLayout>;
  return <main className="portal-cliente"><header><Link to="/cliente/entrar"><MarcaEstabelecimento /></Link><Link to="/login">Acesso da equipe</Link></header>
    <section className="portal-cartao"><p className="portal-sobrancelha">Seu espaço na {estabelecimento.nome}</p><h1>{titulos[modo]}</h1>
      {mensagem && <p role="status">{mensagem}</p>}{erro && <p role="alert">{erro}</p>}
      {modo === 'recuperar' && <p>Informe seu e-mail. A resposta será a mesma independentemente da existência de uma conta.</p>}
      {confirma && <p>O código tem seis dígitos, expira em dez minutos e só pode ser usado uma vez. Não compartilhe com ninguém.</p>}
      <form onSubmit={e => void enviar(e)}><fieldset disabled={ocupado || incerto}>
        <legend className="portal-sr">Dados de acesso</legend>
        {!confirma && <label>E-mail<input required type="email" maxLength={255} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>}
        {confirma && <><label>Identificador do pedido<input required value={id} onChange={e => setId(e.target.value)} autoComplete="off" /></label><label>Código recebido<input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={codigo} onChange={e => setCodigo(e.target.value)} /></label></>}
        {modo === 'redefinir' && <NovaSenha minimo={8} valor={senha} alterar={setSenha} />}
        <button type="submit">{ocupado ? 'Aguarde…' : confirma ? 'Confirmar' : 'Enviar código'}</button>
      </fieldset></form>
      <nav aria-label="Acesso do cliente"><Link to={'/cliente/entrar' + retorno}>Entrar</Link><Link to={'/cliente/cadastro' + retorno}>Criar conta</Link><Link to={'/cliente/recuperar' + retorno}>Esqueci minha senha</Link>{retorno && <Link to="/agendar?etapa=horario">Voltar às minhas escolhas</Link>}</nav>
      <p className="portal-ajuda">Se o e-mail não chegar ou seus dados estiverem diferentes, procure a recepção. O acesso só é ativado após a confirmação.</p>
    </section></main>;
}

function falhaIsEntregaIndisponivel(falha: unknown) {
  return axios.isAxiosError(falha) && falha.response?.status === 503 && typeof falha.response.data?.detail === 'string' && falha.response.data.detail.includes('envio de códigos');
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
