import { NovaSenha } from '../../components/NovaSenha';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useUsuario, nomesPerfil } from '../../services/usuario';
import { useFilial } from '../../services/filialEstado';
import type { Filial } from '../../services/filialAtiva';
import { atualizarFuncionario, cadastrarFuncionario, conferirCadastroFuncionario, definirVinculo, listarFuncionarios, listarVinculos, podeGerenciarFuncionarios, recuperarFuncionario } from '../../services/funcionarios';
import type { DadosFuncionario, Funcionario, VinculoFuncionario } from '../../services/funcionarios';
import type { PerfilAgenda } from '../../services/permissoesAgenda';
import { escritaIncerta, mensagemErro } from '../../services/erros';
import './funcionarios.css';
import { Jornada } from './Jornada';
import { EditorRestricoes } from './RestricoesServicos';
import { VisaoGeralFuncionario } from './VisaoGeralFuncionario';
import { FiliaisPerfil } from './FiliaisPerfil';
import { CarregandoPerfil } from './CarregandoPerfil';
import { criarConsultasPerfil } from './consultasPerfil';
import type { ConsultaPerfil, ConsultasPerfil } from './consultasPerfil';
import { ComissoesFuncionario } from './ComissoesFuncionario';
import { useConferencia } from '../../services/useConferencia';
import { Icone } from '../../components/Icone';
import { AlertasEstoque } from '../../components/AlertasEstoque';
import { iniciaisAgenda } from '../../services/agenda';
import { SeletorOpcoes } from '../portal/SeletoresReagendamento';
import '../unidade/ListagemClientes.css';
import './ListagemFuncionarios.css';
import { ClienteOverlay } from '../unidade/ClienteOverlay';
import '../unidade/clientes.css';
import '../unidade/ClienteOverlay.css';
import './FuncionarioOverlay.css';

export function FormFuncionario({ funcionario, filiais, proprio, aoSalvar, aoCancelar, configurar }: {
  funcionario?: Funcionario; filiais: Filial[]; proprio: boolean; aoSalvar: () => void; aoCancelar: () => void; configurar?: (tipo: TipoConfiguracao) => void;
}) {
  const operador = useUsuario();
  const storage = `relaxabarber:funcionario:cadastro:${operador.id}`;
  const [dados, setDados] = useState<DadosFuncionario>({ nome: funcionario?.nome ?? '', email: funcionario?.email ?? '', telefone: funcionario?.telefone ?? '', perfil: funcionario?.perfil ?? 'barbeiro', ativo: funcionario?.ativo ?? true });
  const [senha, setSenha] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [chaveInicial] = useState(() => {
    try { return !funcionario ? sessionStorage.getItem(storage) : null; } catch { return null; }
  });
  const [incerto, setIncerto] = useState(!!chaveInicial);
  const chaveCadastro = useRef(chaveInicial ?? undefined);
  const { conferir, consultando, aviso } = useConferencia();
  const trava = useRef(false);
  const preparar = () => ({ ...dados, nome: dados.nome.trim(), email: dados.email.trim().toLowerCase(), telefone: dados.telefone?.trim() || null });
  function confirmar() {
    if (!funcionario) { try { sessionStorage.removeItem(storage); } catch { /* A chave continua consultável. */ } }
    aoSalvar();
  }
  async function conferirFuncionario() {
    const esperado = preparar();
    const chave = chaveCadastro.current;
    await conferir(async () => funcionario
      ? (await listarFuncionarios()).find(item => item.id === funcionario.id)
      : chave ? conferirCadastroFuncionario(chave) : undefined, atual => {
      if (!atual || (funcionario && (atual.nome !== esperado.nome || atual.email !== esperado.email ||
          atual.telefone !== esperado.telefone || atual.perfil !== esperado.perfil || atual.ativo !== esperado.ativo))) return false;
      confirmar();
      return true;
    });
  }
  async function salvar(event: React.FormEvent) {
    event.preventDefault();
    if (trava.current || incerto) return;
    if (!funcionario && !ids.length) { setErro('Selecione ao menos uma filial.'); return; }
    if (funcionario?.ativo && !dados.ativo && !window.confirm(`Inativar ${funcionario.nome}? O histórico será preservado.`)) return;
    trava.current = true; setSalvando(true); setErro('');
    try {
      const payload = preparar();
      if (funcionario) await atualizarFuncionario(funcionario.id, payload);
      else {
        chaveCadastro.current = crypto.randomUUID();
        sessionStorage.setItem(storage, chaveCadastro.current);
        await cadastrarFuncionario(payload, senha, ids, chaveCadastro.current);
      }
      setSenha(''); confirmar();
    } catch (falha) {
      if (escritaIncerta(falha)) { setIncerto(true); setSenha(''); }
      else {
        if (!funcionario) { try { sessionStorage.removeItem(storage); } catch { /* Nenhum reenvio automático. */ } }
        setErro(mensagemErro(falha, 'Não foi possível salvar o funcionário'));
      }
    } finally { trava.current = false; setSalvando(false); }
  }
  return <form className="funcionario-form" onSubmit={salvar} aria-label={funcionario ? 'Editar funcionário' : 'Cadastrar funcionário'} aria-busy={salvando}>
    <header className="funcionario-modal-cabecalho"><div><h2>{funcionario ? 'Editar funcionário' : 'Novo funcionário'}</h2><p>{funcionario ? 'Dados pessoais, acesso e situação cadastral.' : 'Dados pessoais, acesso e unidades da equipe.'}</p></div>
      <button type="button" className="funcionario-fechar" aria-label="Fechar formulário" disabled={salvando || consultando} onClick={aoCancelar}><Icone nome="close" /></button></header>
    {erro && <p role="alert">{erro}</p>}
    {incerto && <><p role="status">Resultado não confirmado. Confira o cadastro sem reenviar os dados.</p>
      <button type="button" disabled={consultando} onClick={() => void conferirFuncionario()}>{consultando ? 'Conferindo…' : 'Conferir resultado'}</button>
      {aviso && <p role="status">{aviso}</p>}</>}
    <fieldset disabled={salvando || incerto}>
      <section className="funcionario-form-secao"><h3>Informações pessoais</h3><div className="funcionario-form-grid">
      <label>Nome<input required minLength={2} maxLength={150} autoComplete="name" value={dados.nome} onChange={e => setDados({ ...dados, nome: e.target.value })} /></label>
      <label>E-mail<input required type="email" maxLength={255} autoComplete="email" value={dados.email} onChange={e => setDados({ ...dados, email: e.target.value })} /></label>
      <label>Telefone<input type="tel" maxLength={20} autoComplete="tel" value={dados.telefone ?? ''} onChange={e => setDados({ ...dados, telefone: e.target.value })} /></label>
      </div></section>
      <section className="funcionario-form-secao"><h3>Acesso ao sistema</h3>
      <label>Perfil<select disabled={proprio} value={dados.perfil} onChange={e => setDados({ ...dados, perfil: e.target.value as PerfilAgenda })}>{Object.entries(nomesPerfil).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}</select></label>
      {funcionario ? <label className="funcionario-check"><input type="checkbox" disabled={proprio} checked={dados.ativo} onChange={e => setDados({ ...dados, ativo: e.target.checked })} />Funcionário ativo</label> :
        <NovaSenha recuperar minimo={15} rotulo="Senha inicial" valor={senha} alterar={setSenha} />}
      {proprio && <p>Seu próprio perfil administrativo e sua atividade não podem ser removidos.</p>}
      </section>
      {!funcionario && <section className="funcionario-form-secao"><h3>Filiais</h3><fieldset className="funcionario-filiais-checks"><legend>Filiais do funcionário</legend>{filiais.map(f => <label key={f.id}><input type="checkbox" checked={ids.includes(f.id)} onChange={e => setIds(e.target.checked ? [...ids, f.id] : ids.filter(id => id !== f.id))} />{f.nome}</label>)}</fieldset></section>}
    </fieldset>
    {funcionario && profissionalAplicavel(funcionario) && configurar && <section className="funcionario-atalhos">
      <h3>Configurações profissionais</h3>
      <button type="button" disabled={salvando || consultando || incerto} onClick={() => configurar('servicos')}><Icone nome="content_cut" />Configurar serviços</button>
      <button type="button" disabled={salvando || consultando || incerto} onClick={() => configurar('comissoes')}><Icone nome="payments" />Configurar comissões</button>
    </section>}
    <footer className="funcionario-modal-rodape"><button type="button" className="funcionario-fechar" disabled={salvando || consultando} onClick={aoCancelar}>Cancelar</button>
      <button type="submit" disabled={salvando || incerto}>{salvando ? 'Salvando…' : funcionario ? 'Salvar alterações' : 'Cadastrar funcionário'}</button></footer>
  </form>;
}

