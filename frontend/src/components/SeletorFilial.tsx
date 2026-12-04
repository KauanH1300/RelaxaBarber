import { useEffect, useId, useRef, useState } from 'react';
import { Icone } from './Icone';
import { useFilial } from '../services/filialEstado';
import './SeletorFilial.css';

export function SeletorFilial() {
  const { filiais, filialId, carregando, erro, selecionar, recarregar } = useFilial();
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const gatilho = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const id = useId();
  const atual = filiais.find(f => f.id === filialId);
  useEffect(() => {
    if (!aberto) return;
    (painel.current?.querySelector<HTMLElement>('[aria-selected=true]') ?? painel.current?.querySelector<HTMLElement>('[role=option], button'))?.focus();
    function fora(event: PointerEvent) {
      if (event.target instanceof Node && !raiz.current?.contains(event.target)) setAberto(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); setAberto(false); gatilho.current?.focus(); }
    }
    document.addEventListener('pointerdown', fora); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', escape); };
  }, [aberto]);

  return <div ref={raiz} className="sidebar-filial" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setAberto(false); }}>
    <button ref={gatilho} className="sidebar-filial-gatilho" type="button" aria-expanded={aberto} aria-haspopup="listbox" aria-controls={id}
      aria-label={`Selecionar unidade: ${atual?.nome ?? 'nenhuma selecionada'}`} onClick={() => setAberto(!aberto)}
      onKeyDown={event => { if (['ArrowDown','ArrowUp'].includes(event.key)) { event.preventDefault(); setAberto(true); } }}>
      <span className="sidebar-filial-icone"><Icone nome="storefront" /></span>
      <span className="sidebar-filial-identificacao"><small>Unidade atual</small><strong>{carregando ? 'Consultando unidades…' : atual?.nome ?? (erro ? 'Consulta indisponível' : 'Selecione uma unidade')}</strong></span>
      <Icone nome="expand_more" />
    </button>
    {aberto && <div ref={painel} className="sidebar-filial-painel">
      <p>Suas unidades</p>
      {erro && <p role="alert" className="sidebar-filial-erro">Não foi possível atualizar as unidades.</p>}
      {carregando && <p role="status">Consultando unidades…</p>}
      {!carregando && !filiais.length && !erro && <p>Nenhuma unidade disponível para seu acesso.</p>}
      <div role="listbox" id={id} aria-label="Unidades acessíveis" className="sidebar-filial-opcoes" onKeyDown={event => {
        if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
        event.preventDefault();
        const itens = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=option]')];
        const atual = itens.indexOf(document.activeElement as HTMLButtonElement);
        const proximo = event.key === 'Home' ? 0 : event.key === 'End' ? itens.length - 1 : (atual + (event.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length;
        itens[proximo]?.focus();
      }}>
        {filiais.map(f => <button key={f.id} data-filial-id={f.id} type="button" role="option" aria-selected={f.id === filialId} disabled={carregando} onClick={() => {
          selecionar(f.id); setAberto(false); gatilho.current?.focus();
        }}><Icone nome="storefront" /><span>{f.nome}</span>{f.id === filialId && <Icone nome="check" />}</button>)}
      </div>
      <footer><button type="button" disabled={carregando} onClick={() => { recarregar(); setAberto(false); gatilho.current?.focus(); }}><Icone nome="refresh" />Atualizar unidades</button></footer>
    </div>}
  </div>;
}
