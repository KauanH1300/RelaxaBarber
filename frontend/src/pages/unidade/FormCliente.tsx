import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { chaveRascunhoCliente, clienteParaDados, consultarCliente, conferirCadastroCliente, dadosClienteAlterados, dadosClienteVazios, dadosRascunhoAlterados, LIMITE_PREFERENCIAS, erroCliente, lerRascunhoCliente, prepararCliente, salvarCliente, serializarRascunhoCliente } from '../../services/clientes';
import type { Cliente, DadosCliente } from '../../services/clientes';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import { diaLocal } from '../gerencial/formatacao';
import { escritaIncerta } from '../../services/erros';
import { useProtecaoCliente } from './useProtecaoCliente';
import { useConferencia } from '../../services/useConferencia';
import { buscarCoincidencias } from '../../services/clientes';
import type { CoincidenciaTelefone } from '../../services/clientes';
import { Icone } from '../../components/Icone';
import { SeletorDataReagendamento } from '../portal/SeletoresReagendamento';

function mascararTelefone(valor: string) {
  if (!/^[\d\s()+-]*$/.test(valor)) return valor;
  const limpo = valor.trimStart();
  if (limpo.startsWith('+') && !limpo.startsWith('+55')) return valor;
  const digitos = limpo.replace(/\D/g, '');
  const internacional = limpo.startsWith('+55') || /^55\d{10,11}$/.test(digitos);
  const nacional = internacional ? digitos.slice(2) : digitos;
  if (nacional.length < 3 || nacional.length > 11) return valor;
  const corte = nacional.length === 11 ? 7 : 6;
  return `${internacional ? '+55 ' : ''}(${nacional.slice(0, 2)}) ${nacional.slice(2, corte)}${nacional.length > corte ? '-' + nacional.slice(corte) : ''}`;
}

function Coincidencias({ telefone, filialId, ignorarId, selecionar }: {
  telefone: string; filialId: string; ignorarId?: string; selecionar: (id: string) => void;
}) {
  const [clientes, setClientes] = useState<CoincidenciaTelefone[]>([]);
  const [erro, setErro] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      buscarCoincidencias(telefone, filialId, ignorarId, controller.signal).then(resultados => {
        if (!controller.signal.aborted) setClientes(resultados);
      }).catch(falha => {
        if (!controller.signal.aborted) setErro(erroCliente(falha, 'Não foi possível consultar telefones nesta unidade'));
      });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [telefone, filialId, ignorarId]);
  if (erro) return <p role="status">{erro}</p>;
  if (!clientes.length) return null;
  return <section aria-label="Clientes com este telefone">
    <p>Já há clientes nesta unidade com esse telefone. Você pode abrir um cadastro existente ou continuar preenchendo o formulário.</p>
    <ul>{clientes.map(cliente => <li key={cliente.id}>
      <span>{cliente.nome} · {cliente.telefone}</span>
      <button type="button" onClick={() => selecionar(cliente.id)}>Abrir cadastro de {cliente.nome}</button>
    </li>)}</ul>
  </section>;
}

