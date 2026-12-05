import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { NovaSenha } from '../../components/NovaSenha';
import { Icone } from '../../components/Icone';
import { ClienteOverlay } from '../unidade/ClienteOverlay';
import { consultarDispositivos, revogarDispositivos, trocarSenhaEquipe } from '../../services/auth';
import type { DispositivoConfiavel } from '../../services/auth';
import { mensagemErro } from '../../services/erros';
import { nomesPerfil, useUsuario } from '../../services/usuario';
import { useFilial } from '../../services/filialEstado';
import { podeGerenciarFuncionarios } from '../../services/funcionarios';
import '../unidade/ListagemClientes.css';
import '../unidade/ClienteOverlay.css';
import './Perfil.css';

function dataFormatada(valor: string | null | undefined, horario = false) {
  if (!valor) return 'Não informado';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return 'Não informado';
  return horario ? data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : data.toLocaleDateString('pt-BR');
}

export function Perfil() {
  const usuario = useUsuario();
  const { confirmarEmail } = useOutletContext<{ confirmarEmail?: () => void }>();
  const contexto = useFilial();
  const [aba, setAba] = useState<'conta' | 'seguranca'>('conta');
  const [senhaAberta, setSenhaAberta] = useState(false);
  const nome = usuario.nome || usuario.email;
  const partes = nome.trim().split(/\s+/);
  const iniciais = ((partes[0]?.[0] ?? '') + (partes.length > 1 ? partes.at(-1)?.[0] ?? '' : '')).toLocaleUpperCase('pt-BR');
  const filial = contexto.carregando ? 'Consultando filial…' : contexto.erro ? 'Filial indisponível'
    : contexto.filiais.find(f => f.id === contexto.filialId)?.nome ?? 'Nenhuma filial selecionada';
  const confirmado = typeof usuario.email_confirmado_em === 'string' && !!usuario.email_confirmado_em;
  const emailConhecido = usuario.email_confirmado_em !== undefined;

  return <section className="clientes-unidade clientes-pagina meu-perfil">
    <header className="clientes-topo"><div><h1>Meu perfil</h1><p>Consulte seus dados e gerencie a segurança da sua conta.</p></div></header>
    <section className="perfil-identificacao" aria-label="Identificação da conta">
      <span className="perfil-avatar" aria-hidden="true">{iniciais}</span>
      <div className="perfil-identidade"><h2>{nome}</h2><p>{nomesPerfil[usuario.perfil]}</p><span><Icone nome="location_on" />{filial}</span></div>
      <span className={`perfil-badge ${usuario.ativo ? 'perfil-badge-positivo' : 'perfil-badge-neutro'}`}><i aria-hidden="true" />Conta {usuario.ativo ? 'ativa' : 'inativa'}</span>
    </section>
    <div className="perfil-abas" role="tablist" aria-label="Meu perfil" onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const destino = event.key === 'Home' ? 'conta' : event.key === 'End' ? 'seguranca' : aba === 'conta' ? 'seguranca' : 'conta';
      setAba(destino); document.getElementById(`perfil-aba-${destino}`)?.focus();
    }}>
      <button type="button" id="perfil-aba-conta" role="tab" aria-controls="perfil-conta" tabIndex={aba === 'conta' ? 0 : -1} aria-selected={aba === 'conta'} onClick={() => setAba('conta')}><Icone nome="person" />Minha conta</button>
      <button type="button" id="perfil-aba-seguranca" role="tab" aria-controls="perfil-seguranca" tabIndex={aba === 'seguranca' ? 0 : -1} aria-selected={aba === 'seguranca'} onClick={() => setAba('seguranca')}><Icone nome="shield" />Segurança</button>
    </div>
    <section id="perfil-conta" role="tabpanel" aria-labelledby="perfil-aba-conta" hidden={aba !== 'conta'} className="perfil-painel">
      <header className="perfil-secao-topo"><div><h2>Dados da conta</h2><p>Informações do seu cadastro na barbearia.</p></div><span className="perfil-somente-leitura"><Icone nome="lock" />Somente leitura</span></header>
      <dl className="perfil-dados">
        <div><dt>Nome</dt><dd>{usuario.nome || 'Não informado'}</dd></div>
        <div><dt>E-mail</dt><dd>{usuario.email || 'Não informado'}</dd></div>
        <div><dt>Telefone</dt><dd>{usuario.telefone || 'Não informado'}</dd></div>
        <div><dt>Data de cadastro</dt><dd>{dataFormatada(usuario.data_cadastro)}</dd></div>
      </dl>
      <p className="perfil-nota"><Icone nome="info" />{podeGerenciarFuncionarios(usuario)
        ? 'Você pode atualizar seus dados cadastrais na página Funcionários.'
        : 'Para atualizar seus dados cadastrais, entre em contato com a administração.'}</p>
    </section>
    <div id="perfil-seguranca" role="tabpanel" aria-labelledby="perfil-aba-seguranca" hidden={aba !== 'seguranca'} className="perfil-seguranca">
      <section className="perfil-painel perfil-senha-card" aria-labelledby="perfil-senha-titulo">
        <div className="perfil-card-icone"><Icone nome="key" /></div><div><h2 id="perfil-senha-titulo">Senha de acesso</h2><p>Use uma senha única para proteger sua conta.</p><small>Após a alteração, será necessário entrar novamente.</small></div>
        <button type="button" onClick={() => setSenhaAberta(true)}><Icone nome="lock" />Alterar senha</button>
      </section>
      <div className="perfil-seguranca-estados">
        <section className="perfil-painel" aria-labelledby="perfil-email-titulo"><header className="perfil-secao-topo"><h2 id="perfil-email-titulo"><Icone nome="mail" />Confirmação de e-mail</h2><span className={`perfil-badge ${confirmado ? 'perfil-badge-positivo' : 'perfil-badge-neutro'}`}>{confirmado ? 'Confirmado' : emailConhecido ? 'Pendente' : 'Não informado'}</span></header>
          <p>{usuario.email}</p><small>{confirmado ? `Confirmado em ${dataFormatada(usuario.email_confirmado_em)}.` : emailConhecido ? 'Confirme o endereço para comprovar que ele pertence a você.' : 'O estado de confirmação não foi informado.'}</small>
          {!confirmado && emailConhecido && confirmarEmail && <button className="perfil-confirmar-email" type="button" onClick={confirmarEmail}>Confirmar e-mail</button>}
        </section>
        <section className="perfil-painel" aria-labelledby="perfil-2fa-titulo"><header className="perfil-secao-topo"><h2 id="perfil-2fa-titulo"><Icone nome="shield" />Verificação em duas etapas</h2><span className={`perfil-badge ${usuario.perfil === 'admin' ? 'perfil-badge-positivo' : 'perfil-badge-neutro'}`}>{usuario.perfil === 'admin' ? 'Obrigatória' : 'Não exigida'}</span></header>
          <p>{usuario.perfil === 'admin' ? 'Proteção adicional por código enviado ao seu e-mail.' : 'Seu perfil de acesso não exige a etapa adicional por código.'}</p>
          <small>{usuario.perfil === 'admin' ? 'Dispositivos confiáveis seguem as regras de autorização e expiração da conta.' : 'As regras de segurança são definidas pelo sistema.'}</small>
        </section>
      </div>
      {usuario.perfil === 'admin' && <DispositivosConfiaveis />}
    </div>
    {senhaAberta && <AlterarSenha aoFechar={() => setSenhaAberta(false)} />}
  </section>;
}

