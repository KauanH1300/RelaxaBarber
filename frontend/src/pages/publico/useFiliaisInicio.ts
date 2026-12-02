import { useEffect, useState } from 'react';
import { filiaisPublicas } from '../../services/agendamentoPublico';
import type { FilialPublica } from '../../services/agendamentoPublico';

export type Estado = 'carregando' | 'pronto' | 'erro';

export function useFiliaisInicio() {
  const [filiais, setFiliais] = useState<FilialPublica[]>([]);
  const [estado, setEstado] = useState<Estado>('carregando');
  useEffect(() => {
    const controller = new AbortController();
    filiaisPublicas(controller.signal).then(itens => {
      if (controller.signal.aborted) return;
      setFiliais(itens);
      setEstado('pronto');
    }).catch(() => {
      if (!controller.signal.aborted) setEstado('erro');
    });
    return () => controller.abort();
  }, []);
  return { filiais, estado };
}
