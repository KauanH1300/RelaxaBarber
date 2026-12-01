import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from '../../components/Icone';
import { MarcaEstabelecimento } from '../../components/MarcaEstabelecimento';
import { estabelecimento } from '../../config/identidade';
import type { FilialPublica } from '../../services/agendamentoPublico';
import type { Servico } from '../../services/servico';
import { precoPublico } from './useCatalogoPublico';
import './estruturaAgendamento.css';

const passos = [
  { nome: 'Serviços', icone: 'content_cut' },
  { nome: 'Barbeiro', icone: 'person' },
  { nome: 'Data e hora', icone: 'calendar_today' },
  { nome: 'Identificação', icone: 'badge' },
  { nome: 'Confirmação', icone: 'check_circle' },
];

export function SimboloAgendamento({ nome }: { nome: string }) {
  return <span className="agendar-icone"><Icone nome={nome} /></span>;
}

export function CabecalhoAgendamento() {
  return <header className="agendar-cabecalho">
    <div className="agendar-largura">
      <Link to="/" aria-label={`${estabelecimento.nome} · Início`}><MarcaEstabelecimento /></Link>
      <nav aria-label="Navegação do agendamento">
        <Link to="/"><SimboloAgendamento nome="arrow_back" /><span>Voltar ao início</span></Link>
        <a href="/#localizacao">Ajuda</a>
        <Link to="/cliente/entrar" className="agendar-conta" aria-label="Minha conta" title="Minha conta">
          <SimboloAgendamento nome="person" />
        </Link>
      </nav>
    </div>
  </header>;
}

export function IndicadorAgendamento({ etapa, maximo, bloqueado, navegar, finalizado = false }: {
  etapa: number;
  maximo: number;
  bloqueado: boolean;
  navegar: (indice: number) => void;
  finalizado?: boolean;
}) {
  return <div className="agendar-indicador">
    <ol aria-label="Etapas do agendamento">
      {passos.map(({ nome, icone }, indice) => {
        const concluida = finalizado || indice < etapa;
        const atual = !finalizado && indice === etapa;
        return <li key={nome} data-estado={atual ? 'atual' : concluida ? 'concluida' : 'pendente'}>
          <button type="button" aria-current={atual ? 'step' : undefined}
            aria-label={`${indice + 1}. ${nome}${concluida ? ', concluída' : ''}`}
            disabled={bloqueado || indice > maximo} onClick={() => navegar(indice)}>
            <span className="agendar-passo-icone"><SimboloAgendamento nome={concluida ? 'check' : icone} /></span>
            <span className="agendar-passo-nome"><span>{indice + 1}. </span>{nome}</span>
          </button>
        </li>;
      })}
    </ol>
  </div>;
}

export function RodapeAgendamento() {
  return <footer className="agendar-rodape">
    <div className="agendar-largura"><span>{estabelecimento.nome}</span><a href="/#localizacao">Suporte</a></div>
  </footer>;
}

export function EstruturaAgendamento({ etapa, maximo, bloqueado, navegar, titulo, descricao, resumo, barra, children }: {
  etapa: number;
  maximo: number;
  bloqueado: boolean;
  navegar: (indice: number) => void;
  titulo: string;
  descricao: string;
  resumo?: ReactNode;
  barra?: ReactNode;
  children: ReactNode;
}) {
  return <div className="publico agendar-fluxo">
    <CabecalhoAgendamento />
    <IndicadorAgendamento etapa={etapa} maximo={maximo} bloqueado={bloqueado} navegar={navegar} />
    <main className="agendar-largura agendar-conteudo">
      <h1>{titulo}</h1>
      <p className="agendar-descricao">{descricao}</p>
      <div className={resumo ? 'agendar-colunas' : undefined}>
        <div className="agendar-principal">{children}</div>
        {resumo}
      </div>
    </main>
    <RodapeAgendamento />
    {barra}
  </div>;
}

export function ResumoAgendamento({ unidade, servicos, duracao, total, avancar, podeAvancar, remover, profissional, horario, rotuloAvanco, voltar, rotuloVoltar = 'Voltar aos serviços', voltarBloqueado }: {
  unidade?: FilialPublica;
  servicos: Servico[];
  duracao: number;
  total: number;
  avancar: () => void;
  podeAvancar: boolean;
  remover?: (id: string) => void;
  profissional?: string;
  horario?: string;
  rotuloAvanco?: string;
  voltar?: () => void;
  rotuloVoltar?: string;
  voltarBloqueado?: boolean;
}) {
  return <aside className="agendar-resumo" aria-labelledby="agendar-resumo-titulo">
    <h2 id="agendar-resumo-titulo">Seu agendamento</h2>
    <p className="agendar-resumo-unidade">{unidade?.nome ?? 'Nenhuma unidade selecionada'}</p>
    <h3>Serviços selecionados ({servicos.length})</h3>
    {servicos.length ? <ul className="agendar-resumo-itens">
      {servicos.map(servico => <li key={servico.id}>
        <div><strong>{servico.nome}</strong><small>{servico.tempo_estimado} min</small></div>
        <div><strong>{precoPublico(servico.preco)}</strong>{remover && <button type="button"
          aria-label={`Remover ${servico.nome}`} onClick={() => remover(servico.id)}>Remover</button>}</div>
      </li>)}
    </ul> : <p className="agendar-resumo-vazio">Selecione um ou mais serviços.</p>}
    <dl className="agendar-resumo-totais">
      {profissional !== undefined && <div><dt>Barbeiro</dt><dd>{profissional || 'A escolher'}</dd></div>}
      {horario !== undefined && <div className="agendar-resumo-horario"><dt>Horário selecionado</dt><dd>{horario || 'A escolher'}</dd></div>}
      <div><dt>Duração estimada</dt><dd>{duracao} min</dd></div>
      <div className="agendar-resumo-total"><dt>Total</dt><dd>{precoPublico(total)}</dd></div>
    </dl>
    <div className="agendar-avanco-desktop">
      <AvancoAgendamento avancar={avancar} podeAvancar={podeAvancar} rotulo={rotuloAvanco} />
    </div>
    {voltar && <button type="button" className="agendar-voltar" disabled={voltarBloqueado}
      onClick={voltar}>{rotuloVoltar}</button>}
  </aside>;
}

function AvancoAgendamento({ avancar, podeAvancar, rotulo = 'Escolher barbeiro' }: {
  avancar: () => void;
  podeAvancar: boolean;
  rotulo?: string;
}) {
  return <button type="button" className="publico-botao agendar-avancar" disabled={!podeAvancar}
    onClick={avancar}>{rotulo}</button>;
}

export function BarraAgendamento({ total, avancar, podeAvancar, rotuloAvanco }: {
  total: number;
  avancar: () => void;
  podeAvancar: boolean;
  rotuloAvanco?: string;
}) {
  return <div className="agendar-barra">
    <p>Total <strong>{precoPublico(total)}</strong></p>
    <AvancoAgendamento avancar={avancar} podeAvancar={podeAvancar} rotulo={rotuloAvanco} />
  </div>;
}