function Vinculos({ funcionario, filiais, fechar, consultas, alterarConsulta }: { funcionario: Funcionario; filiais: Filial[]; fechar: () => void; consultas?: ConsultasPerfil['vinculos']; alterarConsulta?: (filialId: string, vinculo?: VinculoFuncionario) => void }) {
  const [busca, setBusca] = useState('');
  const [registros, setRegistros] = useState<Record<string, VinculoFuncionario[]>>({});
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [ocupado, setOcupado] = useState(true);
  const [versao, setVersao] = useState(0);
  const [incerto, setIncerto] = useState(false);
  const trava = useRef(false);
  const chave = filiais.map(f => f.id).sort().join(',');
  useEffect(() => {
    const controller = new AbortController();
    const ids = chave ? chave.split(',') : [];
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted) return;
      const resultados = await Promise.allSettled(ids.map(async id => {
        const conhecido = versao === 0 ? consultas?.get(id)?.dados : undefined;
        if (conhecido !== undefined) return [id, conhecido ? [conhecido] : []] as const;
        const dados = await listarVinculos(id, controller.signal);
        return [id, dados] as const;
      }));
      if (controller.signal.aborted) return;
      const registros = resultados.flatMap(r => r.status === 'fulfilled' ? [r.value] : []);
      if (consultas) registros.forEach(([id, dados]) => consultas.set(id, { dados: dados.find(v => v.usuario_id === funcionario.id) ?? null }));
      setRegistros(Object.fromEntries(registros));
      const falha = resultados.find(r => r.status === 'rejected');
      setErro(falha ? mensagemErro(falha.reason, 'Não foi possível consultar todos os vínculos') : '');
      if (!falha) setIncerto(false);
      setOcupado(false);
    });
    return () => controller.abort();
  }, [chave, versao, consultas, funcionario.id]);
  function consultar() { setOcupado(true); setErro(''); setVersao(n => n + 1); }
  async function alterar(filial: Filial, ativo: boolean) {
    if (trava.current || ocupado || incerto) return;
    if (!ativo && !window.confirm(`Desativar o vínculo com ${filial.nome}?`)) return;
    trava.current = true; setOcupado(true); setErro(''); setMensagem('');
    try {
      const vinculo = await definirVinculo(filial.id, funcionario.id, ativo);
      setRegistros(atuais => ({ ...atuais, [filial.id]: [vinculo] }));
      alterarConsulta?.(filial.id, vinculo);
      setMensagem('Vínculo atualizado.');
    } catch (falha) {
      setErro(mensagemErro(falha, 'Não foi possível atualizar o vínculo'));
      if (escritaIncerta(falha)) {
        alterarConsulta?.(filial.id);
        setRegistros(atuais => {
          const restantes = { ...atuais };
          delete restantes[filial.id];
          return restantes;
        });
        setIncerto(true);
      }
    } finally { trava.current = false; setOcupado(false); }
  }
  const termo = busca.trim().toLocaleLowerCase();
  const unidades = filiais.map(filial => ({
    filial, consultada: registros[filial.id] !== undefined,
    vinculo: registros[filial.id]?.find(v => v.usuario_id === funcionario.id),
  }));
  const grupos = [
    { titulo: 'Vínculos ativos', itens: unidades.filter(u => u.vinculo?.ativo) },
    { titulo: 'Demais unidades', itens: unidades.filter(u => !u.vinculo?.ativo) },
  ];
  return <>
    <IdentidadeFuncionario funcionario={funcionario} />
    <section className="funcionario-vinculos" aria-labelledby="funcionario-vinculos-titulo" aria-busy={ocupado}>
      <div className="funcionario-vinculos-topo">
        <h3 id="funcionario-vinculos-titulo">Unidades</h3>
        <button type="button" className="funcionario-vinculos-atualizar" aria-label="Atualizar vínculos" disabled={ocupado} onClick={consultar}><Icone nome="refresh" /></button>
      </div>
      <label>Buscar unidade<input type="search" placeholder="Nome da unidade" value={busca} onChange={e => setBusca(e.target.value)} /></label>
      <p>As alterações são salvas individualmente. Reservas futuras podem impedir a desativação.</p>
      {erro && <p role="alert">{erro}</p>}{mensagem && <p role="status">{mensagem}</p>}
      {incerto && <p role="status">Resultado não confirmado. Consulte os vínculos antes de continuar.</p>}
      {ocupado && <p role="status">Consultando ou atualizando vínculos…</p>}
      <div className="funcionario-vinculos-grupos" tabIndex={0} role="region" aria-label="Unidades e vínculos">
        {grupos.map(({ titulo, itens }) => {
          const visiveis = itens.filter(u => u.filial.nome.toLocaleLowerCase().includes(termo));
          return <section key={titulo}>
            <h4>{titulo} <span>{termo ? visiveis.length + ' de ' : ''}{itens.length}</span></h4>
            {visiveis.length > 0 ? <ul>{visiveis.map(({ filial, consultada, vinculo }) => {
              const ativo = vinculo?.ativo ?? false;
              return <li key={filial.id}><Icone nome="location_on" /><div><strong>{filial.nome}</strong>
                {vinculo ? <small className="funcionario-situacao" data-ativo={ativo}>{ativo ? 'Vínculo ativo' : 'Vínculo inativo'}</small>
                  : <small>{consultada ? 'Sem vínculo' : ocupado ? 'Consultando…' : 'Consulta indisponível'}</small>}
              </div>
              {consultada && <button type="button" disabled={ocupado || incerto || (!ativo && !funcionario.ativo)} onClick={() => void alterar(filial, !ativo)}>
                {ativo ? 'Desativar vínculo' : vinculo ? 'Reativar vínculo' : 'Vincular'}
              </button>}</li>;
            })}</ul> : <p>{termo ? 'Nenhuma unidade encontrada.' : 'Nenhuma unidade neste grupo.'}</p>}
          </section>;
        })}
      </div>
    </section>
    <footer className="funcionario-modal-rodape"><button type="button" onClick={fechar}>Fechar</button></footer>
  </>;
}

