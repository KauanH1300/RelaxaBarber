import { useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Icone } from '../../components/Icone';
import { perfilCliente } from '../../services/portalCliente';
import type { PerfilCliente } from '../../services/portalCliente';
import { NavegacaoInicio } from '../publico/NavegacaoInicio';
import { RodapeInicio } from '../publico/RodapeInicio';
import '../publico/inicioPublico.css';
import './areaCliente.css';
import { destinosCliente } from './destinosCliente';
import { SeletorOpcoes } from './SeletoresReagendamento';

const opcoesNavegacao = destinosCliente.map(([id, nome]) => ({ id, nome }));

export interface ContextoCliente {
  cliente: PerfilCliente;
  atualizarCliente: (cliente: PerfilCliente) => void;
}

export function LayoutCliente() {
  const [cliente, setCliente] = useState<PerfilCliente | null>();
  const [erro, setErro] = useState(false);
  const [revisao, setRevisao] = useState(0);
  const location = useLocation();
  const navegar = useNavigate();
  const conteudo = useRef<HTMLElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    perfilCliente(controller.signal).then(perfil => { if (!controller.signal.aborted) setCliente(perfil); })
      .catch(falha => {
        if (controller.signal.aborted) return;
        if (axios.isAxiosError(falha) && falha.response?.status === 401) setCliente(null);
        else setErro(true);
      });
    return () => controller.abort();
  }, [revisao]);
  useEffect(() => { conteudo.current?.focus(); }, [location.pathname]);
  if (cliente === null) return <Navigate to={location.pathname.startsWith('/cliente/agendamentos')
    ? '/cliente/entrar?retorno=meus-agendamentos' : '/cliente/entrar'} replace />;
  const contexto = cliente ? { cliente, atualizarCliente: setCliente } satisfies ContextoCliente : undefined;
  const paginaAtiva = destinosCliente.find(([url]) => location.pathname === url || location.pathname.startsWith(url + '/'))?.[0];
  return <div className="landing cliente-area">
    <NavegacaoInicio paginaInicial={false} />
    <div className="landing-container cliente-layout">
      {cliente && <aside className="cliente-lateral">
        <div className="cliente-identidade"><span className="cliente-avatar" aria-hidden="true">{cliente.nome.trim().slice(0, 1).toUpperCase()}</span>
          <div><strong>{cliente.nome}</strong><small>{cliente.email}</small></div></div>
        <nav aria-label="Área do cliente">{destinosCliente.map(([url, rotulo, icone]) =>
          <NavLink key={url} to={url}><Icone nome={icone} />{rotulo}</NavLink>)}</nav>
        <div className="cliente-nav-mobile">
          <SeletorOpcoes rotulo="Navegar na conta" selecionado={paginaAtiva} opcoes={opcoesNavegacao} alterar={navegar} />
        </div>
      </aside>}
      <main ref={conteudo} tabIndex={-1} className="cliente-conteudo" id="conteudo-cliente">
        {erro && <div className="cliente-card"><p role="alert">Não foi possível carregar sua conta.</p>
          <button className="cliente-secundario" onClick={() => { setErro(false); setRevisao(n => n + 1); }}>Tentar novamente</button></div>}
        {!cliente && !erro && <p role="status">Carregando sua conta…</p>}
        {contexto && <Outlet context={contexto} />}
      </main>
    </div>
    <RodapeInicio prefixo="/" />
  </div>;
}
