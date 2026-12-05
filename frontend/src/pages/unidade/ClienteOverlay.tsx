import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import '../agendamentos/CancelamentoAgendamento.css';

export function ClienteOverlay({ drawer = false, aninhado = false, fechar, children, rotulo }: { drawer?: boolean; aninhado?: boolean; fechar: () => void; children: ReactNode; rotulo?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const modal = ref.current;
    if (aninhado) {
      modal?.showModal();
      return () => { modal?.close(); anterior?.focus({ preventScroll: true }); };
    }
    const scroll = { left: window.scrollX, top: window.scrollY };
    const overflow = document.body.style.overflow;
    const largura = document.body.style.width;
    document.body.style.width = `${document.body.getBoundingClientRect().width}px`;
    document.body.style.overflow = 'hidden';
    modal?.showModal();
    window.scrollTo(scroll);
    return () => { modal?.close(); document.body.style.overflow = overflow; document.body.style.width = largura; anterior?.focus({ preventScroll: true }); window.scrollTo(scroll); };
  }, [aninhado]);
  const conteudo = (<div className="clientes-unidade cliente-overlay-raiz"><dialog ref={ref} className={`agenda-cancelamento-dialogo cliente-overlay ${drawer ? 'cliente-drawer' : 'cliente-modal'}`}
    aria-label={rotulo ?? (drawer ? 'Perfil do cliente' : 'Cadastro do cliente')} onCancel={e => { e.preventDefault(); fechar(); }}>
    {children}
  </dialog></div>);
  return typeof document === 'undefined' ? conteudo : createPortal(conteudo, document.body);
}