export function Funcionarios() {
  const usuario = useUsuario();
  if (!podeGerenciarFuncionarios(usuario)) return <p role="alert">Somente administradores podem gerenciar funcionários.</p>;
  return <GestaoFuncionarios />;
}

function RecuperarAcesso({ funcionario, cancelar, concluir }: {
  funcionario: Funcionario; cancelar: () => void; concluir: () => void;
}) {
  const [senha, setSenha] = useState('');
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  const trava = useRef(false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (trava.current) return;
    const dados = new FormData(evento.currentTarget);
    trava.current = true;
    setSalvando(true);
    setErro('');
    try {
      await recuperarFuncionario(funcionario.id, String(dados.get('senhaAtual')), senha, String(dados.get('motivo')).trim());
      concluir();
    } catch (falha) {
      setErro(mensagemErro(falha, 'Não foi possível recuperar o acesso.'));
    } finally {
      trava.current = false;
      setSalvando(false);
    }
  }
  return <form className="funcionario-form funcionario-recuperacao" onSubmit={salvar} aria-busy={salvando}>
    <header className="funcionario-modal-cabecalho"><Icone nome="lock" /><div><h2>Recuperar acesso</h2>
      <p>Confirme sua identidade para redefinir a senha do funcionário.</p></div>
      <button type="button" aria-label="Fechar recuperação de acesso" disabled={salvando} onClick={cancelar}><Icone nome="close" /></button>
    </header>
    <IdentidadeFuncionario funcionario={funcionario} />
    {erro && <p role="alert">{erro}</p>}
    <fieldset disabled={salvando}>
      <div className="recuperacao-senha grid"><label htmlFor="funcionario-senha-admin">Sua senha de administrador</label>
        <div className="recuperacao-input flex items-center">
          <input id="funcionario-senha-admin" name="senhaAtual" type={senhaVisivel ? 'text' : 'password'} autoComplete="current-password" required />
          <button type="button" aria-controls="funcionario-senha-admin" aria-pressed={senhaVisivel} aria-label={senhaVisivel ? 'Ocultar senha de administrador' : 'Mostrar senha de administrador'} onClick={() => setSenhaVisivel(!senhaVisivel)}><Icone nome={senhaVisivel ? 'visibility_off' : 'visibility'} /></button>
        </div>
      </div>
      <NovaSenha recuperar valor={senha} alterar={setSenha} minimo={15} />
      <label>Motivo da recuperação<input name="motivo" minLength={10} maxLength={250} required /></label>
    </fieldset>
    <p className="funcionario-aviso"><Icone nome="info" />As sessões do funcionário serão encerradas. Entregue a nova senha por um canal interno seguro.</p>
    <footer className="funcionario-modal-rodape">
      <button className="funcionario-recuperacao-cancelar" type="button" disabled={salvando} onClick={cancelar}>Cancelar</button>
      <button type="submit" disabled={salvando}>{salvando ? 'Redefinindo…' : 'Redefinir senha'}</button>
    </footer>
  </form>;
}

