import { telefoneEstabelecimento } from '../../config/identidade';

export function HorariosInicio() {
  return <dl className="mt-2 grid gap-2 text-sm">
    <div><dt>Segunda a sexta</dt><dd>08:00 às 19:00</dd></div>
    <div><dt>Sábado</dt><dd>08:00 às 18:00</dd></div>
    <div><dt>Domingo</dt><dd>Fechado</dd></div>
  </dl>;
}

export function ContatoInicio() {
  return <ul className="mt-2 text-sm">
    <li><a href={`tel:${telefoneEstabelecimento.numero}`}>{telefoneEstabelecimento.exibicao}</a></li>
    <li><a href="https://www.instagram.com/barbeariarelaxaobigode/">@barbeariarelaxaobigode</a></li>
  </ul>;
}
