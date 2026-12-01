import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Icone } from '../../components/Icone';
import { perfilCliente, sairCliente } from '../../services/portalCliente';
import type { PerfilCliente } from '../../services/portalCliente';
import { destinosCliente } from './destinosCliente';
import './areaCliente.css';

export function MenuPerfilCliente() {
  const [aberto, setAberto] = useState(false);
  const [perfil, setPerfil] = useState<PerfilCliente | null>();
  const [erro, setErro] = useState('');
  const [saindo, setSaindo] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!aberto) return;
    const controller = new AbortController();
    perfilCliente(controller.signal).then(dados => { if (!controller.signal.aborted) setPerfil(dados); })
      .catch(falha => {
        if (controller.signal.aborted) return;
        if (axios.isAxiosError(falha) && falha.response?.status === 401) setPerfil(null);
        else setErro('Não foi possível consultar sua conta.');
      });
    function fora(evento: PointerEvent) {
      if (evento.target instanceof Node && !menu.current?.contains(evento.target)) setAberto(false);
    }
    document.addEventListener('pointerdown', fora);
    return () => { controller.abort(); document.removeEventListener('pointerdown', fora); };
  }, [aberto]);

  async function sair() {
    if (saindo) return;
    setSaindo(true); setErro('');
    try {
      await sairCliente();
      setPerfil(null); setAberto(false); navigate('/', { replace: true });
    } catch {
      setErro('Não foi possível sair. Tente novamente.');
    } finally { setSaindo(false); }
  }

  return <div ref={menu} className="cliente-perfil-menu" onKeyDown={evento => {
    if (evento.key === 'Escape' && aberto) {
      evento.stopPropagation(); setAberto(false); botao.current?.focus();
    }
  }}>
    <button ref={botao} type="button" className="landing-conta cliente-perfil-toggle" aria-label="Minha conta"
      aria-expanded={aberto} aria-controls="cliente-opcoes-perfil" onClick={() => {
        if (!aberto) { setPerfil(undefined); setErro(''); }
        setAberto(!aberto);
      }}><Icone nome="person" /></button>
    {aberto && <nav id="cliente-opcoes-perfil" className="cliente-perfil-opcoes" aria-label="Menu da conta">
      {erro && <p role="alert">{erro}</p>}
      {perfil === undefined && !erro && <p role="status">Carregando conta…</p>}
      {perfil === null && <><Link to="/cliente/entrar" onClick={() => setAberto(false)}>Entrar</Link>
        <Link to="/cliente/cadastro" onClick={() => setAberto(false)}>Criar conta</Link></>}
      {perfil && <><div className="cliente-perfil-identidade"><strong>{perfil.nome}</strong><small>{perfil.email}</small></div>
        {destinosCliente.map(([url, rotulo, icone]) => <Link key={url} to={url} onClick={() => setAberto(false)}>
          <Icone nome={icone} />{rotulo}</Link>)}
        <button type="button" disabled={saindo} onClick={() => void sair()}>{saindo ? 'Saindo…' : 'Sair da conta'}</button></>}
    </nav>}
  </div>;
}
