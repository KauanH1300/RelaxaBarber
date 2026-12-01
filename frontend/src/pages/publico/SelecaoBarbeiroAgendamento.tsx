import type { ProfissionalPublico } from '../../services/agendamentoPublico';
import { SimboloAgendamento } from './EstruturaAgendamento';
import './selecaoBarbeiroAgendamento.css';

export const qualquerBarbeiro = 'Qualquer barbeiro';

export function SelecaoBarbeiroAgendamento({ equipe, escolhido, selecionar }: {
  equipe: { itens: ProfissionalPublico[]; erro?: string } | null;
  escolhido: string;
  selecionar: (id: string) => void;
}) {
  if (!equipe) return <p role="status">Consultando profissionais…</p>;
  if (equipe.erro) return <p role="alert">{equipe.erro}</p>;
  if (!equipe.itens.length) return <p>Nenhum profissional habilitado disponível para os serviços selecionados.</p>;

  return <fieldset className="agendar-barbeiros">
    <legend className="publico-sr">Seleção do barbeiro</legend>
    <OpcaoBarbeiro id="qualquer" nome={qualquerBarbeiro} ativo={escolhido === 'qualquer'} selecionar={selecionar} />
    <h2>Barbeiros disponíveis</h2>
    <div className="agendar-barbeiros-lista">
      {equipe.itens.map(({ id, nome }) => <OpcaoBarbeiro key={id} id={id} nome={nome}
        ativo={escolhido === id} selecionar={selecionar} />)}
    </div>
  </fieldset>;
}

function OpcaoBarbeiro({ id, nome, ativo, selecionar }: {
  id: string;
  nome: string;
  ativo: boolean;
  selecionar: (id: string) => void;
}) {
  const semPreferencia = id === 'qualquer';
  return <label className={`agendar-barbeiro${semPreferencia ? ' agendar-barbeiro-qualquer' : ''}`}>
    <input type="radio" name="barbeiro" aria-label={nome} checked={ativo} onChange={() => selecionar(id)} />
    <span className="agendar-barbeiro-retrato"><SimboloAgendamento nome={semPreferencia ? 'group' : 'person'} /></span>
    <span className="agendar-barbeiro-nome">
      <strong>{nome}</strong>
      {semPreferencia && <small>Sem preferência de profissional.</small>}
    </span>
    <span className="agendar-barbeiro-estado" aria-hidden="true">
      {ativo && <SimboloAgendamento nome="check" />}
    </span>
  </label>;
}
