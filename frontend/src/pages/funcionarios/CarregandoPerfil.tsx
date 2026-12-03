export function CarregandoPerfil({ rotulo, linhas = 2 }: { rotulo: string; linhas?: number }) {
  return <div className="funcionario-perfil-carregando" role="status" aria-label={rotulo}>
    {Array.from({ length: linhas }, (_, i) => <span key={i} aria-hidden="true" />)}
  </div>;
}
