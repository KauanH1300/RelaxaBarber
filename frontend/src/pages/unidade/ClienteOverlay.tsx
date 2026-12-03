import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import '../agendamentos/CancelamentoAgendamento.css';

export function ClienteOverlay({ drawer = false, fechar, children, rotulo }: { drawer?: boolean; fechar: () => void; children: ReactNode; rotulo?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const scroll = { left: window.scrollX, top: window.scrollY };
    const overflow = document.body.style.overflow;
    const largura = document.body.style.width;
    document.body.style.width = `${document.body.getBoundingClientRect().width}px`;
    document.body.style.overflow = 'hidden';
    const modal = ref.current;
    modal?.showModal();
    window.scrollTo(scroll);
    return () => { modal?.close(); document.body.style.overflow = overflow; document.body.style.width = largura; anterior?.focus({ preventScroll: true }); window.scrollTo(scroll); };
  }, []);
  return createPortal(<div className="clientes-unidade cliente-overlay-raiz"><dialog ref={ref} className={`agenda-cancelamento-dialogo cliente-overlay ${drawer ? 'cliente-drawer' : 'cliente-modal'}`}
    aria-label={rotulo ?? (drawer ? 'Perfil do cliente' : 'Cadastro do cliente')} onCancel={e => { e.preventDefault(); fechar(); }}>
    {children}
  </dialog></div>, document.body);
}
