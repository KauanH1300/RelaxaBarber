import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { estabelecimento, telefoneEstabelecimento } from '../config/identidade';
import { avisoPedidoCodigoIncerto, mensagemErro, pedidoCodigoIncerto } from '../services/erros';
import type { PedidoCodigo } from '../services/portalCliente';
import { Icone } from './Icone';
import { NovaSenha } from './NovaSenha';
import { NavegacaoInicio } from '../pages/publico/NavegacaoInicio';
import '../pages/auth/AcessoLayout.css';
import './RecuperacaoSenha.css';

const etapas = ['Identificação', 'Verificação', 'Nova senha'];
const orientacoes = [
  ['mail', 'Verifique seu e-mail', 'O código de recuperação tem 6 dígitos.'],
  ['shield', 'Informe o código', 'Use o código recebido em até 10 minutos.'],
  ['lock', 'Crie uma nova senha', 'A senha só muda após a conferência do código.'],
];

type Props = {
  publico: 'equipe' | 'cliente';
  login: string;
  retornoAgendamento?: boolean;
  voltarAgendamento?: string;
  cadastroCliente?: string;
  entrada?: { pedido?: PedidoCodigo; direto: boolean };
  solicitar: (email: string) => Promise<PedidoCodigo>;
  verificar: (id: string, codigo: string) => Promise<void>;
  redefinir: (id: string, codigo: string, senha: string) => Promise<{ mensagem: string } | void>;
  aoConcluir?: (resposta: { mensagem: string }) => void;
};

