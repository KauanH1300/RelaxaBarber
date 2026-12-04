import axios from 'axios';
import { useEffect, useRef, useState } from 'react';
import { useFilial } from '../../services/filialEstado';
import { useUsuario } from '../../services/usuario';
import api from '../../services/api';
import { mensagemErro } from '../../services/erros';
import { DIAS_SEMANA, chaveRascunho, consultarHorarios, diasDaResposta, erroHorarios, lerRascunho, podeEditarHorarios, salvarHorarios, serializarHorarios } from '../../services/horarios';
import type { DiaHorario, SemanaHorario } from '../../services/horarios';
import { SemanaExpediente } from './SemanaExpediente';
import { ConfiguracaoAntecedencia } from './ConfiguracaoAntecedencia';
import '../unidade/ListagemClientes.css';
import './horarios.css';
import { Icone } from '../../components/Icone';
import { AlertasEstoque } from '../../components/AlertasEstoque';
import { EVENTO_TROCA_FILIAL } from '../../services/filialAtiva';

export function HorariosFilial() {
  const { filialId, filiais } = useFilial();
  const usuario = useUsuario();
  const [aba, setAba] = useState<'horarios' | 'online'>('horarios');
  // O Layout remonta o Outlet quando muda a filial ou a sessão.
  return filialId ? <div className="clientes-unidade clientes-pagina expediente-pagina">
    <header className="expediente-cabecalho"><div><h1>Expediente</h1><p>Gerencie os horários de funcionamento e o agendamento online.</p><span><Icone nome="location_on" />{filiais.find(f => f.id === filialId)?.nome ?? 'Filial'}</span></div>{['admin', 'recepcao'].includes(usuario.perfil) && <div className="clientes-topo-acoes"><AlertasEstoque filialId={filialId} compacto /></div>}</header>
    <div className="expediente-abas" role="tablist" aria-label="Configurações de expediente">
      <button id="aba-horarios" type="button" role="tab" aria-selected={aba === 'horarios'} aria-controls="painel-horarios" onClick={() => setAba('horarios')}>Horários de funcionamento</button>
      {usuario.perfil === 'admin' && <button id="aba-online" type="button" role="tab" aria-selected={aba === 'online'} aria-controls="painel-online" onClick={() => setAba('online')}>Agendamento online</button>}
    </div>
    <div id="painel-horarios" role="tabpanel" aria-labelledby="aba-horarios" hidden={aba !== 'horarios'}><EditorHorarios key={`${usuario.id}:${filialId}`} filialId={filialId} /></div>
    {usuario.perfil === 'admin' && <div id="painel-online" role="tabpanel" aria-labelledby="aba-online" hidden={aba !== 'online'} className="expediente-online"><ConfiguracaoPublica key={`publica:${filialId}`} filialId={filialId} administrador /><ConfiguracaoAntecedencia key={filialId} filialId={filialId} /></div>}
  </div> : null;
}

