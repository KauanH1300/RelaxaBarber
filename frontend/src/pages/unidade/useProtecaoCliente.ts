import { useEffect } from 'react';
import { EVENTO_TROCA_FILIAL } from '../../services/filialAtiva';

export function useProtecaoCliente(pendente: boolean, filialId: string | null) {
  useEffect(() => {
    if (!pendente) return;
    const sair = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const navegar = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('a[href], button[title="Sair"]')) return;
      if (!window.confirm('Há alterações de cliente não salvas ou uma operação a conferir. Sair desta tela? O rascunho será mantido nesta sessão do navegador.')) {
        event.preventDefault(); event.stopPropagation();
      }
    };
    const trocar = (event: Event) => {
      if (event.defaultPrevented) return;
      const atualizando = (event as CustomEvent).detail?.motivo === 'atualizacao';
      if (!window.confirm(atualizando ? 'Há alterações de cliente não salvas. Atualizar as unidades? O rascunho ficará na filial de origem.' : 'Há alterações de cliente não salvas. Trocar de filial? O rascunho ficará na filial de origem.')) {
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', sair);
    document.addEventListener('click', navegar, true);
    window.addEventListener(EVENTO_TROCA_FILIAL, trocar);
    return () => { window.removeEventListener('beforeunload', sair); document.removeEventListener('click', navegar, true); window.removeEventListener(EVENTO_TROCA_FILIAL, trocar); };
  }, [pendente, filialId]);
}