function IdentidadeFuncionario({ funcionario, editar }: { funcionario: Funcionario; editar?: () => void }) {
  return <div className="funcionario-identidade">
    <span className="clientes-avatar" aria-hidden="true">{iniciaisAgenda(funcionario.nome)}</span>
    <div><h3>{funcionario.nome}</h3><p>{nomesPerfil[funcionario.perfil]}{editar && <> · {funcionario.ativo ? 'Ativo' : 'Inativo'}</>}</p></div>
    {editar && <button type="button" onClick={editar}><Icone nome="edit" />Editar</button>}
  </div>;
}

type TipoConfiguracao = 'servicos' | 'comissoes';
type AbaPerfil = 'geral' | TipoConfiguracao | 'filiais';

function profissionalAplicavel(funcionario: Funcionario) {
  return ['barbeiro', 'barbeiro_chefe'].includes(funcionario.perfil);
}

function useVinculosFuncionario(id: string, filiais: Filial[], compartilhados?: ConsultasPerfil['vinculos']) {
  const { versao } = useFilial();
  const locais = useMemo(() => new Map<string, ConsultaPerfil<VinculoFuncionario | null>>(), [id, versao]);
  const consultas = compartilhados ?? locais;
  const chave = filiais.map(f => f.id).sort().join(',');
  const [tentativa, setTentativa] = useState(0);
  const [, atualizar] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    const ids = chave ? chave.split(',') : [];
    const pendentes = ids.filter(filialId => !consultas.has(filialId));
    void Promise.resolve().then(async () => {
      if (c.signal.aborted || !pendentes.length) return;
      await Promise.all(pendentes.map(async filialId => {
        try {
          const registros = await listarVinculos(filialId, c.signal);
          const dados = registros.find(v => v.usuario_id === id) ?? null;
          if (!c.signal.aborted) consultas.set(filialId, { dados });
        } catch (falha) {
          if (!c.signal.aborted) consultas.set(filialId, { erro: mensagemErro(falha, 'Não foi possível consultar o vínculo.') });
        }
      }));
      if (!c.signal.aborted) atualizar(n => n + 1);
    });
    return () => c.abort();
  }, [id, chave, consultas, tentativa]);
  const vinculos = filiais.flatMap(f => {
    const dados = consultas.get(f.id)?.dados;
    return dados === undefined ? [] : [[f.id, dados] as const];
  });
  const erros = filiais.filter(f => consultas.get(f.id)?.erro);
  function tentarNovamente() {
    erros.forEach(f => consultas.delete(f.id));
    setTentativa(n => n + 1);
  }
  return {
    vinculos: Object.fromEntries(vinculos),
    erro: erros.length > 0,
    pendente: filiais.some(f => !consultas.has(f.id)),
    tentarNovamente,
  };
}

function BloqueioProfissional({ funcionario, filial, vinculos, pendente, tentarNovamente, gerenciar }: {
  funcionario: Funcionario; filial?: Filial; vinculos: ReturnType<typeof useVinculosFuncionario>['vinculos'];
  pendente: boolean; tentarNovamente: () => void; gerenciar: () => void;
}) {
  if (funcionario.ativo && filial && pendente && vinculos[filial.id] === undefined) return <CarregandoPerfil rotulo="Consultando vínculos" linhas={1} />;
  const mensagem = !funcionario.ativo ? 'Ative o cadastro do profissional para usar esta configuração.'
    : !filial ? 'Selecione uma filial ativa no painel para consultar esta configuração.'
    : vinculos?.[filial.id] === undefined ? 'Não foi possível confirmar o vínculo nesta filial.'
    : 'Para usar esta configuração, vincule o profissional à filial ' + filial.nome + '.';
  const falha = funcionario.ativo && filial && vinculos[filial.id] === undefined;
  return <div className="funcionario-config-bloqueada"><p role={falha ? 'alert' : undefined}>{mensagem}</p>
    {falha && <button type="button" onClick={tentarNovamente}>Tentar novamente</button>}
    {funcionario.ativo && <button type="button" onClick={gerenciar}><Icone nome="location_on" />Gerenciar filiais</button>}
  </div>;
}