export function FormCliente({ id, usuarioId, habilitado = true, rapido = false, aoCancelar, aoSalvar, aoSelecionar }: {
  id?: string; usuarioId: string; habilitado?: boolean; aoCancelar: () => void; aoSalvar: (cliente: Cliente) => void;
  aoSelecionar?: (id: string) => void;
  rapido?: boolean;
}) {
  const [contexto] = useState(contextoAtual);
  const chave = chaveRascunhoCliente(usuarioId, contexto.filialId ?? '', id);
  const [rascunho] = useState(() => {
    try { return lerRascunhoCliente(sessionStorage.getItem(chave)); } catch { return null; }
  });
  const [dados, setDados] = useState<DadosCliente>(() => ({ ...dadosClienteVazios(), ...(!id ? rascunho?.dados : undefined) }));
  const [base, setBase] = useState(dadosClienteVazios);
  const [carregando, setCarregando] = useState(!!id);
  const [erroCarga, setErroCarga] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [incerto, setIncerto] = useState(!id && !!rascunho?.incerto);
  const [aviso, setAviso] = useState(!id && rascunho ? 'Rascunho recuperado nesta sessão do navegador.' : '');
  const [tentativa, setTentativa] = useState(0);
  const enviando = useRef(false);
  const chaveCadastro = useRef(rascunho?.chaveCadastro);
  const edicaoEnviada = useRef<ReturnType<typeof prepararCliente> | null>(null);
  const { conferir, consultando, aviso: avisoConferencia } = useConferencia();
  const montado = useRef(false);
  const nomeInput = useRef<HTMLInputElement>(null);
  const tituloId = useId();
  const pendente = dadosClienteAlterados(dados, base);
  useProtecaoCliente(pendente || salvando || incerto, contexto.filialId);
  useEffect(() => { montado.current = true; return () => { montado.current = false; }; }, []);
  useEffect(() => { if (!carregando && !erroCarga) nomeInput.current?.focus(); }, [carregando, erroCarga]);

  useEffect(() => {
    if (!id || !contexto.filialId) return;
    const controller = new AbortController();
    consultarCliente(id, contexto.filialId, controller.signal).then((cliente) => {
      if (controller.signal.aborted || !contextoValido(contexto)) return;
      const atual = clienteParaDados(cliente);
      setBase(atual); setDados({ ...atual, ...rascunho?.dados }); setIncerto(!!rascunho?.incerto); setErroCarga('');
      if (rascunho) setAviso(dadosRascunhoAlterados(atual, rascunho.base)
        ? 'O cadastro mudou desde o rascunho. Confira os dados atuais antes de salvar seus ajustes.'
        : 'Rascunho recuperado nesta sessão do navegador.');
    }).catch((falha: unknown) => {
      if (!controller.signal.aborted && contextoValido(contexto)) setErroCarga(erroCliente(falha, 'Não foi possível carregar o cliente'));
    }).finally(() => { if (!controller.signal.aborted && contextoValido(contexto)) setCarregando(false); });
    return () => controller.abort();
  }, [id, contexto, tentativa, rascunho]);

  function guardar(novos: DadosCliente, resultadoIncerto = incerto) {
    try {
      if (dadosRascunhoAlterados(novos, base) || resultadoIncerto) sessionStorage.setItem(chave,
        serializarRascunhoCliente(novos, base, resultadoIncerto, Date.now(), resultadoIncerto ? chaveCadastro.current : undefined));
      else sessionStorage.removeItem(chave);
    } catch { setAviso('O navegador não permitiu guardar o rascunho. Salve antes de sair.'); }
  }
  function alterar(novos: DadosCliente) { setDados(novos); setErro(''); guardar(novos); }
  function sair(proximo: () => void) {
    if (enviando.current || consultando) return;
    if (!incerto && pendente && !window.confirm('Descartar as alterações não salvas deste cliente?')) return;
    if (!incerto) {
      try { sessionStorage.removeItem(chave); } catch { /* Armazenamento opcional. */ }
    }
    proximo();
  }
  function confirmado(cliente: Cliente) {
    try { sessionStorage.removeItem(chave); } catch { /* Armazenamento opcional. */ }
    aoSalvar(cliente);
  }
  async function conferirCliente() {
    const filial = contexto.filialId;
    const operacao = chaveCadastro.current;
    if (!filial || !contextoValido(contexto)) return;
    await conferir(async () => id ? consultarCliente(id, filial)
      : operacao ? conferirCadastroCliente(operacao, filial) : undefined, atual => {
      if (!atual?.id) return false;
      if (id) {
        const esperado = edicaoEnviada.current;
        if (!esperado || atual.id !== id || atual.nome !== esperado.nome || atual.telefone !== esperado.telefone ||
          (atual.email ?? null) !== esperado.email || (atual.data_nascimento ?? null) !== esperado.data_nascimento ||
          (atual.preferencias ?? null) !== esperado.preferencias) return false;
      }
      confirmado(atual);
      return true;
    });
  }
  async function enviar(event: React.FormEvent) {
    event.preventDefault();
    if (!habilitado || enviando.current || carregando || erroCarga || incerto) return;
    if (!contextoValido(contexto) || !contexto.filialId) { setErro('Selecione novamente uma filial autorizada.'); return; }
    try {
      const payload = prepararCliente(dados);
      if (id) edicaoEnviada.current = payload;
      else chaveCadastro.current = crypto.randomUUID();
    } catch (falha) { setErro((falha as Error).message); return; }
    enviando.current = true; setSalvando(true); setErro('');
    // Uma saída antes da resposta exige conferir a escrita antes de repeti-la.
    guardar(dados, true);
    try {
      const cliente = await salvarCliente(dados, contexto.filialId, id, chaveCadastro.current);
      if (montado.current && contextoValido(contexto)) confirmado(cliente);
    } catch (falha: unknown) {
      if (!montado.current || !contextoValido(contexto)) return;
      const resultadoIncerto = escritaIncerta(falha);
      setIncerto(resultadoIncerto); guardar(dados, resultadoIncerto);
      if (!resultadoIncerto) setErro(erroCliente(falha, 'Não foi possível salvar o cliente'));
    } finally { enviando.current = false; if (montado.current) setSalvando(false); }
  }
  const telefoneBusca = dados.telefone.trim();
  const podeBuscar = /^[0-9+().\s-]+$/.test(telefoneBusca) && telefoneBusca.replace(/[^0-9]/g, '').length >= 10;
  const campo = (rotulo: string, icone: string, controle: ReactNode, classe?: string) => <label className={classe}>
    {rotulo}
    {rapido ? <span className="cliente-rapido-campo"><Icone nome={icone} />{controle}</span> : controle}
  </label>;
  const contato = <>
    {campo('Nome *', 'person', <input ref={nomeInput} name="nome" autoComplete="name" required maxLength={150}
      placeholder="Nome completo" value={dados.nome} onChange={e => alterar({ ...dados, nome: e.target.value })} />)}
    {campo('Telefone *', 'chat', <input name="telefone" type="tel" autoComplete="tel" required maxLength={20}
      placeholder="(00) 00000-0000" value={dados.telefone}
      onChange={e => alterar({ ...dados, telefone: rapido ? mascararTelefone(e.target.value) : e.target.value })} />)}
    {aoSelecionar && contexto.filialId && habilitado && !carregando && !erroCarga && !incerto && !salvando &&
      telefoneBusca !== base.telefone.trim() && podeBuscar &&
      <Coincidencias key={telefoneBusca} telefone={telefoneBusca} filialId={contexto.filialId}
        ignorarId={id} selecionar={clienteId => sair(() => aoSelecionar(clienteId))} />}
  </>;
  const complementar = <>
    {campo(rapido ? 'E-mail' : 'E-mail (opcional)', 'mail', <input name="email" type="email" autoComplete="email" maxLength={254}
      placeholder="nome@exemplo.com" value={dados.email} onChange={e => alterar({ ...dados, email: e.target.value })} />)}
    {<div className="cliente-rapido-nascimento"><span>Data de nascimento</span>
      <SeletorDataReagendamento rotulo="Data de nascimento" valor={dados.data_nascimento} minimo="0001-01-01" hoje={diaLocal()} maximo={diaLocal()}
        compacto painelFixo escolherAno alterar={data_nascimento => alterar({ ...dados, data_nascimento })} />
    </div>}
    {campo(rapido ? 'Observações e preferências' : 'Observações e preferências (opcional)', 'edit',
      <textarea name="preferencias" rows={rapido ? 2 : 4} maxLength={LIMITE_PREFERENCIAS} value={dados.preferencias}
        placeholder={rapido ? 'Preferências do cliente' : 'Preferências de atendimento e observações sobre o cliente'} onChange={e => alterar({ ...dados, preferencias: e.target.value })} />,
      rapido ? 'cliente-rapido-preferencias' : undefined)}
  </>;
  const titulo = id ? 'Editar cliente' : 'Novo cliente';
  const botaoSalvar = <button type="submit" disabled={!habilitado || carregando || !!erroCarga || salvando || incerto || (!!id && !pendente)}>
      {salvando ? 'Salvando...' : rapido ? 'Cadastrar e selecionar' : id ? 'Salvar alterações' : 'Cadastrar cliente'}
    </button>;
  const botaoCancelar = <button type="button" disabled={salvando || consultando}
    onClick={() => sair(aoCancelar)}>{incerto ? 'Fechar e manter pendência' : 'Cancelar'}</button>;
  const nota = <p className="cliente-nota">{rapido && <Icone nome="info" />}
    <span>Rascunhos de contato expiram em até 8 horas nesta sessão. Data de nascimento e preferências são guardadas ao salvar o cadastro.</span>
  </p>;
  return <form className={rapido ? 'cliente-form cliente-rapido' : 'cliente-form'} onSubmit={enviar} aria-labelledby={tituloId} aria-busy={carregando || salvando}>
    {rapido ? <header className="cliente-rapido-cabecalho"><span className="cliente-rapido-icone"><Icone nome="person_add" /></span><div>
      <h2 id={tituloId}>Cadastrar cliente</h2><p>Cadastro rápido para agendamento</p>
    </div><button type="button" className="cliente-rapido-fechar" aria-label="Fechar cadastro"
      disabled={salvando || consultando} onClick={() => sair(aoCancelar)}><Icone nome="close" /></button></header> : <header className="cliente-modal-cabecalho"><div><h2 id={tituloId}>{titulo}</h2><p>Dados de contato e preferências do cliente.</p></div><button className="cliente-fechar" type="button" aria-label="Fechar cadastro" disabled={salvando || consultando} onClick={() => sair(aoCancelar)}><Icone nome="close" /></button></header>}
    <div className={rapido ? 'cliente-rapido-corpo' : 'contents'}>
    {id && <p>O cadastro é compartilhado: alterações também aparecem nas outras unidades vinculadas.</p>}
    {aviso && <p role="status">{aviso}</p>}
    {incerto && <><p role="status">Há um salvamento a conferir. O resultado continua incerto.</p>
      <button type="button" disabled={consultando} onClick={() => void conferirCliente()}>{consultando ? 'Conferindo…' : 'Conferir resultado'}</button>
      {avisoConferencia && <p role="status">{avisoConferencia}</p>}</>}
    {pendente && !incerto && !salvando && <p className="cliente-pendente">Alterações não salvas</p>}
    {carregando && <p role="status">Carregando cliente...</p>}
    {erroCarga && <><p role="alert">{erroCarga}</p><button type="button" onClick={() => { setCarregando(true); setErroCarga(''); setTentativa((n) => n + 1); }}>Tentar novamente</button></>}
    {erro && <p role="alert">{erro}</p>}
    <fieldset disabled={!habilitado || carregando || !!erroCarga || salvando || incerto}>
      {rapido ? <>
        <fieldset className="cliente-rapido-grupo"><legend>Informações de contato</legend>{contato}</fieldset>
        <fieldset className="cliente-rapido-grupo cliente-rapido-complementar"><legend>Informações complementares <small>opcionais</small></legend>{complementar}</fieldset>
      </> : <>{contato}{complementar}</>}
    </fieldset>
    {id && rascunho && !carregando && !erroCarga && <details><summary>Dados atuais no servidor</summary><dl><dt>Nome</dt><dd>{base.nome}</dd><dt>Telefone</dt><dd>{base.telefone}</dd><dt>E-mail</dt><dd>{base.email || 'Não informado'}</dd></dl></details>}
    {salvando && <p role="status">Salvando cliente...</p>}
    </div>
    {rapido ? <footer className="cliente-rapido-rodape">{nota}
      <div className="clientes-acoes">{botaoCancelar}{botaoSalvar}</div>
    </footer> : <div className="clientes-acoes">{botaoSalvar}{botaoCancelar}</div>}
  </form>;
}
