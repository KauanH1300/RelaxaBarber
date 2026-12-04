import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icone } from './Icone';
import { nomesPerfil } from '../services/usuario';
import type { UsuarioLogado } from '../services/usuario';
import './MenuUsuario.css';

export function MenuUsuario({ usuario, sair, saindo }: { usuario: UsuarioLogado; sair: () => void; saindo: boolean }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const gatilho = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const partes = (usuario.nome || usuario.email).trim().split(/\s+/);
  const iniciais = (partes[0]?.[0] ?? '') + (partes.length > 1 ? partes.at(-1)?.[0] ?? '' : '');

  useEffect(() => {
    if (!aberto) return;
    menu.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    function fora(event: PointerEvent) {
      if (event.target instanceof Node && !raiz.current?.contains(event.target)) setAberto(false);
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); setAberto(false); gatilho.current?.focus(); }
    }
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', escape); };
  }, [aberto]);

  function navegar(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const itens = [...(menu.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
    const atual = itens.indexOf(document.activeElement as HTMLElement);
    const proximo = event.key === 'Home' ? 0 : event.key === 'End' ? itens.length - 1
      : (atual + (event.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length;
    itens[proximo]?.focus();
  }

  return <div className="sidebar-usuario" ref={raiz} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setAberto(false);
  }}>
    <button ref={gatilho} type="button" className="sidebar-usuario-card" aria-expanded={aberto} aria-haspopup="menu" aria-controls="sidebar-conta-menu"
      disabled={saindo} data-perfil-ativo={location.pathname === '/perfil'} onClick={() => setAberto(!aberto)}
      onKeyDown={event => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); setAberto(true); } }}>
      <span className="sidebar-usuario-avatar" aria-hidden="true">{iniciais.toLocaleUpperCase('pt-BR')}</span>
      <span className="sidebar-usuario-identidade"><strong>{usuario.nome || usuario.email}</strong><small>{nomesPerfil[usuario.perfil]}</small></span>
      <Icone nome="expand_more" />
    </button>
    {aberto && <div ref={menu} id="sidebar-conta-menu" role="menu" aria-label="Minha conta" className="sidebar-usuario-menu" onKeyDown={navegar}>
      <Link to="/perfil" role="menuitem" onClick={() => { setAberto(false); gatilho.current?.focus(); }}><Icone nome="person" />Meu perfil</Link>
      <button type="button" role="menuitem" title="Sair" className="sidebar-usuario-sair" disabled={saindo} onClick={() => { setAberto(false); gatilho.current?.focus(); sair(); }}><Icone nome="logout" />Sair da conta</button>
    </div>}
  </div>;
}
