import { Icone } from './Icone';
import './ListagemPainel.css';

export function PaginacaoListagem({ rotulo, pagina, total, mudar }: {
  rotulo: string;
  pagina: number;
  total: number;
  mudar: (pagina: number) => void;
}) {
  return <nav aria-label={rotulo}>
    <button type="button" aria-label="Página anterior" disabled={pagina === 1} onClick={() => mudar(pagina - 1)}>
      <Icone nome="chevron_left" />
    </button>
    {Array.from({ length: total }, (_, i) => i + 1).map(numero =>
      <button type="button" key={numero} aria-label={`Página ${numero}`} aria-current={numero === pagina ? 'page' : undefined}
        onClick={() => mudar(numero)}>{numero}</button>)}
    <button type="button" aria-label="Próxima página" disabled={pagina === total} onClick={() => mudar(pagina + 1)}>
      <Icone nome="chevron_right" />
    </button>
  </nav>;
}