function AlterarSenha({ aoFechar }: { aoFechar: () => void }) {
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const enviando = useRef(false);
  async function trocar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current) return;
    const atual = String(new FormData(evento.currentTarget).get('senhaAtual'));
    enviando.current = true; setSalvando(true); setErro('');
    try { await trocarSenhaEquipe(atual, senha); }
    catch (falha) { setErro(mensagemErro(falha, 'Não foi possível trocar a senha.')); }
    finally { enviando.current = false; setSalvando(false); }
  }
  const fechar = () => { if (!enviando.current) aoFechar(); };
  return <ClienteOverlay rotulo="Alterar senha" fechar={fechar}>
    <form className="perfil-modal" onSubmit={trocar} aria-busy={salvando}>
      <header><div><h2>Alterar senha</h2><p>Atualize a senha de acesso à sua conta.</p></div><button className="perfil-modal-fechar" type="button" aria-label="Fechar alteração de senha" disabled={salvando} onClick={fechar}><Icone nome="close" /></button></header>
      <div className="perfil-modal-conteudo"><p className="perfil-informativo"><Icone nome="info" />Após a troca, entre novamente com a nova senha.</p>
        <fieldset disabled={salvando}><label className="perfil-campo">Senha atual<input type="password" name="senhaAtual" autoComplete="current-password" maxLength={128} required /></label>
          <NovaSenha valor={senha} alterar={setSenha} minimo={15} />
        </fieldset>
        {erro && <p className="perfil-erro" role="alert">{erro}</p>}
      </div>
      <footer><button type="button" disabled={salvando} onClick={fechar}>Cancelar</button><button className="perfil-primario" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar nova senha'}</button></footer>
    </form>
  </ClienteOverlay>;
}