function ConfiguracaoPublica({ filialId, administrador }: { filialId: string; administrador: boolean }) {
  const [endereco, setEndereco] = useState(''); const [ativa, setAtiva] = useState(false);
  const [salvos, setSalvos] = useState<{ endereco: string; ativa: boolean; versao: string } | null>(null);
  const pendente = !!salvos && (endereco !== salvos.endereco || ativa !== salvos.ativa);
  const [mensagem, setMensagem] = useState(''); const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const enviando = useRef(false);
  useEffect(() => { const c = new AbortController(); api.get<{ id: string; endereco: string | null; agenda_publica: boolean; atualizado_em: string }[]>('/filiais', { signal: c.signal }).then(r => {
    const filial = r.data.find(f => f.id === filialId); if (!filial) throw new Error('Filial não encontrada');
    setEndereco(filial.endereco || ''); setAtiva(filial.agenda_publica); setSalvos({ endereco: filial.endereco || '', ativa: filial.agenda_publica, versao: filial.atualizado_em }); setCarregando(false);
  }).catch(() => { if (!c.signal.aborted) { setMensagem('Não foi possível carregar a configuração da filial.'); setFalhou(true); setCarregando(false); } }); return () => c.abort(); }, [filialId, tentativa]);
  async function salvar(e: React.FormEvent) { e.preventDefault(); setMensagem('');
    if (enviando.current || carregando || falhou || !pendente || !salvos) return;
    enviando.current = true; setSalvando(true);
    try { const { data } = await api.put<{ atualizado_em: string }>(`/filiais/${filialId}/agenda-publica`, { endereco: endereco.trim() || null, agenda_publica: ativa, atualizado_em_esperado: salvos.versao }); setSalvos({ endereco, ativa, versao: data.atualizado_em }); setMensagem('Configuração salva.'); }
    catch (falha) { setMensagem(mensagemErro(falha, 'Não foi possível salvar a configuração.')); }
    finally { enviando.current = false; setSalvando(false); }
  }
  if (!administrador) return null;
  return <section className="expediente-card" aria-labelledby="publica-titulo"><header className="expediente-card-cabecalho"><Icone nome="calendar_today" /><div><h2 id="publica-titulo">Disponibilidade online</h2><p>Controle a disponibilidade da filial no agendamento público.</p></div></header>
    {carregando && <p role="status">Carregando configuração…</p>}
    <form onSubmit={salvar}><fieldset disabled={carregando || salvando || falhou}>
      <div className="expediente-online-disponibilidade"><div><h3 id="disponibilidade-label">Agendamento online</h3><p id="disponibilidade-descricao">Permita que clientes agendem pelo portal.</p><span className={`expediente-status ${ativa ? 'expediente-status-salvo' : 'expediente-online-desabilitado'}`}><Icone nome={ativa ? 'check_circle' : 'info'} />{ativa ? 'Habilitado' : 'Desabilitado'}</span></div>
        <label className="expediente-switch"><input type="checkbox" role="switch" aria-labelledby="disponibilidade-label" aria-describedby="disponibilidade-descricao" checked={ativa} onChange={e => setAtiva(e.target.checked)} /><span className="expediente-switch-trilho" aria-hidden="true" /></label>
      </div>
      <label className="expediente-campo">Endereço da filial<input value={endereco} maxLength={300} placeholder="Rua, número, bairro e cidade" onChange={e => setEndereco(e.target.value)} required={ativa} /><small>Obrigatório quando o agendamento online estiver disponível.</small></label>
      <footer className="expediente-acoes"><p role="status" className={`expediente-status ${pendente || salvando ? 'expediente-status-pendente' : 'expediente-status-salvo'}`}><Icone nome={salvando ? 'refresh' : pendente ? 'edit' : 'check_circle'} />{carregando ? 'Carregando configuração…' : falhou ? 'Configuração indisponível' : salvando ? 'Salvando configuração…' : pendente ? 'Alterações pendentes' : 'Alterações salvas'}</p>
        {pendente && <button type="button" onClick={() => { if (salvos && window.confirm('Descartar as alterações na disponibilidade online e no endereço?')) { setEndereco(salvos.endereco); setAtiva(salvos.ativa); setMensagem(''); } }}>Descartar alterações</button>}
        <button className="expediente-salvar" type="submit" disabled={!pendente}>{salvando ? 'Salvando…' : 'Salvar configuração'}</button></footer>
    </fieldset></form>
    {mensagem && <p className="expediente-aviso" role="status">{mensagem}</p>}
    {falhou && <button type="button" onClick={() => { setFalhou(false); setMensagem(''); setCarregando(true); setTentativa(n => n + 1); }}>Tentar novamente</button>}
  </section>;
}

