import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Icone } from '../../components/Icone';
import { diaUTC, formatarDataAgendamento } from '../publico/datasAgendamento';
import './seletoresReagendamento.css';

function Seletor({ rotulo, valor, icone, desabilitado, children }: {
  rotulo: string;
  valor: string;
  icone?: string;
  desabilitado: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [acima, setAcima] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const visivel = aberto && !desabilitado;

  useEffect(() => {
    if (!visivel) return;
    raiz.current?.querySelector<HTMLElement>('[data-foco-inicial]')?.focus({ preventScroll: true });
    function clicarFora(evento: PointerEvent) {
      if (evento.target instanceof Node && !raiz.current?.contains(evento.target)) setAberto(false);
    }
    document.addEventListener('pointerdown', clicarFora);
    return () => document.removeEventListener('pointerdown', clicarFora);
  }, [visivel]);

  function fechar() {
    setAberto(false);
    botao.current?.focus({ preventScroll: true });
  }

  return <div ref={raiz} className="agenda-seletor" onKeyDown={evento => {
    if (evento.key === 'Escape' && visivel) {
      evento.stopPropagation();
      fechar();
    }
  }} onBlur={evento => {
    if (evento.relatedTarget && !evento.currentTarget.contains(evento.relatedTarget)) setAberto(false);
  }}>
    <span id={id + '-rotulo'}>{rotulo}</span>
    <div className="agenda-seletor-ancora">
      <button ref={botao} type="button" className="agenda-seletor-controle" disabled={desabilitado}
        aria-labelledby={id + '-rotulo ' + id + '-valor'} aria-expanded={visivel}
        aria-controls={visivel ? id + '-painel' : undefined} onClick={evento => {
          if (!visivel) {
            const limites = evento.currentTarget.getBoundingClientRect();
            setAcima(window.innerHeight - limites.bottom < 310 && limites.top > 310);
          }
          setAberto(!visivel);
        }}>
        {icone && <Icone nome={icone} />}
        <span id={id + '-valor'}>{valor}</span>
        <span className="agenda-seletor-seta"><Icone nome="chevron_right" /></span>
      </button>
      {visivel && <div className="agenda-seletor-painel" id={id + '-painel'} data-acima={acima || undefined}
        onClick={evento => {
          if (evento.target instanceof Element && evento.target.closest('[data-fechar-seletor]')) fechar();
        }}>
        {children}
      </div>}
    </div>
  </div>;
}

export function SeletorProfissionalReagendamento({ selecionado, profissionais, desabilitado, alterar }: {
  selecionado: string;
  profissionais: { id: string; nome: string }[];
  desabilitado: boolean;
  alterar: (id: string) => void;
}) {
  const opcoes = [{ id: 'qualquer', nome: 'Qualquer barbeiro disponível' }, ...profissionais];
  return <SeletorOpcoes rotulo="Profissional" selecionado={selecionado} opcoes={opcoes}
    icone="person" desabilitado={desabilitado} alterar={alterar} />;
}

export function SeletorOpcoes({ rotulo, selecionado, opcoes, icone, desabilitado = false, alterar }: {
  rotulo: string;
  selecionado?: string;
  opcoes: { id: string; nome: string }[];
  icone?: string;
  desabilitado?: boolean;
  alterar: (id: string) => void;
}) {
  const atual = opcoes.find(opcao => opcao.id === selecionado) ?? opcoes[0];
  return <Seletor rotulo={rotulo} valor={atual?.nome ?? 'Selecione uma opção'}
    icone={icone} desabilitado={desabilitado}>
    <div className="agenda-profissionais-opcoes" role="group" aria-label={rotulo} onKeyDown={evento => {
      if (evento.key !== 'ArrowDown' && evento.key !== 'ArrowUp') return;
      evento.preventDefault();
      const botoes = [...evento.currentTarget.querySelectorAll('button')];
      const atual = botoes.findIndex(botao => botao === document.activeElement);
      const destino = atual + (evento.key === 'ArrowDown' ? 1 : -1);
      botoes[Math.max(0, Math.min(botoes.length - 1, destino))]?.focus();
    }}>
      {opcoes.map(opcao => <button key={opcao.id} type="button" aria-pressed={opcao.id === atual?.id} data-fechar-seletor
        data-foco-inicial={opcao.id === atual?.id ? '' : undefined}
        onClick={() => { if (opcao.id !== selecionado) alterar(opcao.id); }}>
        <span>{opcao.nome}</span>{opcao.id === atual?.id && <Icone nome="check" />}
      </button>)}
    </div>
  </Seletor>;
}

const formatoMes = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const formatoCurto = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });
const diasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const deslocamentos: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const ultimoDia = '9999-12-31';

