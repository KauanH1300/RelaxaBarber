import { SeletorOpcoes } from '../portal/SeletoresReagendamento';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import axios from 'axios';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import { mensagemErro, escritaIncerta } from '../../services/erros';
import { chaveBloqueios, conferirBloqueio, enviarBloqueio, lerEstadoBloqueio, listarBloqueios } from '../../services/bloqueiosAgenda';
import type { Bloqueio, EstadoBloqueio, RascunhoBloqueio } from '../../services/bloqueiosAgenda';
import { Icone } from '../../components/Icone';
import { minutoAgenda } from '../../services/agenda';
import { formatarDataAgendamento } from '../publico/datasAgendamento';
import './CancelamentoAgendamento.css';
import './BloqueiosAgenda.css';

interface Props {
  data: string;
  filialId: string;
  profissionais: { id: string; nome: string }[];
  usuario: { id: string; perfil: string };
  formulario: boolean;
  onFechar: () => void;
  bloqueioSelecionado?: string;
  onFecharDetalhe: () => void;
  onLista: (data: string, itens: Bloqueio[]) => void;
  atualizacao: number;
}

const vazio: EstadoBloqueio = {
  rascunho: { barbeiro_id: '', hora_inicio: '', hora_fim: '', motivo: '' }, operacao: null,
};