function EditorHorarios({ filialId }: { filialId: string }) {
  const usuario = useUsuario();
  const [semana, setSemana] = useState<SemanaHorario | null>(null);
  const [ultimaConsulta, setUltimaConsulta] = useState<Date | null>(null);
  const [dias, setDias] = useState<DiaHorario[]>([]);
  const [pendente, setPendente] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [conferindo, setConferindo] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [aviso, setAviso] = useState('');
  const [negado, setNegado] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const montado = useRef(false);
  const enviando = useRef(false);
  const chave = chaveRascunho(usuario.id, filialId);
  const editavel = podeEditarHorarios(usuario) && !negado;

  useEffect(() => {
    montado.current = true;
    const controller = new AbortController();
    consultarHorarios(filialId, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setSemana(data); setUltimaConsulta(new Date()); setDias(diasDaResposta(data)); setErro(''); setCarregando(false); setNegado(false);
      if (podeEditarHorarios(usuario)) {
        try {
          const rascunho = lerRascunho(sessionStorage.getItem(chave));
          if (rascunho) { setDias(rascunho); setPendente(true); setAviso('Rascunho recuperado neste navegador. Compare com a semana salva antes de salvar.'); }
        } catch { setAviso('O navegador não permite guardar rascunhos. Salve antes de sair.'); }
      }
    }).catch((falha: unknown) => {
      if (!controller.signal.aborted && !axios.isCancel(falha)) { setErro(erroHorarios(falha)); setCarregando(false); }
    });
    return () => { montado.current = false; controller.abort(); };
  }, [filialId, chave, tentativa, usuario]);

  useEffect(() => {
    if (!pendente && !salvando) return;
    const sair = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const navegar = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('a[href], button[title="Sair"]')) return;
      if (!window.confirm(salvando ? 'O salvamento está em andamento. Sair mesmo assim?' : 'Há alterações não salvas. Sair desta tela?')) {
        event.preventDefault(); event.stopPropagation();
      }
    };
    const trocar = (event: Event) => {
      if (event.defaultPrevented) return;
      const atualizando = (event as CustomEvent).detail?.motivo === 'atualizacao';
      if (!window.confirm(atualizando ? 'Há alterações não salvas. Atualizar as unidades?' : 'Há alterações não salvas. Trocar de filial?')) {
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', sair);
    document.addEventListener('click', navegar, true);
    window.addEventListener(EVENTO_TROCA_FILIAL, trocar);
    return () => { window.removeEventListener('beforeunload', sair); document.removeEventListener('click', navegar, true); window.removeEventListener(EVENTO_TROCA_FILIAL, trocar); };
  }, [pendente, salvando, filialId]);

  function alterar(dia: DiaHorario) {
    if (!editavel || salvando) return;
    const novos = dias.map((d) => d.dia_semana === dia.dia_semana ? dia : d);
    setDias(novos); setPendente(true); setSucesso(''); setErro('');
    try { sessionStorage.setItem(chave, JSON.stringify(novos)); }
    catch { setAviso('Não foi possível guardar o rascunho. Salve antes de sair.'); }
  }
  function descartar() {
    if (!semana || salvando || (pendente && !window.confirm('Descartar as alterações e mostrar a última semana carregada?'))) return;
    setDias(diasDaResposta(semana)); setPendente(false); setErro(''); setSucesso(''); setAviso('');
    try { sessionStorage.removeItem(chave); } catch { /* Armazenamento opcional. */ }
  }
  async function conferirSemana() {
    if (enviando.current || conferindo) return;
    setConferindo(true);
    try {
      const data = await consultarHorarios(filialId);
      if (!montado.current) return;
      setSemana(data);
      setUltimaConsulta(new Date());
      setAviso('Consulta atualizada. Suas alterações em edição foram preservadas.');
    } catch (falha) {
      if (montado.current && !axios.isCancel(falha)) setErro(erroHorarios(falha));
    } finally { if (montado.current) setConferindo(false); }
  }
  async function salvar(event: React.FormEvent) {
    event.preventDefault();
    if (!editavel || !pendente || enviando.current || conferindo || !semana) return;
    try { serializarHorarios(dias); } catch (falha) { setErro((falha as Error).message); return; }
    enviando.current = true; setSalvando(true); setErro(''); setSucesso('');
    try {
      const data = await salvarHorarios(filialId, dias, usuario);
      if (!montado.current) return;
      setSemana(data); setUltimaConsulta(new Date()); setDias(diasDaResposta(data)); setPendente(false); setAviso(''); setSucesso('Expediente salvo com sucesso.');
      try { sessionStorage.removeItem(chave); } catch { /* Armazenamento opcional. */ }
    } catch (falha) {
      if (montado.current && !axios.isCancel(falha)) {
        setErro(erroHorarios(falha, true));
        if (axios.isAxiosError(falha) && falha.response?.status === 403) setNegado(true);
      }
    } finally { enviando.current = false; if (montado.current) setSalvando(false); }
  }
  return <><section className="expediente" aria-labelledby="expediente-titulo" aria-busy={carregando || salvando}>
    <header className="expediente-card-cabecalho"><Icone nome="schedule" /><div><h2 id="expediente-titulo">Expediente semanal</h2><p>Defina os dias e horários de atendimento da filial.</p></div></header>
    {carregando && <p role="status">Carregando expediente...</p>}
    {erro && <p className="expediente-erro" role="alert">{erro}</p>}
    {sucesso && <p className="expediente-sucesso" role="status">{sucesso}</p>}
    {aviso && <p className="expediente-aviso" role="status">{aviso}</p>}
    {!carregando && !semana && <button type="button" onClick={() => { setCarregando(true); setTentativa((n) => n + 1); }}>Tentar novamente</button>}
    {semana && <>
      <div className="expediente-resumo"><span className={`expediente-status ${semana.configurado ? 'expediente-status-salvo' : 'expediente-status-pendente'}`}><Icone nome={semana.configurado ? 'check_circle' : 'info'} />{semana.configurado ? 'Semana configurada' : 'Semana não configurada'}</span>
        <p>{semana.configurado ? 'A agenda utiliza o expediente salvo. Horários locais da filial, com abertura e fechamento no mesmo dia.' : 'Ainda não há restrição por expediente. Para definir o funcionamento, preencha e salve os sete dias.'}</p>
      </div>
      {!editavel && <p>Somente administradores podem editar e salvar o expediente.{negado ? ' Sua permissão foi recusada pelo servidor.' : ''}</p>}
      {!editavel && !semana.configurado ? <ol className="expediente-nao-configurada">{dias.map((d) => <li key={d.dia_semana}>{DIAS_SEMANA[d.dia_semana]} — Não configurado</li>)}</ol> : <form onSubmit={(event) => { void salvar(event); }}>
        <SemanaExpediente dias={dias} editavel={editavel} ocupado={salvando} alterar={alterar} />
        {editavel && <aside className="expediente-informativo expediente-conflitos"><Icone nome="info" /><p>Horários que conflitem com agendamentos existentes não poderão ser salvos. Suas alterações serão preservadas para revisão.</p></aside>}
        <footer className="expediente-acoes"><p role="status" className={`expediente-status ${pendente || salvando ? 'expediente-status-pendente' : 'expediente-status-salvo'}`}><Icone nome={salvando ? 'refresh' : pendente ? 'edit' : 'check_circle'} />{salvando ? 'Salvando expediente…' : pendente ? 'Alterações pendentes' : semana.configurado ? 'Alterações salvas' : 'Nenhuma alteração pendente'}</p>
          {pendente && <button type="button" disabled={salvando} onClick={descartar}>Descartar alterações</button>}
          {editavel && <button className="expediente-salvar" type="submit" disabled={!pendente || salvando || conferindo}>{salvando ? 'Salvando...' : 'Salvar expediente'}</button>}
        </footer>
      </form>}
    </>}
  </section>
    {semana && editavel && <details className="expediente-comparacao expediente-vigente-card">
      <summary><Icone nome="history" /><span><strong>Expediente vigente</strong><small>Consulte os horários salvos, sem alterar seu rascunho.</small></span><Icone nome="expand_more" /></summary>
      <div className="expediente-vigente-conteudo">
        {semana.configurado ? <ul className="expediente-vigente">{[...semana.dias].sort((a, b) => a.dia_semana - b.dia_semana).map(d => <li key={d.dia_semana} data-fechado={d.fechado}>
          <abbr title={DIAS_SEMANA[d.dia_semana]}>{['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][d.dia_semana]}</abbr>
          <span className="expediente-vigente-situacao"><i aria-hidden="true" />{d.fechado ? 'Fechado' : 'Aberto'}</span>
          <div className="expediente-vigente-horas">{d.fechado ? <span className="expediente-vigente-fechado">Sem atendimento</span> : <><time>{d.hora_inicio?.slice(0, 5)}</time><span>às</span><time>{d.hora_fim?.slice(0, 5)}</time></>}</div>
        </li>)}</ul> : <p>Nenhum expediente salvo para esta filial.</p>}
        <footer className="expediente-vigente-topo"><span>{ultimaConsulta && <>Última consulta: <time dateTime={ultimaConsulta.toISOString()}>{ultimaConsulta.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</time></>}</span>
          <button type="button" disabled={salvando || conferindo} onClick={() => { void conferirSemana(); }}><Icone nome="refresh" />{conferindo ? 'Consultando…' : 'Atualizar consulta'}</button>
        </footer>
      </div>
    </details>}
  </>;
}