function mesDe(data: string) {
  const dia = diaUTC(data);
  return dia.getUTCFullYear() * 12 + dia.getUTCMonth();
}

function dataDoMes(mes: number, dia = 1) {
  return new Date(Date.UTC(Math.floor(mes / 12), mes % 12, dia));
}

function Calendario({ valor, minimo, alterar }: { valor: string; minimo: string; alterar: (data: string) => void }) {
  const inicial = valor && valor >= minimo ? valor : minimo;
  const [mes, setMes] = useState(() => mesDe(inicial));
  const [foco, setFoco] = useState(inicial);
  const grade = useRef<HTMLDivElement>(null);
  const focarDia = useRef(false);
  const primeiro = dataDoMes(mes);
  const quantidade = dataDoMes(mes + 1, 0).getUTCDate();
  const dias = Array.from({ length: quantidade }, (_, i) => dataDoMes(mes, i + 1).toISOString().slice(0, 10));

  useEffect(() => {
    if (!focarDia.current) return;
    focarDia.current = false;
    grade.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  }, [foco, mes]);

  function mostrarMes(destino: number) {
    setMes(destino);
    setFoco(destino === mesDe(minimo) ? minimo : dataDoMes(destino).toISOString().slice(0, 10));
  }

  function aoPressionar(evento: KeyboardEvent<HTMLButtonElement>, data: string) {
    const passo = deslocamentos[evento.key];
    if (passo === undefined) return;
    evento.preventDefault();
    const dia = diaUTC(data);
    dia.setUTCDate(dia.getUTCDate() + passo);
    const destino = dia.getUTCFullYear() > 9999 ? ultimoDia : dia.toISOString().slice(0, 10);
    const valido = destino < minimo ? minimo : destino;
    if (valido === data) return;
    focarDia.current = true;
    setMes(mesDe(valido));
    setFoco(valido);
  }

  return <div className="agenda-calendario">
    <div className="agenda-calendario-topo">
      <button type="button" aria-label="Mês anterior" disabled={mes <= mesDe(minimo)} onClick={() => mostrarMes(mes - 1)}><Icone nome="chevron_left" /></button>
      <strong aria-live="polite">{formatoMes.format(primeiro)}</strong>
      <button type="button" aria-label="Próximo mês" disabled={mes >= mesDe(ultimoDia)} onClick={() => mostrarMes(mes + 1)}><Icone nome="chevron_right" /></button>
    </div>
    <div className="agenda-calendario-grade" ref={grade} role="group" aria-label="Dias do mês. Use as setas para navegar.">
      {diasSemana.map(dia => <span key={dia} aria-hidden="true">{dia}</span>)}
      {Array.from({ length: primeiro.getUTCDay() }, (_, i) => <span key={i} aria-hidden="true" />)}
      {dias.map(dia => <button key={dia} type="button" disabled={dia < minimo} tabIndex={dia === foco ? 0 : -1} data-fechar-seletor
        data-foco-inicial={dia === inicial ? '' : undefined} aria-current={dia === minimo ? 'date' : undefined}
        aria-pressed={dia === valor} aria-label={formatarDataAgendamento(dia)}
        onFocus={() => setFoco(dia)} onKeyDown={evento => aoPressionar(evento, dia)} onClick={() => alterar(dia)}>
        {Number(dia.slice(-2))}
      </button>)}
    </div>
    <div className="agenda-calendario-acoes">
      <button type="button" disabled={!valor} data-fechar-seletor onClick={() => alterar('')}>Limpar</button>
      <button type="button" data-fechar-seletor onClick={() => alterar(minimo)}>Hoje</button>
    </div>
  </div>;
}

export function SeletorDataReagendamento({ valor, minimo, desabilitado, alterar }: {
  valor: string;
  minimo: string;
  desabilitado: boolean;
  alterar: (data: string) => void;
}) {
  return <Seletor rotulo="Nova data" valor={valor ? formatoCurto.format(diaUTC(valor)) : 'Escolher data'}
    icone="calendar_today" desabilitado={desabilitado}>
    <Calendario valor={valor} minimo={minimo} alterar={data => { if (data !== valor) alterar(data); }} />
  </Seletor>;
}
