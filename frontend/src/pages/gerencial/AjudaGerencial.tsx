import { useId, useRef, type CSSProperties } from 'react';
import { Icone } from '../../components/Icone';

export function AjudaGerencial({ texto, rotulo }: { texto: string; rotulo: string }) {
  const id = useId();
  const conteudo = useRef<HTMLSpanElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const mostrar = () => { if (conteudo.current && !conteudo.current.matches(':popover-open')) conteudo.current.showPopover(); };
  const esconder = () => { if (conteudo.current?.matches(':popover-open')) conteudo.current.hidePopover(); };
  return <span className="gerencial-dica" style={{ '--ancora-dica': `--dica-${id.replace(/[^a-z0-9]/gi, '')}` } as CSSProperties}
    onMouseEnter={mostrar} onMouseLeave={() => { if (document.activeElement !== botao.current) esconder(); }}>
    <button type="button" ref={botao} aria-label={rotulo} aria-describedby={id} onFocus={mostrar} onBlur={esconder} onClick={mostrar}
      onKeyDown={e => { if (e.key === 'Escape') { esconder(); e.preventDefault(); e.stopPropagation(); } }}><Icone nome="info" /></button>
    <span ref={conteudo} id={id} popover="manual" role="tooltip" className="gerencial-dica-conteudo">{texto}</span>
  </span>;
}