function DialogoBloqueio({ titulo, subtitulo, ocupado, fechar, aviso, children }: {
  titulo: string; subtitulo: string; ocupado: boolean; fechar: () => void; aviso: ReactNode; children: ReactNode;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const subtituloId = useId();
  useEffect(() => {
    const modal = dialogo.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);

  return <dialog ref={dialogo} className="agenda-cancelamento-dialogo agenda-bloqueio-dialogo"
    aria-labelledby={tituloId} aria-describedby={subtituloId} onCancel={e => {
      e.preventDefault();
      if (!ocupado) fechar();
    }}>
    <header className="agenda-cancelamento-cabecalho">
      <span className="agenda-cancelamento-icone"><Icone nome="lock" /></span>
      <div><h2 id={tituloId}>{titulo}</h2><p id={subtituloId}>{subtitulo}</p></div>
      <button type="button" aria-label="Fechar modal" disabled={ocupado} onClick={fechar}><Icone nome="close" /></button>
    </header>
    {aviso}
    {children}
  </dialog>;
}

function DataBloqueio({ data }: { data: string }) {
  return <div className="agenda-bloqueio-data">
    <Icone nome="calendar_today" />
    <div><span>Data do bloqueio</span><time dateTime={data}>{formatarDataAgendamento(data)}</time></div>
  </div>;
}

const horarioCompleto = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function ParteHorario({ rotulo, valor, placeholder, alterar }: {
  rotulo: string; valor: string; placeholder: string; alterar: (valor: string) => void;
}) {
  return <input type="text" inputMode="numeric" aria-label={rotulo} placeholder={placeholder}
      value={valor} maxLength={2}
      onChange={e => alterar(e.target.value.replace(/\D/g, '').slice(0, 2))}
      onBlur={e => {
        if (e.target.value.length === 1) alterar(e.target.value.padStart(2, '0'));
      }} />;
}

function HorarioBloqueio({ rotulo, valor, alterar }: {
  rotulo: string; valor: string; alterar: (valor: string) => void;
}) {
  const [hora = '', minuto = ''] = valor.split(':');
  return <div className="agenda-bloqueio-horario" role="group" aria-label={rotulo}>
    <span>{rotulo}</span>
    <div className="agenda-bloqueio-tempo">
      <ParteHorario rotulo={`Hora do ${rotulo.toLowerCase()}`} valor={hora} placeholder="HH"
        alterar={h => alterar(`${h}:${minuto}`)} />
      <span aria-hidden="true">:</span>
      <ParteHorario rotulo={`Minuto do ${rotulo.toLowerCase()}`} valor={minuto} placeholder="MM"
        alterar={m => alterar(`${hora}:${m}`)} />
    </div>
  </div>;
}

export function BloqueiosAgenda({ data, filialId, profissionais, usuario, formulario, onFechar, bloqueioSelecionado, onFecharDetalhe, onLista, atualizacao }: Props) {
  const chave = chaveBloqueios(usuario.id, filialId, data);
  const [inicial] = useState(() => {
    try { return { estado: lerEstadoBloqueio(chave, vazio), erro: '' }; }
    catch { return { estado: vazio, erro: 'Não foi possível recuperar os dados desta aba. Confira a agenda antes de continuar.' }; }
  });
  const [estado, setEstado] = useState(inicial.estado);
  const [erroLocal, setErroLocal] = useState(inicial.erro);
  const [bloqueios, setBloqueios] = useState<Bloqueio[]>([]);
  const [erroLeitura, setErroLeitura] = useState('');
  const [erroAcao, setErroAcao] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [revisao, setRevisao] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [conferido, setConferido] = useState(false);
  const enviando = useRef(false);
  const montado = useRef(false);
  const { rascunho, operacao } = estado;
  const podeGerenciar = (id: string) => usuario.perfil === 'admin' || (usuario.perfil !== 'recepcao' && usuario.id === id);
  const elegiveis = profissionais.filter(p => podeGerenciar(p.id));
  const profissional = rascunho.barbeiro_id || (elegiveis.length === 1 ? elegiveis[0].id : '');
  const detalhe = bloqueios.find(b => b.id === bloqueioSelecionado);
  const formularioId = useId();
  const horariosCompletos = horarioCompleto.test(rascunho.hora_inicio) && horarioCompleto.test(rascunho.hora_fim);
  const minutos = horariosCompletos ? minutoAgenda(rascunho.hora_fim) - minutoAgenda(rascunho.hora_inicio) : 0;
  const duracao = minutos > 0
    ? [Math.floor(minutos / 60) ? `${Math.floor(minutos / 60)} h` : '', minutos % 60 ? `${minutos % 60} min` : ''].filter(Boolean).join(' ')
    : '—';

  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listarBloqueios(filialId, data, controller.signal)
      .then(itens => { if (!controller.signal.aborted) { setBloqueios(itens); onLista(data, itens); setErroLeitura(''); } })
      .catch((falha: unknown) => { if (!controller.signal.aborted) setErroLeitura(mensagemErro(falha, 'Não foi possível consultar os bloqueios.')); });
    return () => controller.abort();
  }, [data, filialId, revisao, onLista, atualizacao]);

  function persistir(proximo: EstadoBloqueio) {
    try {
      if (proximo === vazio) sessionStorage.removeItem(chave);
      else sessionStorage.setItem(chave, JSON.stringify(proximo));
      setErroLocal('');
      return true;
    } catch {
      setErroLocal('Não foi possível salvar a recuperação nesta aba. Mantenha a página aberta e tente novamente.');
      return false;
    }
  }

  function atualizarRascunho(campo: keyof RascunhoBloqueio, valor: string) {
    const proximo = { ...estado, rascunho: { ...rascunho, [campo]: valor } };
    setEstado(proximo);
    persistir(proximo);
  }

  function concluir(pedido: EstadoBloqueio, item?: Bloqueio) {
    const alvo = pedido.operacao;
    const criacao = alvo?.tipo === 'criar';
    const proximo = criacao ? vazio : { ...pedido, operacao: null };
    setEstado(proximo);
    persistir(proximo);
    setErroAcao('');
    setConferido(false);
    setSucesso(criacao ? (item?.revogado_em ? 'O bloqueio foi criado e já consta como removido.' : 'Bloqueio criado com sucesso.')
      : 'Bloqueio removido com sucesso.');
    if (alvo?.tipo === 'remover') {
      setBloqueios(atuais => atuais.filter(bloqueio => bloqueio.id !== alvo.id));
      onFecharDetalhe();
    }
    setRevisao(n => n + 1);
    if (criacao) onFechar();
  }

  async function operar(pedido: EstadoBloqueio, consulta = false) {
    const alvo = pedido.operacao;
    if (!alvo || enviando.current) return;
    const marca = contextoAtual();
    const mesmoContexto = () => montado.current && contextoValido(marca);
    if (marca.filialId !== filialId) return;
    if (!consulta && !persistir(pedido)) return;
    enviando.current = true;
    setOcupado(true);
    setEstado(pedido);
    setConferido(false);
    setErroAcao('');
    setSucesso('');
    try {
      if (consulta) {
        const item = await conferirBloqueio(filialId, alvo);
        if (!mesmoContexto()) return;
        if (alvo.tipo === 'criar' || item.revogado_em) concluir(pedido, item);
        else setConferido(true);
      } else {
        const item = await enviarBloqueio(filialId, data, pedido.rascunho, alvo);
        if (mesmoContexto()) concluir(pedido, item);
      }
    } catch (falha: unknown) {
      if (!mesmoContexto()) return;
      if (consulta && alvo.tipo === 'criar' && axios.isAxiosError(falha) && falha.response?.status === 404) {
        setConferido(true);
      } else if (consulta) {
        setErroAcao(mensagemErro(falha, 'Não foi possível conferir a operação.'));
      } else if (escritaIncerta(falha)) {
        setErroAcao('O resultado ainda não foi confirmado. Confira antes de repetir.');
      } else {
        const proximo = { ...pedido, operacao: null };
        setEstado(proximo);
        persistir(proximo);
        setErroAcao(mensagemErro(falha, 'Não foi possível alterar o bloqueio.'));
        setRevisao(n => n + 1);
      }
    } finally {
      enviando.current = false;
      if (montado.current) setOcupado(false);
    }
  }

  function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (operacao || enviando.current) return;
    if (!profissional || !rascunho.motivo.trim() || !horariosCompletos
      || rascunho.hora_inicio >= rascunho.hora_fim) {
      setErroAcao('Selecione o profissional e informe o motivo e um horário final posterior ao início.');
      return;
    }
    void operar({ rascunho: { ...rascunho, barbeiro_id: profissional }, operacao: { tipo: 'criar', chave: crypto.randomUUID() } });
  }

  const recuperacao = operacao && <div className="agenda-bloqueio-recuperacao">
    <p role="status">{ocupado ? 'Processando bloqueio…' : conferido
      ? (operacao.tipo === 'criar' ? 'A criação ainda não foi encontrada. Você pode repetir com a mesma chave.'
        : 'O bloqueio continua ativo. Você pode repetir a remoção deste bloqueio.')
      : 'Há uma operação pendente. Confira o resultado antes de repetir.'}</p>
    <button type="button" disabled={ocupado} onClick={() => void operar(estado, true)}>Conferir operação</button>
    {conferido && <button type="button" disabled={ocupado} onClick={() => void operar(estado)}>
      {operacao.tipo === 'criar' ? 'Repetir criação' : 'Repetir remoção'}
    </button>}
  </div>;

  function remover(item: Bloqueio) {
    if (!podeGerenciar(item.barbeiro_id) || ocupado || operacao) return;
    if (window.confirm('Remover este bloqueio e liberar o intervalo?')) {
      void operar({ ...estado, operacao: { tipo: 'remover', id: item.id } });
    }
  }

  const aviso = (erroLocal || erroAcao || sucesso) && <div className="agenda-bloqueio-notificacoes">
    {[
      { mensagem: erroLocal, fechar: () => setErroLocal(''), erro: true },
      { mensagem: erroAcao, fechar: () => setErroAcao(''), erro: true },
      { mensagem: sucesso, fechar: () => setSucesso(''), erro: false },
    ].map(({ mensagem, fechar, erro }, indice) => mensagem && <div key={indice} data-erro={erro}>
      <p role={erro ? 'alert' : 'status'}><Icone nome={erro ? 'info' : 'check_circle'} /><span>{mensagem}</span></p>
      <button type="button" aria-label="Dispensar notificação" onClick={fechar}><Icone nome="close" /></button>
    </div>)}
  </div>;

  return <section aria-label="Bloqueios de horários">
    {erroLeitura && <p role="alert">{erroLeitura} <button type="button" onClick={() => setRevisao(n => n + 1)}>Atualizar bloqueios</button></p>}
    {!formulario && !detalhe && aviso}
    {!formulario && !detalhe && recuperacao}
    {!!bloqueios.length && <details className="agenda-bloqueios-lista">
      <summary>Horários bloqueados ({bloqueios.length})</summary>
      <ul>{bloqueios.map(b => <li key={b.id}>
        {b.hora_inicio.slice(0, 5)}–{b.hora_fim.slice(0, 5)} · {profissionais.find(p => p.id === b.barbeiro_id)?.nome ?? 'Profissional'} · {b.motivo}
        {podeGerenciar(b.barbeiro_id) && <button type="button" disabled={ocupado || !!operacao}
          onClick={() => remover(b)}>Remover bloqueio</button>}
      </li>)}</ul>
    </details>}
    {detalhe && <DialogoBloqueio titulo="Horário indisponível" subtitulo="Consulte os dados do bloqueio na agenda."
      ocupado={ocupado} fechar={onFecharDetalhe} aviso={aviso}>
      <div className="agenda-cancelamento-corpo">
        <DataBloqueio data={data} />
        <dl className="agenda-bloqueio-detalhes">
          <div><dt>Profissional</dt><dd>{profissionais.find(p => p.id === detalhe.barbeiro_id)?.nome ?? 'Profissional'}</dd></div>
          <div><dt>Horário</dt><dd>{detalhe.hora_inicio.slice(0, 5)}–{detalhe.hora_fim.slice(0, 5)}</dd></div>
          <div><dt>Motivo</dt><dd>{detalhe.motivo}</dd></div>
        </dl>
        {recuperacao}
      </div>
      <footer className="agenda-bloqueio-rodape">
        <button type="button" disabled={ocupado} onClick={onFecharDetalhe}>Fechar</button>
        {podeGerenciar(detalhe.barbeiro_id) && <button type="button" className="agenda-bloqueio-confirmar"
          disabled={ocupado || !!operacao} onClick={() => remover(detalhe)}>Desbloquear horário</button>}
      </footer>
    </DialogoBloqueio>}
    {formulario && <DialogoBloqueio titulo="Bloquear horário" subtitulo="Reserve um intervalo na agenda do profissional."
      ocupado={ocupado} fechar={onFechar} aviso={aviso}>
      <div className="agenda-cancelamento-corpo">
        <DataBloqueio data={data} />
        <form id={formularioId} onSubmit={salvar}>
          <fieldset disabled={ocupado || !!operacao}>
            <SeletorOpcoes rotulo="Profissional" icone="person" selecionado={profissional}
              opcoes={[{ id: '', nome: 'Selecione um profissional' }, ...elegiveis]} desabilitado={ocupado || !!operacao}
              alterar={id => atualizarRascunho('barbeiro_id', id)} />
            <div className="agenda-bloqueio-horarios">
              <HorarioBloqueio rotulo="Horário inicial" valor={rascunho.hora_inicio}
                alterar={valor => atualizarRascunho('hora_inicio', valor)} />
              <HorarioBloqueio rotulo="Horário final" valor={rascunho.hora_fim}
                alterar={valor => atualizarRascunho('hora_fim', valor)} />
            </div>
            <output className="agenda-bloqueio-duracao">Duração total <strong>{duracao}</strong></output>
            <label>Motivo<input name="motivo" maxLength={1000} value={rascunho.motivo}
              placeholder="Ex.: pausa ou compromisso pessoal"
              onChange={e => atualizarRascunho('motivo', e.target.value)} required /></label>
          </fieldset>
        </form>
        <p className="agenda-cancelamento-aviso"><Icone nome="info" />
          O profissional ficará indisponível para novos agendamentos durante o período selecionado.
        </p>
        {recuperacao}
      </div>
      <footer className="agenda-bloqueio-rodape">
        <button type="button" disabled={ocupado} onClick={onFechar}>Cancelar</button>
        <button className="agenda-bloqueio-confirmar" type="submit" form={formularioId}
          disabled={ocupado || !!operacao}>Confirmar bloqueio</button>
      </footer>
    </DialogoBloqueio>}
  </section>;
}