function DispositivosConfiaveis() {
  const [itens, setItens] = useState<DispositivoConfiavel[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [revisao, setRevisao] = useState(0);
  const [confirmacao, setConfirmacao] = useState<{ id?: string; atual: boolean } | null>(null);
  const enviando = useRef(false);
  useEffect(() => {
    let ativo = true;
    consultarDispositivos().then(
      dispositivos => { if (ativo) { setItens(dispositivos); setErro(''); } },
      falha => { if (ativo) setErro(mensagemErro(falha, 'Não foi possível consultar os dispositivos.')); },
    );
    return () => { ativo = false; };
  }, [revisao]);
  async function revogar() {
    if (!confirmacao || enviando.current) return;
    const { id } = confirmacao;
    enviando.current = true; setOcupado(true); setErro(''); setAviso('');
    try {
      await revogarDispositivos(id);
      setItens(atual => id ? atual?.filter(item => item.id !== id) ?? null : []);
      setAviso(id ? 'Confiança do dispositivo revogada.' : 'Confiança de todos os dispositivos revogada.');
      setConfirmacao(null);
    } catch (falha) { setErro(mensagemErro(falha, 'Não foi possível revogar os dispositivos.')); }
    finally { enviando.current = false; setOcupado(false); }
  }
  return <section className="perfil-painel" aria-labelledby="perfil-dispositivos" aria-busy={ocupado || (itens === null && !erro)}>
    <header className="perfil-secao-topo"><div><h2 id="perfil-dispositivos"><Icone nome="shield" />Dispositivos confiáveis</h2><p>Revogar a confiança faz o próximo login nesse dispositivo voltar a exigir um código.</p></div>
      {!!itens?.length && <button className="perfil-perigo-texto" type="button" disabled={ocupado} onClick={() => { setErro(''); setConfirmacao({ atual: itens.some(item => item.atual) }); }}>Revogar todos</button>}
    </header>
    {erro && !confirmacao && <div className="perfil-erro" role="alert">{erro}<button type="button" disabled={ocupado} onClick={() => { setErro(''); setRevisao(n => n + 1); }}>Tentar novamente</button></div>}
    {aviso && <p className="perfil-sucesso" role="status">{aviso}</p>}
    {itens === null && !erro && <div className="perfil-dispositivos-skeleton" role="status" aria-label="Carregando dispositivos"><span /><span /></div>}
    {itens?.length === 0 && <div className="perfil-vazio"><Icone nome="shield" /><p>Nenhum dispositivo confiável.</p><small>As autorizações aparecerão aqui quando você confiar em um dispositivo ao entrar.</small></div>}
    {!!itens?.length && <ul className="perfil-dispositivos">{itens.map(item => <li key={item.id}>
      <header><span className="perfil-card-icone"><Icone nome="devices" /></span><div className="perfil-dispositivo-identidade"><h3>{item.atual ? 'Este dispositivo' : 'Dispositivo confiável'}</h3>{item.atual && <span className="perfil-badge perfil-badge-positivo">Dispositivo atual</span>}</div></header>
      <dl><div><dt>Autorizado em</dt><dd>{dataFormatada(item.criado_em, true)}</dd></div><div><dt>Expira em</dt><dd>{dataFormatada(item.expira_em, true)}</dd></div></dl>
      <footer><button className="perfil-perigo-texto" type="button" disabled={ocupado} onClick={() => { setErro(''); setConfirmacao({ id: item.id, atual: item.atual }); }}>Revogar confiança</button></footer>
    </li>)}</ul>}
    {confirmacao && <ClienteOverlay rotulo="Revogar confiança" fechar={() => { if (!enviando.current) { setConfirmacao(null); setErro(''); } }}>
      <div className="perfil-modal"><header><div><h2>{confirmacao.id ? 'Revogar confiança?' : 'Revogar todas as autorizações?'}</h2><p>O próximo login voltará a exigir o código de verificação.</p></div><button className="perfil-modal-fechar" type="button" aria-label="Fechar confirmação" disabled={ocupado} onClick={() => { setConfirmacao(null); setErro(''); }}><Icone nome="close" /></button></header>
        <div className="perfil-modal-conteudo"><p>{confirmacao.id ? 'A autorização deste dispositivo será removida.' : 'As autorizações de todos os seus dispositivos serão removidas.'}</p>
          {confirmacao.atual && <p className="perfil-informativo"><Icone nome="info" />Esta ação inclui o dispositivo que você está usando.</p>}
          <p>Essa ação não desativa a verificação em duas etapas.</p>
          {erro && <p className="perfil-erro" role="alert">{erro}</p>}
        </div>
        <footer><button type="button" disabled={ocupado} onClick={() => { setConfirmacao(null); setErro(''); }}>Cancelar</button><button className="perfil-perigo" type="button" disabled={ocupado} onClick={() => void revogar()}>{ocupado ? 'Revogando…' : 'Revogar confiança'}</button></footer>
      </div>
    </ClienteOverlay>}
  </section>;
}
