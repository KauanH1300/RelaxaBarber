import { Icone } from './Icone';
import { Fragment } from 'react';
import './ListagemPainel.css';

export function PaginacaoListagem({ rotulo, pagina, total, mudar, compacta = false }: {
  rotulo: string;
  pagina: number;
  total: number;
  mudar: (pagina: number) => void;
  compacta?: boolean;
}) {
  const numeros = compacta ? [...new Set([1, total, pagina - 2, pagina - 1, pagina, pagina + 1, pagina + 2])].filter(n => n >= 1 && n <= total).sort((a, b) => a - b) : Array.from({ length: total }, (_, i) => i + 1);
  return <nav aria-label={rotulo}>
    <button type="button" aria-label="Página anterior" disabled={pagina === 1} onClick={() => mudar(pagina - 1)}>
      <Icone nome="chevron_left" />
    </button>
    {numeros.map((numero, i) => <Fragment key={numero}>{i > 0 && numero > numeros[i - 1] + 1 && <span aria-hidden="true">…</span>}
      <button type="button" aria-label={`Página ${numero}`} aria-current={numero === pagina ? 'page' : undefined}
        onClick={() => mudar(numero)}>{numero}</button></Fragment>)}
    <button type="button" aria-label="Próxima página" disabled={pagina === total} onClick={() => mudar(pagina + 1)}>
      <Icone nome="chevron_right" />
    </button>
  </nav>;
}
