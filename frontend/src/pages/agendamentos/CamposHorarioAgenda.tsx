import { iniciaisAgenda } from '../../services/agenda';
import { Icone } from '../../components/Icone';
import { diaRecife } from '../../services/comandas';
import { agruparHorariosPorTurno } from '../../services/horariosPorTurno';
import { SeletorDataReagendamento } from '../portal/SeletoresReagendamento';
import rodrigoImg from '../../assets/rodrigo_relaxa.png';
import higorImg from '../../assets/higor_rodrigo.png';

const fotos: Record<string, string> = { 'Rodrigo Relaxa': rodrigoImg, 'Higor Rodrigo': higorImg };
const iconesTurno: Record<string, string> = { Manhã: 'sunrise', Tarde: 'sun', Noite: 'moon' };



export function ProfissionaisAgenda({ profissionais, selecionado, escolher }: {
  profissionais: { id: string; nome: string }[]; selecionado: string; escolher: (id: string) => void;
}) {
  return <div className="novo-profissionais">{profissionais.map(p => <button key={p.id} type="button"
    aria-pressed={selecionado === p.id} onClick={() => escolher(p.id)}>
    <span className="novo-avatar" aria-hidden="true">{fotos[p.nome] ? <img src={fotos[p.nome]} alt="" /> : iniciaisAgenda(p.nome)}</span>
    <span>{p.nome}</span>
    {selecionado === p.id && <span className="novo-profissional-marca"><Icone nome="check_circle" /></span>}
  </button>)}</div>;
}

export function DatasAgenda({ data, escolher }: { data: string; escolher: (data: string) => void }) {
  const hoje = diaRecife();
  const amanha = new Date(hoje + 'T12:00:00Z');
  amanha.setUTCDate(amanha.getUTCDate() + 1);
  return <div className="novo-datas">
    <SeletorDataReagendamento rotulo="Data do atendimento" valor={data} hoje={hoje} compacto limpar={false} alterar={escolher} />
    <button type="button" onClick={() => escolher(hoje)}>Hoje</button>
    <button type="button" onClick={() => escolher(amanha.toISOString().slice(0, 10))}>Amanhã</button>
  </div>;
}

export function HorariosAgenda({ horarios, selecionado, escolher }: {
  horarios: string[]; selecionado: string; escolher: (hora: string) => void;
}) {
  return <div className="novo-horarios-turnos">{agruparHorariosPorTurno(horarios).map(turno =>
    <section className="novo-turno" key={turno.nome} aria-label={turno.nome}>
      <h3><Icone nome={iconesTurno[turno.nome]} /> {turno.nome}</h3>
      <div className="novo-horarios">{turno.horarios.map(hora => <button type="button" key={hora}
        aria-pressed={hora === selecionado.slice(0, 5)} onClick={() => escolher(hora)}>{hora}</button>)}</div>
    </section>)}</div>;
}
