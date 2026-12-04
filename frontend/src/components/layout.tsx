import './layout.css';
import { software, estabelecimento } from '../config/identidade';
import { ConfirmacaoEmail } from './ConfirmacaoEmail';
import { Icone } from './Icone';
import { AlertasEstoque } from './AlertasEstoque';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, Navigate, useLocation } from 'react-router-dom';
import { getMe, logout } from '../services/auth';
import { EVENTO_SESSAO, obterToken } from '../services/sessao';
import { mensagemErro } from '../services/erros';
import { nomesPerfil } from '../services/usuario';
import { FilialProvider } from '../services/filialContexto';
import { useFilial } from '../services/filialEstado';
import type { UsuarioLogado } from '../services/usuario';

const itensMenu = [
  { para: '/agendamentos', texto: 'Agendamentos', icone: 'calendar_today' },
  { para: '/clientes', texto: 'Clientes', icone: 'group' },
  { para: '/funcionarios', texto: 'Funcionários', icone: 'group' },
  { para: '/estoque', texto: 'Estoque', icone: 'inventory_2' },
  { para: '/comandas', texto: 'Comandas', icone: 'receipt_long' },
  { para: '/repasses', texto: 'Repasses', icone: 'payments' },
  { para: '/gerencial', texto: 'Gerencial', icone: 'grid_view' },
  { para: '/servicos', texto: 'Serviços', icone: 'content_cut' },
  { para: '/expediente', texto: 'Expediente', icone: 'calendar_today' },
  { para: '/filiais', texto: 'Filiais', icone: 'storefront' },
];

export function Layout() {
  const navigate = useNavigate();
  const [usuario, setUsuario] = useState<UsuarioLogado | null>(null);
  const [token, setToken] = useState(obterToken);
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    const atualizar = () => {
      const atual = obterToken();
      if (atual !== token) { setToken(atual); setUsuario(null); }
    };
    window.addEventListener(EVENTO_SESSAO, atualizar);
    window.addEventListener('storage', atualizar);
    return () => {
      window.removeEventListener(EVENTO_SESSAO, atualizar);
      window.removeEventListener('storage', atualizar);
    };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let ativo = true;
    getMe().then((dados) => {
      if (ativo && obterToken() === token) { setUsuario(dados); setErro(''); }
    }).catch((falha: unknown) => {
      if (ativo && obterToken() === token) setErro(mensagemErro(falha, 'Não foi possível validar sua sessão'));
    });
    return () => { ativo = false; };
  }, [token, tentativa]);

  const [erroSaida, setErroSaida] = useState('');
  const [saindo, setSaindo] = useState(false);

  async function sair() {
    if (saindo) return;
    setSaindo(true);
    setErroSaida('');
    try {
      await logout();
      if (!obterToken()) navigate('/login', { replace: true });
    } catch (falha) {
      setErroSaida(mensagemErro(falha, 'Não foi possível encerrar a sessão. Tente novamente.'));
    } finally {
      setSaindo(false);
    }
  }

  if (!token) return <Navigate to="/login" replace />;
  if (!usuario) return (
    <main>
      {erro ? <><p role="alert">{erro}</p><button onClick={() => { setErro(''); setTentativa((n) => n + 1); }}>Tentar novamente</button></>
        : <p role="status">Validando sessão...</p>}
      {erroSaida && <p role="alert">{erroSaida}</p>}
      <button onClick={sair} disabled={saindo}>Encerrar sessão</button>
    </main>
  );

  return <PainelComConfirmacao key={`${usuario.id}:${token}`} usuario={usuario} token={token}
    sair={sair} saindo={saindo} erroSaida={erroSaida} atualizar={setUsuario} />;
}