export function RecuperacaoSenha({ publico, login, retornoAgendamento, voltarAgendamento, cadastroCliente, entrada, solicitar, verificar, redefinir, aoConcluir }: Props) {
  const [etapa, setEtapa] = useState(entrada?.direto ? 1 : 0);
  const [email, setEmail] = useState('');
  const [pedido, setPedido] = useState(entrada?.pedido?.solicitacao_id ?? '');
  const [codigo, setCodigo] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [mensagem, setMensagem] = useState(entrada?.pedido?.mensagem ?? '');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [incerto, setIncerto] = useState(false);
  const [concluido, setConcluido] = useState(false);
  const [reenviarEm, setReenviarEm] = useState(0);
  const [reenvioSolicitado, setReenvioSolicitado] = useState(false);
  const [agora, setAgora] = useState(Date.now);
  const titulo = useRef<HTMLHeadingElement>(null);
  const focar = useRef(false);
  const trava = useRef(false);
  const codigoId = useId();
  const emailId = useId();
  const minimo = publico === 'equipe' ? 15 : 8;
  const espera = Math.max(0, Math.ceil((reenviarEm - agora) / 1000));

  useEffect(() => {
    if (!focar.current) return;
    focar.current = false;
    titulo.current?.focus();
  }, [etapa, concluido]);

  useEffect(() => {
    if (etapa !== 1 || !reenviarEm) return;
    const timer = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [etapa, reenviarEm]);

  function avancar(destino: number) {
    focar.current = true;
    setEtapa(destino);
    setErro('');
  }

  async function operar(acao: () => Promise<void>) {
    if (trava.current || incerto) return;
    trava.current = true;
    setOcupado(true);
    setErro('');
    try {
      await acao();
    } catch (falha) {
      const desconhecido = publico === 'cliente' && pedidoCodigoIncerto(falha);
      setIncerto(desconhecido);
      const detalhe = mensagemErro(falha, 'Não foi possível concluir a operação.');
      setErro(desconhecido ? `${detalhe} ${avisoPedidoCodigoIncerto}` : detalhe);
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }

  function pedirCodigo() {
    void operar(async () => {
      const resposta = await solicitar(email.trim());
      setPedido(resposta.solicitacao_id);
      setCodigo('');
      setSenha('');
      setConfirmacao('');
      setMensagem(resposta.mensagem);
      setReenvioSolicitado(etapa === 1);
      const inicio = Date.now();
      setAgora(inicio);
      setReenviarEm(inicio + 60000);
      if (etapa !== 1) avancar(1);
    });
  }

  function trocarEmail() {
    setPedido('');
    setCodigo('');
    setSenha('');
    setConfirmacao('');
    setMensagem('');
    setIncerto(false);
    setReenvioSolicitado(false);
    setReenviarEm(0);
    avancar(0);
  }

  function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    if (etapa === 0) pedirCodigo();
    else if (etapa === 1) void operar(async () => {
      await verificar(pedido, codigo);
      avancar(2);
    });
    else if (senha !== confirmacao) setErro('As senhas precisam coincidir.');
    else void operar(async () => {
      const resposta = await redefinir(pedido, codigo, senha);
      setCodigo('');
      setSenha('');
      setConfirmacao('');
      if (resposta && aoConcluir) aoConcluir(resposta);
      else {
        focar.current = true;
        setConcluido(true);
      }
    });
  }

  return <div className="acesso landing-acesso">
    <NavegacaoInicio paginaInicial={false} />
    <main className="recuperacao">
    <div className="recuperacao-cartao grid">
      <aside className="recuperacao-lateral flex flex-col">
        <Link to={login} className="recuperacao-voltar"><Icone nome="arrow_back" /> Voltar para o login</Link>
        <Link to="/" className="recuperacao-marca flex items-center">
          <img src={estabelecimento.logo} alt="" />
          <strong>{estabelecimento.nome}</strong>
        </Link>
        <div className="recuperacao-intro">
          <p className="recuperacao-selo">Recuperação de acesso</p>
          <h2>Esqueceu sua senha?</h2>
          <p className="recuperacao-destaque">Vamos recuperar seu acesso.</p>
          <p>Em poucos passos, você pode criar uma nova senha e voltar a acessar sua conta.</p>
        </div>
        <ol className="recuperacao-orientacoes grid">
          {orientacoes.map(([icone, texto, detalhe]) => <li key={texto} className="flex items-start">
            <span className="recuperacao-icone"><Icone nome={icone} /></span>
            <div><strong>{texto}</strong><p>{detalhe}</p></div>
          </li>)}
        </ol>
        <p className="recuperacao-lateral-rodape"><span>Código válido por 10 minutos</span> Envio por e-mail</p>
      </aside>

      <section className={`recuperacao-painel flex flex-col recuperacao-etapa-${etapa}`} aria-labelledby="recuperacao-titulo">
        <ol className="recuperacao-progresso grid grid-cols-3" aria-label="Etapas da recuperação">
          {etapas.map((nome, indice) => {
            const completa = concluido || indice < etapa;
            return <li key={nome} aria-current={!concluido && indice === etapa ? 'step' : undefined}
              className={completa ? 'completa' : ''}>
              <span className="recuperacao-numero" aria-hidden="true">{completa ? <Icone nome="check" /> : indice + 1}</span>
              {nome}
            </li>;
          })}
        </ol>

        {concluido ? <div className="recuperacao-titulo">
          <span className="recuperacao-icone"><Icone nome="task_alt" /></span>
          <h1 id="recuperacao-titulo" ref={titulo} tabIndex={-1}>Senha redefinida</h1>
          <p role="status">Entre novamente com a nova senha.</p>
        </div> : <>
          <div className="recuperacao-titulo">
            <span className="recuperacao-icone"><Icone nome={etapa === 0 ? 'refresh' : 'key'} /></span>
            <h1 id="recuperacao-titulo" ref={titulo} tabIndex={-1}>
              {etapa === 0 ? 'Recuperar senha' : etapa === 1 ? 'Digite o código de segurança' : 'Criar nova senha'}
            </h1>
            <p>{etapa === 0 ? 'Informe o e-mail cadastrado na sua conta para solicitar um código de verificação.'
              : etapa === 1 ? (mensagem || 'Informe os 6 dígitos do código recebido por e-mail.')
              : 'Crie uma nova senha antes que o código expire.'}</p>
          </div>

          {erro && <p className="recuperacao-erro" role="alert">{erro}</p>}
          {etapa === 1 && reenvioSolicitado && <p className="sr-only" role="status">Novo código solicitado.</p>}
          <form onSubmit={enviar} aria-busy={ocupado}>
            <fieldset disabled={ocupado || incerto} className="grid">
              <legend className="sr-only">{etapas[etapa]}</legend>
              {etapa === 0 && <div className="recuperacao-campo">
                <label htmlFor={emailId}>E-mail cadastrado</label>
                <div className="recuperacao-input flex items-center"><Icone nome="mail" />
                  <input id={emailId} type="email" required maxLength={255} autoComplete="email"
                    value={email} onChange={e => setEmail(e.target.value)} />
                </div>
              </div>}
              {etapa === 1 && <>
                {entrada?.direto && !email && <label className="recuperacao-campo">Identificador do pedido
                  <input className="recuperacao-input" autoComplete="off" required value={pedido} onChange={e => setPedido(e.target.value)} />
                </label>}
                <label htmlFor={codigoId} className="sr-only">Código de verificação de 6 dígitos</label>
                <div className="recuperacao-codigo grid grid-cols-6">
                  <input id={codigoId} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}"
                    maxLength={6} required value={codigo} onChange={e => setCodigo(e.target.value.replace(/[^0-9]/g, ''))}
                    onPaste={e => {
                      e.preventDefault();
                      setCodigo(e.clipboardData.getData('text').replace(/[^0-9]/g, '').slice(0, 6));
                    }} />
                  {Array.from({ length: 6 }, (_, i) => <span key={i} aria-hidden="true">{codigo[i] ?? '•'}</span>)}
                </div>
                {email && <div className="recuperacao-reenvio flex items-center justify-between">
                  {espera > 0 ? <span><Icone nome="schedule" /> Reenviar em {Math.floor(espera / 60)}:{String(espera % 60).padStart(2, '0')}</span>
                    : <span>Não recebeu o código?</span>}
                  <button type="button" disabled={espera > 0} onClick={pedirCodigo}><Icone nome="refresh" /> Reenviar código</button>
                </div>}
              </>}
              {etapa === 2 && <>
                <NovaSenha minimo={minimo} valor={senha} alterar={setSenha} recuperar />
                <NovaSenha minimo={minimo} confirmar rotulo="Confirmar nova senha" valor={confirmacao} alterar={setConfirmacao} recuperar />
              </>}
              <button className="recuperacao-enviar flex items-center justify-center" type="submit">
                {ocupado ? 'Aguarde…' : etapa === 0 ? 'Enviar código de verificação' : etapa === 1 ? 'Verificar código e continuar' : 'Atualizar senha'}
                <Icone nome={etapa === 2 ? 'refresh' : 'arrow_forward'} />
              </button>
            </fieldset>
          </form>
        </>}

        {(incerto || (etapa === 1 && !concluido)) && <div className="recuperacao-rodape">
          <button type="button" onClick={trocarEmail} disabled={ocupado}>
            {incerto ? 'Informar e-mail novamente' : 'Alterar e-mail'}
          </button>
        </div>}
        {etapa === 0 && <div className="recuperacao-ajuda">
          <p>Não tem mais acesso ao e-mail cadastrado?</p>
          {publico === 'cliente' ? <a href={`tel:${telefoneEstabelecimento.numero}`}>Fale com a barbearia <span>{telefoneEstabelecimento.exibicao}</span></a>
            : <p className="recuperacao-destaque">Procure a administração da barbearia.</p>}
        </div>}
        {publico === 'cliente' && <nav className="recuperacao-links" aria-label="Acesso do cliente">
          <Link to={cadastroCliente ?? ('/cliente/cadastro' + (retornoAgendamento ? '?retorno=agendamento' : ''))}>Criar conta</Link>
          {(voltarAgendamento || retornoAgendamento) && <Link to={voltarAgendamento ?? '/agendar?etapa=horario'}>Voltar às minhas escolhas</Link>}
        </nav>}
      </section>
    </div>
    </main>
  </div>;
}