function ConfiguracaoAtalho({ tipo, funcionario, filiais, filial, fechar, gerenciar, consultas }: {
  tipo: TipoConfiguracao; funcionario: Funcionario; filiais: Filial[]; filial?: Filial;
  fechar: () => void; gerenciar: () => void; consultas?: ConsultasPerfil;
}) {
  const consulta = useVinculosFuncionario(funcionario.id, filiais, consultas?.vinculos);
  const { vinculos } = consulta;
  const permitido = funcionario.ativo && filial && vinculos?.[filial.id]?.ativo;
  if (permitido && tipo === 'servicos') return <EditorRestricoes filial={filial} funcionario={funcionario} fechar={fechar} consulta={consultas?.servicos} />;
  return <>
    <header className="funcionario-modal-cabecalho"><div><h2>{tipo === 'servicos' ? 'Configurar serviços' : 'Configurar comissões'}</h2><p>{funcionario.nome}</p></div>
      <button type="button" className="funcionario-atalho-voltar" aria-label="Voltar à edição" onClick={fechar}><Icone nome="close" /></button>
    </header>
    {permitido ? <ComissoesFuncionario key={filial.id} profissionalId={funcionario.id} consulta={consultas?.comissoes} />
      : <BloqueioProfissional funcionario={funcionario} filial={filial} {...consulta} gerenciar={gerenciar} />}
  </>;
}

