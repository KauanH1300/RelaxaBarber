import type { ReactNode } from 'react';
import { Icone } from '../../components/Icone';
import type { Filial } from '../../services/filialAtiva';
import type { Funcionario, VinculoFuncionario } from '../../services/funcionarios';
import { linhasComissao } from './ComissoesPerfil';
import { contarServicosAtivos } from './consultasPerfil';
import type { ConsultasPerfil } from './consultasPerfil';
import { CarregandoPerfil } from './CarregandoPerfil';
import './VisaoGeralFuncionario.css';

export function VisaoGeralFuncionario({ funcionario, profissional, filial, filiais, vinculos, pendente, erroVinculos,
  disponivel, consultas, mudarAba, expediente, recuperar, bloqueio }: {
  funcionario: Funcionario; profissional: boolean; filial?: Filial; filiais: Filial[];
  vinculos: Record<string, VinculoFuncionario | null>; pendente: boolean; erroVinculos: boolean;
  disponivel: boolean; consultas: ConsultasPerfil; mudarAba: (aba: 'servicos' | 'comissoes' | 'filiais') => void;
  expediente: () => void; recuperar?: () => void; bloqueio: ReactNode;
}) {
  const ativas = filiais.filter(f => vinculos[f.id]?.ativo);
  const unidades = [...ativas].sort((a, b) => Number(b.id === filial?.id) - Number(a.id === filial?.id));
  const servicos = disponivel && consultas.servicos.dados;
  const contagem = servicos ? contarServicosAtivos(servicos) : undefined;
  const comissoes = disponivel && consultas.comissoes.dados;
  const personalizadas = comissoes
    ? linhasComissao(comissoes.servicos, comissoes.produtos, comissoes.excecoes).filter(linha => linha.regra?.ativo).length : undefined;
  const escopo = filial?.nome;
  const estadoServicos = !disponivel || consultas.servicos.erro ? 'Indisponível' : 'Consultar';
  const estadoComissoes = !disponivel || consultas.comissoes.erro ? 'Indisponível' : 'Consultar';
  const cards = [
    { titulo: 'Serviços que realiza', icone: 'check_circle', valor: contagem?.realiza, estado: estadoServicos, escopo, aba: 'servicos' },
    { titulo: 'Serviços que não realiza', icone: 'close', valor: contagem?.naoRealiza, estado: estadoServicos, escopo, aba: 'servicos' },
    { titulo: 'Filiais vinculadas', icone: 'storefront', valor: !pendente && !erroVinculos ? ativas.length : undefined,
      estado: pendente ? 'Consultando…' : 'Indisponível', escopo: 'Vínculos ativos', aba: 'filiais' },
    { titulo: 'Comissões personalizadas', icone: 'payments', valor: personalizadas, estado: estadoComissoes, escopo, aba: 'comissoes' },
  ] as const;

  return <>
    {profissional && <section className="funcionario-visao-resumo">
      <h3>Resumo profissional</h3>
      <div className="funcionario-comissao-cards funcionario-visao-cards">
        {cards.map(card => <button key={card.titulo} type="button" onClick={() => mudarAba(card.aba)}>
          <span><Icone nome={card.icone} />{card.titulo}</span>
          {card.valor === undefined ? <span className="funcionario-visao-card-estado">{card.estado}</span> : <strong>{card.valor}</strong>}
          {card.escopo && <small>{card.escopo}</small>}
        </button>)}
      </div>
    </section>}
    <section>
      <h3>Informações de contato</h3>
      <dl className="funcionario-perfil-dados funcionario-visao-contato">
        <div><Icone nome="mail" /><div><dt>E-mail</dt><dd>{funcionario.email}</dd></div></div>
        <div><Icone nome="call" /><div><dt>Telefone</dt><dd>{funcionario.telefone || 'Não informado'}</dd></div></div>
      </dl>
    </section>
    <section>
      <h3>Unidades de atuação</h3>
      {unidades.length > 0 && <ul className="filiais-perfil-lista funcionario-visao-unidades" aria-label="Vínculos ativos">
        {unidades.slice(0, 3).map(f => <li key={f.id}>
          <span className="filiais-perfil-icone"><Icone nome="storefront" /></span>
          <div><strong>{f.nome}</strong>{f.id === filial?.id && <small>Filial selecionada</small>}</div>
          <span className="funcionario-situacao" data-ativo="true">Vínculo ativo</span>
        </li>)}
      </ul>}
      {pendente && !unidades.length && <CarregandoPerfil rotulo="Consultando unidades de atuação" />}
      {erroVinculos && <p role="status">A consulta às unidades está incompleta. Confira a aba Filiais.</p>}
      {!pendente && !erroVinculos && !unidades.length && <p>Nenhum vínculo ativo com filiais.</p>}
      {(unidades.length > 3 || erroVinculos) && <button type="button" onClick={() => mudarAba('filiais')}>Ver filiais<Icone nome="chevron_right" /></button>}
    </section>
    {(profissional || recuperar) && <section><h3>Gerenciamento</h3>
      {(disponivel || recuperar) && <div className="funcionario-perfil-acoes funcionario-visao-acoes">
        {disponivel && <button type="button" onClick={expediente}><Icone nome="schedule" />
          <span><strong>Jornada de trabalho</strong><small>Consulte e gerencie os horários na filial.</small></span><Icone nome="chevron_right" />
        </button>}
        {recuperar && <button type="button" onClick={recuperar}><Icone nome="lock" />
          <span><strong>Recuperar acesso</strong><small>Redefina a senha de acesso ao sistema.</small></span><Icone nome="chevron_right" />
        </button>}
      </div>}
      {profissional && !disponivel && <><h4>Jornada de trabalho</h4>{bloqueio}</>}
    </section>}
  </>;
}
