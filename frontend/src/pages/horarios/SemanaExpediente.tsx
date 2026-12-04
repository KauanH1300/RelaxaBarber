import { DIAS_SEMANA } from '../../services/horarios';
import type { DiaHorario } from '../../services/horarios';

export function SemanaExpediente({ dias, editavel, ocupado, alterar }: {
  dias: DiaHorario[]; editavel: boolean; ocupado: boolean; alterar: (dia: DiaHorario) => void;
}) {
  return <table className="expediente-semana"><thead><tr><th>Dia da semana</th><th>Funcionamento</th><th>Abertura</th><th>Fechamento</th></tr></thead><tbody>
    {dias.map((dia) => <tr key={dia.dia_semana}>
      <th scope="row">{DIAS_SEMANA[dia.dia_semana]}</th>
      <td><label className="expediente-switch"><input type="checkbox" role="switch" aria-label={`Aberto em ${DIAS_SEMANA[dia.dia_semana]}`} disabled={!editavel || ocupado} checked={!dia.fechado}
        onChange={(e) => alterar({ ...dia, fechado: !e.target.checked, hora_inicio: '', hora_fim: '' })} />
        <span className="expediente-switch-trilho" aria-hidden="true" />{dia.fechado ? 'Fechado' : 'Aberto'}</label></td>
      <td><input aria-label={`Abertura de ${DIAS_SEMANA[dia.dia_semana]}`} type="time" step="any" required={!dia.fechado} disabled={dia.fechado || !editavel || ocupado}
        value={dia.hora_inicio ?? ''} onChange={e => alterar({ ...dia, hora_inicio: e.target.value })} /></td>
      <td><input aria-label={`Fechamento de ${DIAS_SEMANA[dia.dia_semana]}`} type="time" step="any" required={!dia.fechado} disabled={dia.fechado || !editavel || ocupado}
        value={dia.hora_fim ?? ''} onChange={e => alterar({ ...dia, hora_fim: e.target.value })} /></td>
    </tr>)}
  </tbody></table>;
}