function PerfilFuncionario({ funcionario, filiais, filial, aba, mudarAba, editar, gerenciar, expediente, servicos, recuperar, consultas }: {
  funcionario: Funcionario; filiais: Filial[]; filial?: Filial; aba: AbaPerfil; mudarAba: (aba: AbaPerfil) => void;
  editar: () => void; gerenciar: () => void; expediente: () => void; servicos: () => void; recuperar: () => void; consultas: ConsultasPerfil;
}) {
  const id = useId();
  const consulta = useVinculosFuncionario(funcionario.id, filiais, consultas.vinculos);
  const { vinculos } = consulta;
  const profissional = profissionalAplicavel(funcionario);
  const disponivel = profissional && funcionario.ativo && filial && vinculos?.[filial.id]?.ativo;
  const podeRecuperar = funcionario.ativo && funcionario.perfil !== 'admin' && funcionario.email_confirmado_em === null;
  const abas: { id: AbaPerfil; titulo: string }[] = [{ id: 'geral', titulo: 'Visão geral' }];
  if (profissional) abas.push({ id: 'servicos', titulo: 'Serviços' }, { id: 'comissoes', titulo: 'Comissões' });
  abas.push({ id: 'filiais', titulo: 'Filiais' });
  const atual = abas.some(a => a.id === aba) ? aba : 'geral';
  const [visitouServicos, setVisitouServicos] = useState(false);
  const [, atualizarResumo] = useState(0);
  const aoConsultar = useCallback(() => atualizarResumo(n => n + 1), []);
  useEffect(() => { if (atual === 'servicos') setVisitouServicos(true); }, [atual]);
  const bloqueio = <BloqueioProfissional funcionario={funcionario} filial={filial} {...consulta} gerenciar={gerenciar} />;
  return <>
    <IdentidadeFuncionario funcionario={funcionario} editar={editar} />
    <div className="cliente-drawer-abas" role="tablist" aria-label="Conteúdo do perfil" onKeyDown={e => {
      const movimento = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (movimento === undefined && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      const indice = abas.findIndex(a => a.id === atual);
      const destino = abas[e.key === 'Home' ? 0 : e.key === 'End' ? abas.length - 1 : (indice + (movimento ?? 0) + abas.length) % abas.length];
      mudarAba(destino.id);
      document.getElementById(id + '-' + destino.id)?.focus();
    }}>
      {abas.map(a => <button key={a.id} id={id + '-' + a.id} type="button" role="tab" aria-controls={id + '-painel'}
        tabIndex={atual === a.id ? 0 : -1} aria-selected={atual === a.id} onClick={() => mudarAba(a.id)}>{a.titulo}</button>)}
    </div>
    <div role="tabpanel" id={id + '-painel'} aria-labelledby={id + '-' + atual} tabIndex={0}>
      {atual === 'geral' && <VisaoGeralFuncionario funcionario={funcionario} profissional={profissional} filial={filial}
        filiais={filiais} vinculos={vinculos} pendente={consulta.pendente} erroVinculos={consulta.erro}
        disponivel={!!disponivel} consultas={consultas} mudarAba={destino => { mudarAba(destino); document.getElementById(id + '-' + destino)?.focus(); }}
        expediente={expediente} recuperar={podeRecuperar ? recuperar : undefined} bloqueio={bloqueio} />}
      {disponivel && <div hidden={atual !== 'comissoes'}>
        <ComissoesFuncionario key={filial.id} profissionalId={funcionario.id} funcionarioNome={funcionario.nome}
          resumo={atual !== 'comissoes'} consulta={consultas.comissoes} aoConsultar={aoConsultar} />
      </div>}
      {(atual === 'servicos' || visitouServicos) && disponivel && <div hidden={atual !== 'servicos'}>
        <EditorRestricoes key={filial.id} filial={filial} funcionario={funcionario} editar={servicos} consulta={consultas.servicos} aoConsultar={aoConsultar} />
      </div>}
      {atual === 'servicos' && !disponivel && bloqueio}
      {atual === 'comissoes' && !disponivel && bloqueio}
      {atual === 'filiais' && <FiliaisPerfil filiais={filiais} selecionada={filial?.id} {...consulta} gerenciar={gerenciar} />}
    </div>
  </>;
}

const tamanhoPagina = 10;

function GestaoFuncionarios() {
  const usuario = useUsuario(); const { filiais, filialId, versao: versaoFilial } = useFilial();
  const [itens, setItens] = useState<Funcionario[]>([]);
  const [erro, setErro] = useState(''); const [ocupado, setOcupado] = useState(true);
  const [versao, setVersao] = useState(0); const [busca, setBusca] = useState(''); const [estado, setEstado] = useState('todos');
  const [filtroPerfil, setFiltroPerfil] = useState('todos');
  const [pagina, setPagina] = useState(1);
  const [servicos, setServicos] = useState<Funcionario | null>(null);
  const [aba, setAba] = useState<AbaPerfil>('geral');
  const [atalho, setAtalho] = useState<TipoConfiguracao | null>(null);
  const [filiaisAtalho, setFiliaisAtalho] = useState(false);
  const edicao = useRef<HTMLDivElement>(null);
  const retornoAtalho = useRef<HTMLElement | null>(null);
  const filialAtual = filiais.find(f => f.id === filialId);
  const [formulario, setFormulario] = useState<{ funcionario?: Funcionario } | null>(null);
  const [vinculos, setVinculos] = useState<Funcionario | null>(null); const [sucesso, setSucesso] = useState('');
  const [recuperacao, setRecuperacao] = useState<Funcionario | null>(null);
  const [jornada, setJornada] = useState<Funcionario | null>(null);
  const [perfil, setPerfil] = useState<Funcionario | null>(null);
  const perfilId = perfil?.id;
  const unidadesAutorizadas = filiais.map(f => f.id).sort().join(',');
  const escopoPerfil = JSON.stringify([usuario.id, usuario.perfil, perfilId, filialId, versaoFilial, unidadesAutorizadas]);
  const consultasPerfil = useMemo(() => criarConsultasPerfil(escopoPerfil), [escopoPerfil]);
  function alterarVinculoPerfil(id: string, atual?: VinculoFuncionario) {
    if (atual) consultasPerfil.vinculos.set(id, { dados: atual });
    else consultasPerfil.vinculos.delete(id);
    if (id === filialId && !atual?.ativo) {
      delete consultasPerfil.servicos.dados; delete consultasPerfil.servicos.erro;
      delete consultasPerfil.comissoes.dados; delete consultasPerfil.comissoes.erro;
    }
  }
  const perfilAtual = perfil ? itens.find(f => f.id === perfil.id) ?? perfil : null;
  useEffect(() => {
    const controller = new AbortController();
    listarFuncionarios(controller.signal).then(dados => { if (!controller.signal.aborted) { setItens(dados); setErro(''); } })
      .catch(falha => { if (!controller.signal.aborted) setErro(mensagemErro(falha, 'Não foi possível carregar funcionários')); })
      .finally(() => { if (!controller.signal.aborted) setOcupado(false); });
    return () => controller.abort();
  }, [versao]);
  useEffect(() => {
    if (atalho) {
      const seletor = filiaisAtalho ? '.funcionario-atalho-filiais-fechar'
        : '.funcionario-atalho-voltar, .funcionario-servicos-cancelar';
      edicao.current?.querySelector<HTMLButtonElement>(seletor)?.focus({ preventScroll: true });
    } else if (retornoAtalho.current?.isConnected) {
      retornoAtalho.current.focus({ preventScroll: true });
      retornoAtalho.current = null;
    }
  }, [atalho, filiaisAtalho]);
  function atualizarLista() { setOcupado(true); setVersao(n => n + 1); }
  function abrirPerfil(funcionario: Funcionario) { setAba('geral'); setPerfil(funcionario); }
  function fechar() { setFormulario(null); atualizarLista(); }
  function fecharVinculos() { setVinculos(null); }
  const filtrados = itens.filter(f => `${f.nome} ${f.email}`.toLocaleLowerCase().includes(busca.toLocaleLowerCase()) && (estado === 'todos' || f.ativo === (estado === 'ativos')) && (filtroPerfil === 'todos' || f.perfil === filtroPerfil));
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / tamanhoPagina));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const inicio = (paginaAtual - 1) * tamanhoPagina;
  const visiveis = filtrados.slice(inicio, inicio + tamanhoPagina);
  const filtrando = !!busca || estado !== 'todos' || filtroPerfil !== 'todos';
  return <section className="funcionarios funcionarios-pagina clientes-pagina" aria-labelledby="funcionarios-titulo"><header className="clientes-topo"><div><h1 id="funcionarios-titulo">Funcionários</h1>
    <p>Gerencie a equipe e os acessos da barbearia.</p><p className="clientes-unidade-ativa"><Icone nome="location_on" />{filiais.find(f => f.id === filialId)?.nome}</p></div>
    <div className="clientes-topo-acoes">{filialId && <AlertasEstoque filialId={filialId} compacto />}
    <button className="clientes-primario" disabled={!!formulario || !!vinculos || !!recuperacao || ocupado || !filiais.length} onClick={() => { setSucesso(''); setFormulario({}); }}><Icone nome="add" />Novo funcionário</button></div></header>
    {recuperacao && <ClienteOverlay rotulo="Recuperar acesso" fechar={() => document.querySelector<HTMLButtonElement>('.funcionario-recuperacao-cancelar')?.click()}><div className="funcionarios funcionario-overlay-conteudo"><RecuperarAcesso key={recuperacao.id} funcionario={recuperacao}
      cancelar={() => setRecuperacao(null)} concluir={() => {
        setRecuperacao(null);
        setSucesso('Senha redefinida e sessões do funcionário encerradas.');
      }} /></div></ClienteOverlay>}
    {sucesso && <p role="status">{sucesso}</p>}
    {jornada && <Jornada funcionario={jornada} fechar={() => setJornada(null)} />}
    {formulario && <ClienteOverlay rotulo={filiaisAtalho ? 'Gerenciar filiais' : atalho === 'servicos' ? 'Configurar serviços' : atalho === 'comissoes' ? 'Configurar comissões' : formulario.funcionario ? 'Editar funcionário' : 'Cadastrar funcionário'} fechar={() => {
      const alvo = filiaisAtalho ? '.funcionario-atalho-filiais-fechar'
        : atalho ? '.funcionario-servicos-cancelar, .funcionario-atalho-voltar' : '.funcionario-fechar';
      document.querySelector<HTMLButtonElement>('.funcionario-overlay-conteudo ' + alvo)?.click();
    }}><div ref={edicao} className="funcionarios funcionario-overlay-conteudo">
      <div hidden={!!atalho}><FormFuncionario key={formulario.funcionario?.id ?? 'novo'} funcionario={formulario.funcionario} filiais={filiais}
        proprio={formulario.funcionario?.id === usuario.id} configurar={tipo => { retornoAtalho.current = document.activeElement as HTMLElement; setAtalho(tipo); }} aoCancelar={fechar}
        aoSalvar={() => { fechar(); setSucesso('Funcionário salvo com sucesso.'); }} /></div>
      {formulario.funcionario && atalho && (filiaisAtalho
        ? <><header className="funcionario-modal-cabecalho"><h2>Gerenciar filiais</h2>
          <button type="button" className="funcionario-atalho-filiais-fechar" aria-label="Voltar à configuração" onClick={() => setFiliaisAtalho(false)}><Icone nome="close" /></button>
        </header><Vinculos key={filiais.map(f => f.id).join(':')} funcionario={formulario.funcionario} filiais={filiais} fechar={() => setFiliaisAtalho(false)}
          consultas={formulario.funcionario.id === perfilId ? consultasPerfil.vinculos : undefined}
          alterarConsulta={formulario.funcionario.id === perfilId ? alterarVinculoPerfil : undefined} /></>
        : <ConfiguracaoAtalho key={atalho} tipo={atalho} funcionario={formulario.funcionario} filiais={filiais} filial={filialAtual}
          fechar={() => setAtalho(null)} gerenciar={() => setFiliaisAtalho(true)} consultas={formulario.funcionario.id === perfilId ? consultasPerfil : undefined} />)}
    </div></ClienteOverlay>}
    {vinculos && <ClienteOverlay rotulo="Gerenciar filiais" fechar={fecharVinculos}><div className="funcionarios funcionario-overlay-conteudo"><header className="funcionario-modal-cabecalho"><h2>Gerenciar filiais</h2><button aria-label="Fechar vínculos" onClick={fecharVinculos}><Icone nome="close" /></button></header><Vinculos key={vinculos.id + ':' + filiais.map(f => f.id).join(':')} funcionario={vinculos} filiais={filiais} fechar={fecharVinculos}
      consultas={vinculos.id === perfilId ? consultasPerfil.vinculos : undefined} alterarConsulta={vinculos.id === perfilId ? alterarVinculoPerfil : undefined} /></div></ClienteOverlay>}
    {servicos && filialAtual && <ClienteOverlay rotulo="Configurar serviços" fechar={() => document.querySelector<HTMLButtonElement>('.funcionario-servicos-cancelar')?.click()}>
      <div className="funcionarios funcionario-overlay-conteudo"><EditorRestricoes key={`${filialAtual.id}:${servicos.id}`} filial={filialAtual} funcionario={servicos} consulta={servicos.id === perfilId ? consultasPerfil.servicos : undefined} fechar={() => setServicos(null)} /></div>
    </ClienteOverlay>}
    {perfilAtual && !formulario && !vinculos && !jornada && !recuperacao && !servicos && <ClienteOverlay drawer rotulo="Perfil do funcionário" fechar={() => setPerfil(null)}><div className="funcionarios funcionario-overlay-conteudo funcionario-perfil-drawer">
      <header className="funcionario-modal-cabecalho"><h2>Perfil do funcionário</h2><button aria-label="Fechar perfil" onClick={() => setPerfil(null)}><Icone nome="close" /></button></header>
      <PerfilFuncionario key={consultasPerfil.escopo} consultas={consultasPerfil} funcionario={perfilAtual} filiais={filiais} filial={filialAtual} aba={aba} mudarAba={setAba} editar={() => setFormulario({ funcionario: perfilAtual })} gerenciar={() => setVinculos(perfilAtual)}
        expediente={() => setJornada(perfilAtual)} servicos={() => setServicos(perfilAtual)} recuperar={() => setRecuperacao(perfilAtual)} /></div></ClienteOverlay>}
    <div className="clientes-painel"><div className="clientes-ferramentas">
      <div className="clientes-pesquisa"><Icone nome="search" /><input aria-label="Buscar nome ou e-mail" placeholder="Buscar por nome ou e-mail..." type="search" value={busca} onChange={e => { setBusca(e.target.value); setPagina(1); }} />
        {busca && <button className="clientes-icone" title="Limpar busca" aria-label="Limpar busca" onClick={() => { setBusca(''); setPagina(1); }}><Icone nome="close" /></button>}</div>
      <div className="clientes-ferramentas-acoes"><SeletorOpcoes rotulo="Situação" selecionado={estado} alterar={valor => { setEstado(valor); setPagina(1); }} compacto
        opcoes={[{id:'todos',nome:'Todas as situações'},{id:'ativos',nome:'Ativos'},{id:'inativos',nome:'Inativos'}]} />
      <SeletorOpcoes rotulo="Perfil de acesso" selecionado={filtroPerfil} alterar={valor => { setFiltroPerfil(valor); setPagina(1); }} compacto
        opcoes={[{ id: 'todos', nome: 'Todos os perfis' }, ...Object.entries(nomesPerfil).map(([id, nome]) => ({ id, nome }))]} />
      <button className="clientes-icone" title="Atualizar lista" aria-label="Atualizar lista" disabled={ocupado || !!formulario || !!vinculos} onClick={atualizarLista}><Icone nome="refresh" /></button></div></div>
    {erro && <p role="alert">{erro}</p>}{ocupado && <p role="status">Carregando funcionários…</p>}
    <div className="funcionarios-tabela" tabIndex={0} role="region" aria-label="Lista de funcionários" aria-busy={ocupado}><table className="clientes-tabela"><thead><tr><th scope="col">Funcionário</th><th scope="col">Perfil</th><th scope="col">Situação</th><th scope="col">Ações</th></tr></thead><tbody>
      {visiveis.map(f => <tr key={f.id}><th scope="row"><div className="clientes-pessoa"><span className="clientes-avatar" aria-hidden="true">{iniciaisAgenda(f.nome)}</span><div><button className="funcionario-nome" onClick={() => abrirPerfil(f)}>{f.nome}</button><span className="funcionario-email">{f.email}</span></div></div></th><td className="funcionario-perfil">{nomesPerfil[f.perfil]}</td><td><span className="funcionario-situacao" data-ativo={f.ativo}>{f.ativo ? 'Ativo' : 'Inativo'}</span></td><td className="funcionario-acoes">
        <button className="clientes-icone" title="Visualizar perfil" aria-label={`Ver perfil de ${f.nome}`} onClick={() => abrirPerfil(f)}><Icone nome="visibility" /></button>
        <button className="clientes-icone" title="Editar / atividade" disabled={!!formulario || !!vinculos || !!recuperacao} aria-label={`Editar ${f.nome}`} onClick={() => { setSucesso(''); setFormulario({ funcionario: f }); }}><Icone nome="edit" /></button>
        <button className="clientes-icone" title="Gerenciar filiais" disabled={!!formulario || !!vinculos || !!recuperacao} aria-label={`Filiais de ${f.nome}`} onClick={() => setVinculos(f)}><Icone nome="location_on" /></button>
        {f.ativo && f.perfil !== 'admin' && f.email_confirmado_em === null &&
          <button className="clientes-icone" title="Recuperar acesso" aria-label={`Recuperar acesso de ${f.nome}`} disabled={!!formulario || !!vinculos || !!recuperacao}
            onClick={() => { setSucesso(''); setRecuperacao(f); }}><Icone nome="lock" /></button>}
        {f.ativo && ['barbeiro', 'barbeiro_chefe'].includes(f.perfil) && <button className="clientes-icone" title="Jornada" aria-label={`Jornada de ${f.nome}`} disabled={!!formulario || !!vinculos || !!recuperacao} onClick={() => setJornada(f)}><Icone nome="schedule" /></button>}</td></tr>)}
    </tbody></table></div>
    {!ocupado && !erro && !filtrados.length && <div className="clientes-estado"><Icone nome="group" /><strong>{filtrando ? 'Nenhum funcionário encontrado' : 'Nenhum funcionário cadastrado'}</strong><p>{filtrando ? 'Revise a pesquisa ou os filtros selecionados.' : 'Use Novo funcionário para cadastrar a equipe.'}</p></div>}
    {erro && <div className="clientes-estado"><button disabled={ocupado} onClick={atualizarLista}><Icone nome="refresh" />Tentar novamente</button></div>}
    <footer className="clientes-rodape funcionario-paginacao">
      <span role="status">{ocupado ? 'Atualizando funcionários…' : erro ? 'Listagem indisponível' : filtrados.length
        ? `Mostrando ${inicio + 1}–${inicio + visiveis.length} de ${filtrados.length} ${filtrados.length === 1 ? 'funcionário' : 'funcionários'}`
        : '0 funcionários encontrados'}</span>
      {!erro && totalPaginas > 1 && <nav aria-label="Paginação de funcionários">
        <button type="button" aria-label="Página anterior" disabled={paginaAtual === 1} onClick={() => setPagina(paginaAtual - 1)}><Icone nome="chevron_left" /></button>
        {Array.from({ length: totalPaginas }, (_, i) => i + 1).map(numero =>
          <button type="button" key={numero} aria-label={`Página ${numero}`} aria-current={numero === paginaAtual ? 'page' : undefined} onClick={() => setPagina(numero)}>{numero}</button>)}
        <button type="button" aria-label="Próxima página" disabled={paginaAtual === totalPaginas} onClick={() => setPagina(paginaAtual + 1)}><Icone nome="chevron_right" /></button>
      </nav>}
    </footer></div>
  </section>;
}
