import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Icone } from '../../components/Icone';
import { dataLocal } from '../../services/agenda';
import { SeletorDataReagendamento, SeletorOpcoes } from '../portal/SeletoresReagendamento';
import { DIAS_SEMANA, type DiaHorario, type SemanaHorario } from '../../services/horarios';
import { folga, formatarDataJornada, formatarHoraJornada, resumoDia, type DiaJornada, type ExcecaoJornada } from './dadosJornada';

function CampoHora({ label, hora, alterar }: { label: string; hora: string | null; alterar: (hora: string) => void }) {
  return <label><span>{label}</span>
    <input className="jornada-campo-hora" required type="text" placeholder="HH:MM" autoComplete="off"
      pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9](?:[.][0-9]{1,6})?)?"
      title="Digite o horário no formato HH:MM" value={hora ?? ''} onChange={e => alterar(e.target.value)} />
  </label>;
}

function AcoesDia({ nome, bloqueado, podeAdicionarPeriodo, adicionarIntervalo, adicionarPeriodo }: {
  nome: string; bloqueado: boolean; podeAdicionarPeriodo: boolean; adicionarIntervalo: () => void; adicionarPeriodo: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  const botao = useRef<HTMLButtonElement>(null);
  const opcoes = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = opcoes.current;
    const limite = menu?.closest('.jornada-conteudo')?.getBoundingClientRect();
    const ancora = botao.current?.getBoundingClientRect();
    if (!aberto || !menu || !limite || !ancora) return;
    const abaixo = limite.bottom - ancora.bottom;
    const acima = ancora.top - limite.top;
    const altura = menu.offsetHeight + 4;
    menu.dataset.acima = String(abaixo < altura && acima > abaixo);
    if (Math.max(acima, abaixo) < altura) menu.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [aberto]);
  function fechar() {
    setAberto(false);
    botao.current?.focus();
  }
  return <div className="jornada-adicionar" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setAberto(false);
  }} onKeyDown={e => {
    if (aberto && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(); }
  }}>
    <button ref={botao} type="button" className="jornada-secundario jornada-icone"
      aria-label={'Adicionar horário em ' + nome} title="Adicionar horário" aria-expanded={aberto} aria-controls={aberto ? id : undefined}
      disabled={bloqueado} onClick={() => setAberto(!aberto)}><Icone nome="add" /></button>
    {aberto && <div ref={opcoes} className="jornada-adicionar-opcoes" id={id} role="group" aria-label="Opções de horário">
      <button type="button" className="jornada-secundario" onClick={() => { adicionarIntervalo(); fechar(); }}>Adicionar intervalo</button>
      <button type="button" className="jornada-secundario" disabled={!podeAdicionarPeriodo} onClick={() => { adicionarPeriodo(); fechar(); }}>Adicionar período</button>
    </div>}
  </div>;
}