function PainelComConfirmacao({ usuario, token, sair, saindo, erroSaida, atualizar }: {
  usuario: UsuarioLogado; token: string; sair: () => void; saindo: boolean; erroSaida: string;
  atualizar: (usuario: UsuarioLogado) => void;
}) {
  const pendente = usuario.email_confirmado_em === null;
  const obrigatoria = pendente && usuario.perfil === 'admin';
  const [aberto, setAberto] = useState(() => {
    try { return localStorage.getItem('equipe:confirmacao-adiada') !== usuario.id; }
    catch { return true; }
  });
  const [confirmado, setConfirmado] = useState(false);
  function adiar() {
    try { localStorage.setItem('equipe:confirmacao-adiada', usuario.id); } catch { /* Armazenamento indisponível. */ }
    setAberto(false);
  }
  return <>
    {pendente && (obrigatoria || aberto) && <ConfirmacaoEmail usuario={usuario} sair={sair} saindo={saindo} erroSaida={erroSaida}
      fechar={obrigatoria ? undefined : adiar} concluir={dados => {
        atualizar(dados);
        setConfirmado(true);
        setAberto(false);
      }} />}
    {!obrigatoria && (
      <FilialProvider usuarioId={usuario.id} token={token}>
        <Shell usuario={usuario} sair={sair} saindo={saindo} erroSaida={erroSaida}
          confirmar={pendente ? () => setAberto(true) : undefined} confirmado={confirmado} />
      </FilialProvider>
    )}
  </>;
}

function Shell({ usuario, sair, saindo, erroSaida, confirmar, confirmado }: { usuario: UsuarioLogado; sair: () => void; saindo: boolean; erroSaida: string; confirmar?: () => void; confirmado: boolean }) {
  const contexto = useFilial();
  const location = useLocation();
  const paginaAgenda = location.pathname === '/agendamentos';
  const paginaComandas = location.pathname === '/comandas';
  const paginaClientes = location.pathname === '/clientes';
  const paginaEstoque = /^\/estoque(?:\/[^/]+\/editar)?\/?$/.test(location.pathname);
  const paginaRepasses = ['/repasses', '/gerencial'].includes(location.pathname);
  const paginaServicos = /^\/servicos(?:\/novo|\/[^/]+\/editar(?:\/insumos)?)?$/.test(location.pathname);
  const paginaFiliais = location.pathname === '/filiais';
  const paginaExpediente = location.pathname === '/expediente';
  const paginaFuncionarios = location.pathname === '/funcionarios';
  const novoAgendamento = location.pathname === '/agendamentos/novo' || /^\/agendamentos\/[^/]+\/reagendar$/.test(location.pathname);
  return (
    <div className={`app-shell min-h-screen bg-surface${paginaAgenda ? ' app-shell-agenda' : novoAgendamento ? ' app-shell-agenda app-shell-agenda-formulario' : ''}`}>
      <Sidebar usuario={usuario} sair={sair} saindo={saindo} erroSaida={erroSaida} />

      <main className="app-main min-h-screen p-6">
        {confirmar && <p className="mb-4 text-sm text-outline">
          E-mail pendente. <button type="button" className="underline" onClick={confirmar}>Confirmar e-mail</button>
        </p>}
        {confirmado && <p role="status" className="mb-4 text-sm">E-mail confirmado com sucesso.</p>}
        {contexto.erro && <div className="mb-4 text-sm">
          <p role="alert">{contexto.erro}</p>
          <button type="button" className="underline" disabled={contexto.carregando} onClick={contexto.recarregar}>Tentar validar filiais novamente</button>
        </div>}
        {!paginaAgenda && !paginaComandas && !paginaClientes && !paginaFuncionarios && !paginaExpediente && !paginaFiliais && !paginaEstoque && !paginaRepasses && !paginaServicos && !novoAgendamento && !contexto.carregando && contexto.filialId && ['admin', 'recepcao'].includes(usuario.perfil) &&
          <AlertasEstoque key={`${contexto.filialId}:${contexto.versao}`} filialId={contexto.filialId} />}
        {(location.pathname === '/perfil' || paginaFiliais) ? <Outlet context={{ usuario }} />
          : contexto.carregando ? <p role="status">Validando unidade...</p>
          : contexto.filialId ? <>
            {!paginaAgenda && !paginaComandas && !paginaClientes && !paginaFuncionarios && !paginaExpediente && !paginaFiliais && !paginaEstoque && !paginaRepasses && !paginaServicos && !novoAgendamento && <p>Unidade: {contexto.filiais.find((f) => f.id === contexto.filialId)?.nome}</p>}
            <Outlet key={`${contexto.filialId}:${contexto.versao}`} context={{ usuario }} />
          </> : <section>
            <p>{contexto.filiais.length ? 'Selecione uma filial no topo da navegação.' : 'Você não possui acesso a uma unidade ativa.'}</p>
            <button type="button" onClick={contexto.recarregar}>Atualizar unidades</button>
          </section>}

      </main>
    </div>
  );
}

