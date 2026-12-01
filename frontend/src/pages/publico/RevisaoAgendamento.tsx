import type { ReactNode } from 'react';
import type { FilialPublica } from '../../services/agendamentoPublico';
import type { PerfilCliente } from '../../services/portalCliente';
import type { Servico } from '../../services/servico';
import { SimboloAgendamento } from './EstruturaAgendamento';
import { precoPublico } from './useCatalogoPublico';
import './revisaoAgendamento.css';

function CardRevisao({ titulo, tituloComo: Titulo = 'h3', icone, acao, editar, bloqueado, children }: {
  titulo: string;
  tituloComo?: 'h2' | 'h3';
  icone: string;
  acao: string;
  editar: () => void;
  bloqueado: boolean;
  children: ReactNode;
}) {
  return <section className="agendar-revisao-card">
    <div className="agendar-revisao-card-cabecalho">
      <Titulo><SimboloAgendamento nome={icone} />{titulo}</Titulo>
      <button type="button" disabled={bloqueado} onClick={editar}>{acao}</button>
    </div>
    {children}
  </section>;
}

export function RevisaoAgendamento({ cliente, unidade, servicos, profissional, data, hora, navegar, bloqueado }: {
  cliente: PerfilCliente | null;
  unidade?: FilialPublica;
  servicos: Servico[];
  profissional?: string;
  data: string;
  hora: string;
  navegar: (etapa: number) => void;
  bloqueado: boolean;
}) {
  return <div className="agendar-revisao">
    {cliente && <div className="agendar-revisao-cliente">
      <CardRevisao titulo="Dados do cliente" tituloComo="h2" icone="person" acao="Alterar dados" editar={() => navegar(3)} bloqueado={bloqueado}>
        <dl>
          <div><dt>Nome</dt><dd>{cliente.nome}</dd></div>
          <div><dt>E-mail</dt><dd>{cliente.email}</dd></div>
          <div><dt>Telefone</dt><dd>{cliente.telefone}</dd></div>
        </dl>
      </CardRevisao>
    </div>}
    <section className="agendar-revisao-detalhes" aria-labelledby="agendar-revisao-detalhes">
      <h2 id="agendar-revisao-detalhes">Detalhes do agendamento</h2>
      <div className="agendar-revisao-grade">
        <CardRevisao titulo="Serviços" icone="content_cut" acao="Alterar serviços" editar={() => navegar(0)} bloqueado={bloqueado}>
          <ul className="agendar-revisao-servicos">{servicos.map(servico => <li key={servico.id}>
            <strong>{servico.nome}</strong>
            <span>{servico.tempo_estimado} min · {precoPublico(servico.preco)}</span>
          </li>)}</ul>
        </CardRevisao>
        <CardRevisao titulo="Barbeiro" icone="person" acao="Alterar barbeiro" editar={() => navegar(1)} bloqueado={bloqueado}>
          <p>{profissional ?? 'Profissional indisponível'}</p>
        </CardRevisao>
        <CardRevisao titulo="Data e horário" icone="calendar_today" acao="Alterar data e horário" editar={() => navegar(2)} bloqueado={bloqueado}>
          <p>{data} às <strong>{hora}</strong></p>
        </CardRevisao>
        <CardRevisao titulo="Unidade" icone="location_on" acao="Alterar unidade" editar={() => navegar(0)} bloqueado={bloqueado}>
          <p>{unidade?.nome ?? 'Unidade indisponível'}</p>
          {unidade?.endereco && <small>{unidade.endereco}</small>}
        </CardRevisao>
      </div>
    </section>
  </div>;
}