function EditorDia({ dia, alterar, excecao = false }: { dia: DiaJornada; alterar: (dia: DiaJornada) => void; excecao?: boolean }) {
  const intervaloVazio: DiaHorario = { dia_semana: dia.dia_semana, fechado: false, hora_inicio: '', hora_fim: '' };
  const ultimo = dia.intervalos.at(-1);
  const completo = !!dia.hora_inicio && !!dia.hora_fim && dia.intervalos.every(i => i.hora_inicio && i.hora_fim);
  const limite = dia.intervalos.length >= 12;
  function alterarIntervalo(n: number, valores: Partial<DiaHorario>) {
    alterar({ ...dia, intervalos: dia.intervalos.map((i, k) => k === n ? { ...i, ...valores } : i) });
  }
  function adicionarIntervalo() {
    alterar({ ...dia, intervalos: [...dia.intervalos, intervaloVazio] });
  }
  function adicionarPeriodo() {
    alterar({ ...dia, hora_fim: '', intervalos: [...dia.intervalos, { ...intervaloVazio, hora_inicio: dia.hora_fim }] });
  }
  const situacao = <div className="jornada-situacao">
    <SeletorOpcoes compacto painelFixo larguraPainel={excecao ? 180 : 112} rotulo="Situação" selecionado={dia.fechado ? 'folga' : 'trabalha'}
      opcoes={[{ id: 'trabalha', nome: excecao ? 'Horário personalizado' : 'Trabalha' }, { id: 'folga', nome: 'Folga' }]}
      alterar={valor => alterar(valor === 'folga' ? folga(dia.dia_semana)
        : { ...dia, fechado: false, hora_inicio: '08:00', hora_fim: '18:00' })} />
  </div>;
  const horario = <div className={excecao ? 'jornada-par' : 'jornada-par jornada-horario-principal'}>
    <CampoHora label="Início" hora={dia.hora_inicio} alterar={hora_inicio => alterar({ ...dia, hora_inicio })} />
    <CampoHora label="Fim" hora={dia.hora_fim} alterar={hora_fim => alterar({ ...dia, hora_fim })} />
  </div>;
  const intervalos = dia.intervalos.map((i, n) => <div className="jornada-intervalo" key={n}>
    <div className="jornada-par">
      <CampoHora label={'Início do intervalo ' + (n + 1)} hora={i.hora_inicio} alterar={hora_inicio => alterarIntervalo(n, { hora_inicio })} />
      <CampoHora label={'Fim do intervalo ' + (n + 1)} hora={i.hora_fim} alterar={hora_fim => alterarIntervalo(n, { hora_fim })} />
    </div>
    <button className="jornada-secundario jornada-icone" type="button" aria-label={'Remover intervalo ' + (n + 1)}
      title="Remover intervalo" onClick={() => alterar({ ...dia, intervalos: dia.intervalos.filter((_, k) => k !== n) })}><Icone nome="close" /></button>
  </div>);
  const removerUltimo = ultimo?.hora_inicio && <button type="button" className="jornada-secundario"
    onClick={() => alterar({ ...dia, hora_fim: ultimo.hora_inicio, intervalos: dia.intervalos.slice(0, -1) })}>Remover último período</button>;
  if (dia.fechado) return <>{situacao}<span className="jornada-sem-atendimento">Sem atendimento</span></>;
  if (excecao) return <>{situacao}<div className="jornada-horarios">
    {horario}{intervalos}
    <div className="jornada-controles-dia">
      <button type="button" className="jornada-secundario" disabled={limite} onClick={adicionarIntervalo}>Adicionar intervalo</button>
      <button type="button" className="jornada-secundario" disabled={!completo || limite} onClick={adicionarPeriodo}>Adicionar período</button>
      {removerUltimo}
    </div>
  </div></>;
  return <>{situacao}{horario}
    <AcoesDia nome={DIAS_SEMANA[dia.dia_semana]} bloqueado={limite} podeAdicionarPeriodo={completo}
      adicionarIntervalo={adicionarIntervalo} adicionarPeriodo={adicionarPeriodo} />
    {intervalos.length > 0 && <div className="jornada-horarios jornada-detalhes-dia">
      {intervalos}
      <div className="jornada-controles-dia">{removerUltimo}</div>
    </div>}
  </>;
}