function Sidebar({ usuario, sair, saindo, erroSaida }: { usuario: UsuarioLogado; sair: () => void; saindo: boolean; erroSaida: string }) {
  const contexto = useFilial();
  return (
    <aside className="app-sidebar bg-surface-container-low shadow-[0_1px_8px_rgba(0,0,0,0.3)]">
      <div className="app-sidebar-corpo">
        <div className="app-sidebar-marca flex flex-col items-start justify-center px-6">
          <h1 className="text-base font-semibold tracking-tight text-on-surface">
            {software.nome}
          </h1><span className="text-xs text-outline">{estabelecimento.nome}</span>
        </div>

        <div className="app-sidebar-filial mx-4 mb-2">
          {contexto.filiais.length > 1 ? <label>Filial ativa
              <select aria-label="Filial ativa" value={contexto.filialId ?? ''} onChange={(event) => contexto.selecionar(event.target.value)}>
                <option value="" disabled>Selecione uma filial</option>
                {contexto.filiais.map((filial) => <option key={filial.id} value={filial.id}>{filial.nome}</option>)}
              </select>
            </label> : <p>Filial ativa<strong className="block truncate" title={contexto.filiais[0]?.nome}>{contexto.filiais[0]?.nome ?? 'Sem unidade autorizada'}</strong></p>}
        </div>

        <p className="px-6 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-outline">
          Gerenciamento
        </p>

        <nav aria-label="Navegação administrativa" className="space-y-1 px-4">
          {itensMenu.filter(item => (!['/funcionarios', '/gerencial', '/repasses'].includes(item.para) || usuario.perfil === 'admin') && (!['/estoque'].includes(item.para) || ['admin', 'recepcao'].includes(usuario.perfil))).map((item) => (
            <NavLink
              key={item.para}
              to={item.para}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-[11px] font-semibold transition-all ${
                  isActive
                    ? 'bg-primary-container text-on-primary-container shadow-[0_0_0_1px_var(--color-primary)]'
                    : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                }`
              }
            >
              <Icone nome={item.icone} />
              <span>{item.texto}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="app-sidebar-perfil p-4">
        <div className="flex items-center justify-between rounded-xl bg-surface-container p-2 shadow-[0_1px_8px_rgba(0,0,0,0.2)]">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-container text-sm font-bold text-on-primary-container">
              {(usuario.nome || usuario.email).charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-on-surface">
                {usuario.nome || usuario.email}
              </p>
              <p className="truncate text-[11px] text-outline">
                {nomesPerfil[usuario.perfil]}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={sair}
            title="Sair"
            disabled={saindo}
            className="rounded p-1 text-outline transition-colors hover:bg-surface-container-high hover:text-error"
          >
            <Icone nome="logout" />
          </button>
        </div>
        {erroSaida && <p role="alert">{erroSaida}</p>}
        <details className="mt-2 text-xs">
          <summary>Perfil e opções</summary>
          <NavLink to="/perfil">Meu perfil</NavLink>
          <button type="button" onClick={contexto.recarregar}>Atualizar unidades</button>
        </details>
      </div>
    </aside>
  );
}
