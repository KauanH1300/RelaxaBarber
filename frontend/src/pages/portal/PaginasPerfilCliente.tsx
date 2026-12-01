import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { NovaSenha } from '../../components/NovaSenha';
import { Icone } from '../../components/Icone';
import { alterarSenhaCliente, atualizarDadosCliente } from '../../services/portalCliente';
import { mensagemErro } from '../../services/erros';
import type { ContextoCliente } from './LayoutCliente';

export function DadosCliente() {
  const { cliente, atualizarCliente } = useOutletContext<ContextoCliente>();
  const [nome, setNome] = useState(cliente.nome);
  const [telefone, setTelefone] = useState(cliente.telefone);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const trava = useRef(false);
  const alterado = nome !== cliente.nome || telefone !== cliente.telefone;
  function cancelar() {
    setNome(cliente.nome); setTelefone(cliente.telefone); setErro(''); setMensagem('');
  }
  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    if (trava.current || !alterado) return;
    trava.current = true; setOcupado(true); setErro(''); setMensagem('');
    try {
      const dados = await atualizarDadosCliente({ nome, telefone });
      atualizarCliente(dados); setNome(dados.nome); setTelefone(dados.telefone);
      setMensagem('Seus dados foram atualizados.');
    } catch (falha) { setErro(mensagemErro(falha, 'Não foi possível atualizar seus dados.')); }
    finally { trava.current = false; setOcupado(false); }
  }
  return <>
    <div className="cliente-pagina-topo"><div><h1>Meus dados</h1><p>Confira e atualize os dados da sua conta.</p></div></div>
    <form className="cliente-card cliente-formulario" onSubmit={salvar}>
      {erro && <p role="alert">{erro}</p>}{mensagem && <p role="status">{mensagem}</p>}
      <fieldset disabled={ocupado}>
        <legend>Dados pessoais</legend>
        <label>Nome completo<input required maxLength={150} autoComplete="name" value={nome} onChange={e => setNome(e.target.value)} /></label>
        <label>Telefone<input type="tel" required minLength={10} maxLength={25} autoComplete="tel" value={telefone} onChange={e => setTelefone(e.target.value)} /></label>
        <div className="cliente-campo-email"><label>E-mail confirmado<input type="email" value={cliente.email ?? ''} readOnly /></label>
          <Link to="/cliente/trocar-email" className="cliente-secundario">Alterar e-mail</Link></div>
        <div className="cliente-formulario-acoes">
          <button className="landing-btn landing-btn-ouro" disabled={!alterado} type="submit">{ocupado ? 'Salvando…' : 'Salvar alterações'}</button>
          <button className="cliente-secundario" type="button" onClick={cancelar}>Cancelar</button>
        </div>
      </fieldset>
    </form>
  </>;
}

export function SegurancaCliente() {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [visivel, setVisivel] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const trava = useRef(false);
  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    if (trava.current) return;
    setErro(''); setMensagem('');
    if (nova !== confirmacao) { setErro('As senhas precisam coincidir.'); return; }
    trava.current = true; setOcupado(true);
    try {
      await alterarSenhaCliente(atual, nova);
      setAtual(''); setNova(''); setConfirmacao(''); setVisivel(false);
      setMensagem('Sua senha foi alterada.');
    } catch (falha) { setErro(mensagemErro(falha, 'Não foi possível alterar sua senha.')); }
    finally { trava.current = false; setOcupado(false); }
  }
  return <>
    <div className="cliente-pagina-topo"><div><h1>Segurança da conta</h1><p>Altere a senha de acesso à sua conta.</p></div></div>
    <form className="cliente-card cliente-formulario" onSubmit={salvar}>
      {erro && <p role="alert">{erro}</p>}{mensagem && <p role="status">{mensagem}</p>}
      <fieldset disabled={ocupado}>
        <legend>Alterar senha</legend>
        <div className="recuperacao-senha grid"><label htmlFor="cliente-senha-atual">Senha atual</label>
          <div className="recuperacao-input flex items-center">
            <input id="cliente-senha-atual" type={visivel ? 'text' : 'password'} autoComplete="current-password" required maxLength={128} value={atual} onChange={e => setAtual(e.target.value)} />
            <button type="button" aria-controls="cliente-senha-atual" aria-pressed={visivel} aria-label={visivel ? 'Ocultar senha atual' : 'Mostrar senha atual'}
              onClick={() => setVisivel(!visivel)}><Icone nome={visivel ? 'visibility_off' : 'visibility'} /></button>
          </div>
        </div>
        <NovaSenha valor={nova} alterar={setNova} minimo={8} recuperar />
        <NovaSenha valor={confirmacao} alterar={setConfirmacao} minimo={8} rotulo="Confirmar nova senha" confirmar recuperar />
        <div className="cliente-formulario-acoes">
          <button className="landing-btn landing-btn-ouro" type="submit">{ocupado ? 'Salvando…' : 'Salvar nova senha'}</button>
        </div>
      </fieldset>
    </form>
  </>;
}
