import { useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import { useFilial } from '../../services/filialEstado';
import { contextoAtual, contextoValido, type Filial } from '../../services/filialAtiva';
import { consultarHorarios, semanaInicial, type SemanaHorario } from '../../services/horarios';
import { escritaIncerta, mensagemErro } from '../../services/erros';
import { useConferencia } from '../../services/useConferencia';
import { nomesPerfil } from '../../services/usuario';
import type { Funcionario } from '../../services/funcionarios';
import { iniciaisAgenda } from '../../services/agenda';
import { Icone } from '../../components/Icone';
import { ClienteOverlay } from '../unidade/ClienteOverlay';
import { CarregandoPerfil } from './CarregandoPerfil';
import { compararJornada, diaDaData, folga, prepararDiaJornada, validarJornada, type ConfigJornada, type DiaJornada, type RespostaJornada } from './dadosJornada';
import { ExcecoesJornada, ExpedienteHerdado, SemanaJornada } from './EdicaoJornada';
import './Jornada.css';

export function Jornada({ funcionario, fechar }: { funcionario: Funcionario; fechar: () => void }) {
  const { filialId, filiais } = useFilial();
  const filial = filiais.find(item => item.id === filialId);
  return <ClienteOverlay rotulo="Jornada de trabalho" fechar={() => document.querySelector<HTMLButtonElement>('.jornada-fechar')?.click()}>
    {filial ? <FormularioJornada key={filial.id + ':' + funcionario.id} filial={filial} funcionario={funcionario} fechar={fechar} />
      : <div className="funcionarios funcionario-overlay-conteudo">
        <header className="funcionario-modal-cabecalho"><h2>Jornada de trabalho</h2><button className="jornada-fechar" type="button" aria-label="Fechar jornada" onClick={fechar}><Icone nome="close" /></button></header>
        <p>Selecione uma filial.</p>
      </div>}
  </ClienteOverlay>;
}

function FormularioJornada({ filial, funcionario, fechar }: { filial: Filial; funcionario: Funcionario; fechar: () => void }) {
  const [salva, setSalva] = useState<RespostaJornada | null>(null);
  const [config, setConfig] = useState<ConfigJornada | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [horarioFilial, setHorarioFilial] = useState<{ dados?: SemanaHorario; erro?: string } | null>(null);
  const [tentarExpediente, setTentarExpediente] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [incerto, setIncerto] = useState(false);
  const [versao, setVersao] = useState(0);
  const [adicionando, setAdicionando] = useState(false);
  const [data, setData] = useState('');
  const [excecaoAberta, setExcecaoAberta] = useState<string | null>(null);
  const trava = useRef(false);
  const expediente = useRef<SemanaHorario | null>(null);
  const { conferir, consultando, aviso } = useConferencia();
  const url = '/filiais/' + encodeURIComponent(filial.id) + '/barbeiros/' + encodeURIComponent(funcionario.id) + '/jornada';

  useEffect(() => {
    const controller = new AbortController();
    const contexto = contextoAtual();
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted) return;
      try {
        const { data: resposta } = await api.get<RespostaJornada>(url, { signal: controller.signal });
        if (controller.signal.aborted || !contextoValido(contexto)) return;
        setSalva(resposta);
        setConfig(resposta.configurado ? {
          dias: resposta.dias.map(prepararDiaJornada).sort((a, b) => a.dia_semana - b.dia_semana),
          excecoes: resposta.excecoes.map(prepararDiaJornada),
        } : null);
        setIncerto(false); setErro('');
      } catch (falha) {
        if (!controller.signal.aborted && contextoValido(contexto)) setErro(mensagemErro(falha, 'Não foi possível consultar a jornada. Verifique o vínculo ativo nesta filial.'));
      } finally {
        if (!controller.signal.aborted && contextoValido(contexto)) setCarregando(false);
      }
    });
    return () => controller.abort();
  }, [url, versao]);

  const herdado = salva?.configurado === false;
  useEffect(() => {
    if (!herdado || expediente.current) return;
    const controller = new AbortController();
    const contexto = contextoAtual();
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted) return;
      try {
        const dados = await consultarHorarios(filial.id, controller.signal);
        if (controller.signal.aborted || !contextoValido(contexto)) return;
        expediente.current = dados;
        setHorarioFilial({ dados });
      } catch (falha) {
        if (!controller.signal.aborted && contextoValido(contexto)) {
          setHorarioFilial({ erro: mensagemErro(falha, 'Não foi possível consultar o expediente da filial.') });
        }
      }
    });
    return () => controller.abort();
  }, [herdado, filial.id, tentarExpediente]);

  function atualizarExpediente() {
    expediente.current = null;
    setHorarioFilial(null);
    setTentarExpediente(n => n + 1);
  }

  const alterou = !!config && (!salva?.configurado || compararJornada(config) !== compararJornada(salva));
  const bloqueado = ocupado || consultando || carregando || incerto;
  function confirmarDescarte() {
    return (!alterou && !data && !incerto) || window.confirm('Descartar as alterações na jornada?');
  }
  function sair() {
    if (!trava.current && !consultando && confirmarDescarte()) fechar();
  }
  function atualizar() {
    if (bloqueado || !confirmarDescarte()) return;
    setErro(''); setMensagem(''); setCarregando(true); setAdicionando(false); setData(''); setExcecaoAberta(null);
    if (herdado) atualizarExpediente();
    setVersao(n => n + 1);
  }
  function personalizar() {
    const resposta = horarioFilial?.dados;
    if (!resposta || bloqueado) return;
    const dias = resposta.configurado ? resposta.dias : semanaInicial();
    setErro('');
    setConfig({ dias: dias.map(dia => prepararDiaJornada({ ...dia, intervalos: [] })), excecoes: [] });
    setMensagem(resposta.configurado ? 'Horários da filial copiados para o rascunho.' : 'A filial não tem expediente cadastrado. Informe os horários ou as folgas de cada dia.');
  }
  function voltarAoExpediente() {
    if (salva?.configurado || bloqueado || !confirmarDescarte()) return;
    setConfig(null); setData(''); setAdicionando(false); setExcecaoAberta(null); setErro(''); setMensagem('');
  }
  function alterarDia(dia: DiaJornada) {
    setConfig(atual => atual && { ...atual, dias: atual.dias.map(item => item.dia_semana === dia.dia_semana ? dia : item) });
    setMensagem('');
  }
  function repetirSegunda() {
    setConfig(atual => {
      const segunda = atual?.dias.find(dia => dia.dia_semana === 0);
      if (!atual || !segunda) return atual;
      return { ...atual, dias: atual.dias.map(dia => dia.dia_semana > 0 && dia.dia_semana < 5
        ? { ...segunda, dia_semana: dia.dia_semana, intervalos: segunda.intervalos.map(i => ({ ...i, dia_semana: dia.dia_semana })) } : dia) };
    });
    setMensagem('Horários de segunda-feira copiados para terça a sexta no rascunho.');
  }
  function adicionarExcecao() {
    if (!config || !data || config.excecoes.some(e => e.data === data) || config.excecoes.length >= 366) return;
    const dia = diaDaData(data);
    if (!Number.isInteger(dia)) { setErro('Informe uma data válida.'); return; }
    setConfig({ ...config, excecoes: [...config.excecoes, { ...folga(dia), data }] });
    setExcecaoAberta(data); setAdicionando(false); setData(''); setMensagem('');
  }
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (trava.current || bloqueado || !config || !alterou || adicionando) return;
    const contexto = contextoAtual();
    if (contexto.filialId !== filial.id || !contexto.token) return;
    setErro(''); setMensagem('');
    try { validarJornada(config); } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Revise os horários da jornada.');
      return;
    }
    trava.current = true; setOcupado(true);
    try {
      const { data: resposta } = await api.put<RespostaJornada>(url, { dias: config.dias, excecoes: config.excecoes });
      if (contextoValido(contexto)) {
        setSalva(resposta);
        setMensagem('Jornada salva com sucesso.');
      }
    } catch (falha) {
      if (contextoValido(contexto)) {
        if (escritaIncerta(falha)) setIncerto(true);
        else setErro(mensagemErro(falha, 'Não foi possível salvar. Revise horários, intervalos e reservas futuras.'));
      }
    } finally { trava.current = false; setOcupado(false); }
  }

  return <form className="funcionarios funcionario-overlay-conteudo jornada-modal" onSubmit={salvar} aria-busy={ocupado || consultando || carregando || (herdado && !horarioFilial)}>
    <header className="funcionario-modal-cabecalho jornada-cabecalho">
      <div><h2>Jornada de trabalho</h2><p>Defina os horários de atendimento do profissional nesta filial.</p></div>
      <button className="jornada-fechar" type="button" aria-label="Fechar jornada" disabled={ocupado || consultando} onClick={sair}><Icone nome="close" /></button>
    </header>
    <div className="jornada-conteudo">
      <div className="funcionario-identidade jornada-identidade">
        <span className="clientes-avatar" aria-hidden="true">{iniciaisAgenda(funcionario.nome)}</span>
        <div><h3>{funcionario.nome}</h3><p>{nomesPerfil[funcionario.perfil]} · {filial.nome}</p></div>
      </div>
      <div className="jornada-secao-topo jornada-config-topo">
        <h3>Configuração da jornada</h3>
        <button type="button" className="jornada-secundario jornada-icone" aria-label="Atualizar jornada" title="Atualizar jornada" disabled={bloqueado} onClick={atualizar}><Icone nome="refresh" /></button>
      </div>
      {carregando ? <CarregandoPerfil rotulo="Consultando jornada" /> : salva && <section className="jornada-modo">
        <Icone nome={config ? 'schedule' : 'storefront'} />
        <div><h4>{config ? 'Jornada personalizada' : 'Utilizar expediente da filial'}</h4>
          <p>{config
            ? salva.configurado ? 'Horários próprios deste profissional. O atendimento também respeita o expediente da filial.' : 'Ajuste a semana e as exceções do profissional.'
            : 'Sem jornada personalizada, o profissional segue o expediente da unidade.'}</p></div>
        {!config && <button type="button" className="jornada-secundario" disabled={!horarioFilial?.dados} onClick={personalizar}>Personalizar jornada</button>}
        {config && !salva.configurado && <button type="button" className="jornada-secundario" disabled={bloqueado} onClick={voltarAoExpediente}>Descartar personalização</button>}
      </section>}
      {!carregando && herdado && !config && (horarioFilial?.dados
        ? <ExpedienteHerdado expediente={horarioFilial.dados} />
        : horarioFilial?.erro ? <div className="jornada-secao">
          <p role="alert">{horarioFilial.erro}</p>
          <button type="button" className="jornada-secundario" onClick={atualizarExpediente}>Tentar consultar expediente</button>
        </div> : <CarregandoPerfil rotulo="Consultando expediente da filial" />)}
      {config && <fieldset className="jornada-edicao" disabled={bloqueado}>
        <SemanaJornada dias={config.dias} alterar={alterarDia} repetir={repetirSegunda} />
        <ExcecoesJornada excecoes={config.excecoes} aberta={excecaoAberta} abrir={setExcecaoAberta} adicionando={adicionando}
          comecar={() => setAdicionando(true)} cancelar={() => { setAdicionando(false); setData(''); }} data={data} setData={setData}
          adicionar={adicionarExcecao}
          alterar={dia => { setConfig({ ...config, excecoes: config.excecoes.map(e => e.data === dia.data ? dia : e) }); setMensagem(''); }}
          remover={d => {
            setConfig({ ...config, excecoes: config.excecoes.filter(e => e.data !== d) });
            if (excecaoAberta === d) setExcecaoAberta(null);
            setMensagem('');
          }} />
      </fieldset>}
    </div>
    <footer className="funcionario-modal-rodape jornada-rodape">
      <div className="jornada-retorno">
        {erro && <p role="alert">{erro}</p>}
        {mensagem && <p role="status">{mensagem}</p>}
        {alterou && !mensagem && !erro && !incerto && <p role="status">
          {herdado ? 'Rascunho. O expediente da filial continua valendo até salvar.' : 'Alterações no rascunho.'}
        </p>}
        {incerto && <p role="status">Resultado não confirmado. Confira a jornada atual sem descartar seus dados.</p>}
        {incerto && aviso && <p role="status">{aviso}</p>}
      </div>
      <div className="jornada-rodape-acoes">
        <button type="button" className="jornada-secundario" disabled={ocupado || consultando} onClick={sair}>{alterou || data || incerto ? 'Cancelar' : 'Fechar'}</button>
        {incerto ? <button type="button" disabled={consultando} onClick={() => void conferir(
          async () => (await api.get<RespostaJornada>(url)).data,
          atual => {
            if (!config || !atual.configurado || compararJornada(atual) !== compararJornada(config)) return false;
            setSalva(atual); setIncerto(false); setMensagem('A jornada atual corresponde aos dados enviados.'); return true;
          })}>{consultando ? 'Conferindo…' : 'Conferir resultado'}</button>
          : config && <button type="submit" disabled={bloqueado || !alterou || adicionando}>{ocupado ? 'Salvando…' : 'Salvar jornada'}</button>}
      </div>
    </footer>
  </form>;
}
