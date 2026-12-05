import { createContext } from 'react';

export const DestinosPagamento = createContext<{
  cabecalho: HTMLDivElement | null;
  rodape: HTMLDivElement | null;
}>({ cabecalho: null, rodape: null });
