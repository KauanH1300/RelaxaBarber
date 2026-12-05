import { lazy, Suspense, useId, useState } from 'react';
import { Icone } from './Icone';
const ForcaSenha = lazy(() => import('./ForcaSenha'));

export function NovaSenha({ valor, alterar, minimo, rotulo = 'Nova senha', confirmar = false, recuperar = false }: {
  valor: string;
  alterar: (senha: string) => void;
  minimo: 8 | 15;
  rotulo?: string;
  confirmar?: boolean;
  recuperar?: boolean;
}) {
  const id = useId();
  const [visivel, setVisivel] = useState(false);
  const tamanho = Array.from(valor).length;
  const campo = <input id={id} type={visivel ? 'text' : 'password'} autoComplete="new-password" required
      aria-describedby={id + '-orientacao'} value={valor}
      onChange={evento => alterar(evento.target.value)}
      onInvalid={evento => evento.currentTarget.setCustomValidity('Informe uma senha de ' + minimo + ' a 128 caracteres.')}
      onInput={evento => {
        const comprimento = Array.from(evento.currentTarget.value).length;
        evento.currentTarget.setCustomValidity(comprimento < minimo || comprimento > 128
          ? 'Use de ' + minimo + ' a 128 caracteres.' : '');
      }}
      ref={elemento => {
        elemento?.setCustomValidity(tamanho < minimo || tamanho > 128 ? 'Use de ' + minimo + ' a 128 caracteres.' : '');
      }} />;
  const alternar = <button type="button" aria-controls={id} aria-pressed={visivel}
      aria-label={recuperar ? (visivel ? `Ocultar ${rotulo.toLowerCase()}` : `Mostrar ${rotulo.toLowerCase()}`) : undefined}
      onClick={() => setVisivel(!visivel)}>{recuperar
        ? <Icone nome={visivel ? 'visibility_off' : 'visibility'} />
        : visivel ? 'Ocultar senha' : 'Mostrar senha'}</button>;
  const medidor = !confirmar && valor
    ? <Suspense fallback={<small>Calculando força…</small>}><ForcaSenha senha={valor} /></Suspense>
    : null;
  return <div className={recuperar ? 'recuperacao-senha grid' : 'grid gap-2'}>
    <label htmlFor={id}>{rotulo}</label>
    {recuperar ? <div className="recuperacao-input flex items-center">{campo}{alternar}</div> : <>{campo}{alternar}</>}
    {recuperar && (medidor || (!confirmar && <meter min={0} max={4} value={0} aria-label="Força estimada da senha" />))}
    <small id={id + '-orientacao'} className={recuperar && confirmar ? 'sr-only' : undefined}>Use de {minimo} a 128 caracteres. Espaços e frases são permitidos.
      Escolha uma senha única e evite sequências conhecidas.</small>
    {!recuperar && medidor}
  </div>;
}
