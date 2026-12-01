import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { EntrarOuAtivarCliente } from '../portal/PortalCliente';
import type { PedidoCodigo, PerfilCliente } from '../../services/portalCliente';
import './identificacaoAgendamento.css';

export function IdentificacaoAgendamento({ cliente, preservarEscolhas, aoEntrar }: {
  cliente: PerfilCliente | null;
  preservarEscolhas: () => boolean;
  aoEntrar: () => void;
}) {
  const location = useLocation();
  const [modo, setModo] = useState<'entrar' | 'cadastro' | 'ativar'>(() =>
    new URLSearchParams(location.search).get('modo') === 'cadastro' ? 'cadastro' : 'entrar');
  const [pedido, setPedido] = useState<PedidoCodigo>();
  const [mensagem, setMensagem] = useState((location.state as { mensagem?: string } | null)?.mensagem);
  const [ocupado, setOcupado] = useState(false);

  if (cliente) return <section className="agendar-identificacao" aria-labelledby="agendar-dados-titulo">
    <h2 id="agendar-dados-titulo">Confira seus dados</h2>
    <dl className="agendar-identificacao-dados">
      <div><dt>Nome</dt><dd>{cliente.nome}</dd></div>
      <div><dt>E-mail confirmado</dt><dd>{cliente.email}</dd></div>
      <div><dt>Telefone</dt><dd>{cliente.telefone}</dd></div>
    </dl>
    <Link className="agendar-identificacao-editar" to="/cliente/conta" target="_blank" rel="noopener noreferrer">
      Gerenciar dados da conta <span>(abre em nova aba)</span>
    </Link>
  </section>;

  return <section className="agendar-identificacao acesso" aria-label="Acesso à conta do cliente">
    <div className="agendar-identificacao-opcoes" role="group" aria-label="Opções de identificação">
      <button type="button" aria-pressed={modo === 'entrar'} disabled={ocupado}
        onClick={() => setModo('entrar')}>Já tenho conta</button>
      <button type="button" aria-pressed={modo !== 'entrar'} disabled={ocupado}
        onClick={() => { if (modo === 'entrar') setModo(pedido ? 'ativar' : 'cadastro'); }}>Criar conta</button>
    </div>
    <EntrarOuAtivarCliente key={modo} modo={modo} agendamento={{
      pedido: modo === 'ativar' ? pedido : undefined,
      mensagem,
      aoOcupar: setOcupado,
      preservarEscolhas,
      aoEntrar,
      aoCadastrar: resposta => { setPedido(resposta); setModo('ativar'); },
      aoAtivar: aviso => { setPedido(undefined); setMensagem(aviso); setModo('entrar'); },
      reiniciarCadastro: () => { setPedido(undefined); setMensagem(undefined); setModo('cadastro'); },
    }} />
  </section>;
}