export function ExpedienteHerdado({ expediente }: { expediente: SemanaHorario }) {
  const grupos: { primeiro: DiaHorario; ultimo: number }[] = [];
  for (const dia of [...expediente.dias].sort((a, b) => a.dia_semana - b.dia_semana)) {
    const anterior = grupos.at(-1);
    if (anterior && anterior.ultimo + 1 === dia.dia_semana && anterior.primeiro.fechado === dia.fechado &&
      anterior.primeiro.hora_inicio === dia.hora_inicio && anterior.primeiro.hora_fim === dia.hora_fim) {
      anterior.ultimo = dia.dia_semana;
    } else grupos.push({ primeiro: dia, ultimo: dia.dia_semana });
  }
  return <section className="jornada-secao jornada-expediente">
    <h3>Horários da filial</h3>
    {expediente.configurado ? <>
      <div className="jornada-semana">
        <table aria-label="Expediente da filial">
          <thead><tr><th scope="col">Dia</th><th scope="col">Atendimento</th></tr></thead>
          <tbody>{grupos.map(({ primeiro, ultimo }) => <tr key={primeiro.dia_semana}>
            <th scope="row">{DIAS_SEMANA[primeiro.dia_semana]}{ultimo !== primeiro.dia_semana && ' a ' + DIAS_SEMANA[ultimo].toLocaleLowerCase('pt-BR')}</th>
            <td>{primeiro.fechado ? 'Fechado' : formatarHoraJornada(primeiro.hora_inicio) + '–' + formatarHoraJornada(primeiro.hora_fim)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p>O expediente da filial informa um período por dia. Intervalos podem ser definidos na jornada personalizada.</p>
    </> : <p>A filial ainda não tem expediente cadastrado.</p>}
  </section>;
}

export function SemanaJornada({ dias, alterar, repetir }: { dias: DiaJornada[]; alterar: (dia: DiaJornada) => void; repetir: () => void }) {
  return <section className="jornada-secao">
    <div className="jornada-secao-topo">
      <h3>Semana de trabalho</h3>
      <button type="button" className="jornada-secundario" onClick={repetir}><Icone nome="copy" />Repetir segunda nos dias úteis</button>
    </div>
    <div className="jornada-semana jornada-semana-editavel">
      <div className="jornada-dia jornada-semana-colunas" aria-hidden="true"><span>Dia</span><span>Situação</span><span>Início</span><span>Fim</span></div>
      {dias.map(dia => <div key={dia.dia_semana} className="jornada-dia" role="group" aria-label={DIAS_SEMANA[dia.dia_semana]}>
        <strong>{DIAS_SEMANA[dia.dia_semana]}</strong><EditorDia dia={dia} alterar={alterar} />
      </div>)}
    </div>
  </section>;
}

export function ExcecoesJornada({ excecoes, aberta, abrir, alterar, remover, adicionando, comecar, cancelar, data, setData, adicionar }: {
  excecoes: ExcecaoJornada[]; aberta: string | null; abrir: (data: string | null) => void;
  alterar: (dia: ExcecaoJornada) => void; remover: (data: string) => void; adicionando: boolean;
  comecar: () => void; cancelar: () => void; data: string; setData: (data: string) => void; adicionar: () => void;
}) {
  const repetida = excecoes.some(e => e.data === data);
  return <section className="jornada-secao jornada-excecoes">
    <div className="jornada-secao-topo"><h3>Exceções por data</h3>
      <button type="button" className="jornada-secundario" disabled={adicionando || excecoes.length >= 366} onClick={comecar}><Icone nome="add" />Adicionar exceção</button>
    </div>
    <p>Uma exceção substitui a jornada daquele dia. A semana e as exceções são salvas juntas.</p>
    {adicionando && <div className="jornada-nova-excecao">
      <div className="jornada-calendario-data"><SeletorDataReagendamento rotulo="Data da exceção" valor={data}
        minimo="0001-01-01" hoje={dataLocal(new Date())} escolherAno painelFixo alterar={setData} /></div>
      <div><button type="button" className="jornada-secundario" onClick={cancelar}>Cancelar exceção</button>
        <button type="button" className="jornada-secundario" disabled={!data || repetida} onClick={adicionar}>Confirmar data</button></div>
      {repetida && <p role="alert">Já existe uma exceção para esta data.</p>}
    </div>}
    {excecoes.length ? <ul className="jornada-excecoes-lista">
      {[...excecoes].sort((a, b) => a.data.localeCompare(b.data)).map(dia => <li key={dia.data}>
        <div className="jornada-excecao-linha">
          <button className="jornada-excecao-abrir" type="button" aria-expanded={aberta === dia.data} onClick={() => abrir(aberta === dia.data ? null : dia.data)}>
            <Icone nome="calendar_today" /><span><strong>{formatarDataJornada(dia.data)}</strong><small>{dia.fechado ? 'Folga' : 'Horário personalizado'} · {resumoDia(dia)}</small></span><Icone nome="chevron_right" />
          </button>
          <button type="button" className="jornada-secundario jornada-icone" aria-label={'Remover exceção de ' + formatarDataJornada(dia.data)} onClick={() => remover(dia.data)}><Icone nome="close" /></button>
        </div>
        {aberta === dia.data && <div className="jornada-editor-excecao" role="group" aria-label={'Exceção de ' + formatarDataJornada(dia.data)}>
          <EditorDia dia={dia} alterar={valores => alterar({ ...valores, data: dia.data })} excecao />
        </div>}
      </li>)}
    </ul> : <div className="jornada-vazia"><Icone nome="calendar_today" /><span>Nenhuma exceção por data.</span></div>}
  </section>;
}
