import { useEffect, useRef, useState } from 'react';
import type { Filial } from '../../services/filialAtiva';
import type { Funcionario } from '../../services/funcionarios';
import { Icone } from '../../components/Icone';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import { consultarRestricoesServicos, salvarRestricoesServicos } from '../../services/funcionarios';
import type { RestricoesServicos as Config } from '../../services/funcionarios';
import { escritaIncerta, mensagemErro } from '../../services/erros';
import { ServicosPerfil } from './ServicosPerfil';
import type { ConsultaPerfil } from './consultasPerfil';
import { useConferencia } from '../../services/useConferencia';

function mesmasRestricoes(a: string[], b: string[]) {
  return a.length === b.length && a.every(id => b.includes(id));
}

export function EditorRestricoes({ filial, funcionario, fechar, editar, consulta, aoConsultar }: { filial: Filial; funcionario: Funcionario; fechar?: () => void; editar?: () => void; consulta?: ConsultaPerfil<Config>; aoConsultar?: () => void }) {
  const filialId = filial.id;
  const barbeiroId = funcionario.id;
  const [busca, setBusca] = useState('');
  const [salvas, setSalvas] = useState<string[]>(() => consulta?.dados?.restricoes ?? []);
  const [config, setConfig] = useState<Config | null>(() => consulta?.dados ?? null);
  const [ocupado, setOcupado] = useState(false); const [incerto, setIncerto] = useState(false);
  const [erro, setErro] = useState(() => consulta?.erro ?? ''); const [mensagem, setMensagem] = useState('');
  const [versao, setVersao] = useState(0); const trava = useRef(false);
  const { conferir, consultando, aviso } = useConferencia();
  useEffect(() => {
    if (versao === 0 && (consulta?.dados || consulta?.erro)) return;
    const controller = new AbortController();
    const contexto = contextoAtual();
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted) return;
      try {
        const dados = await consultarRestricoesServicos(filialId, barbeiroId, controller.signal);
        if (controller.signal.aborted || !contextoValido(contexto)) return;
        if (consulta) { consulta.dados = dados; delete consulta.erro; }
        setConfig(dados); setSalvas(dados.restricoes); setErro(''); setIncerto(false);
        aoConsultar?.();
      } catch (falha) {
        if (controller.signal.aborted || !contextoValido(contexto)) return;
        const mensagem = mensagemErro(falha, 'Não foi possível consultar. Verifique o vínculo ativo do profissional nesta filial.');
        if (consulta) consulta.erro = mensagem;
        setErro(mensagem);
        aoConsultar?.();
      }
    });
    return () => controller.abort();
  }, [filialId, barbeiroId, versao, consulta, aoConsultar]);
  const alterado = !!config && !mesmasRestricoes(config.restricoes, salvas);
  function podeDescartar() {
    return !alterado || window.confirm('Descartar as alterações nos serviços?');
  }
  function cancelar() {
    if (!trava.current && !consultando && podeDescartar()) fechar?.();
  }
  function registrarConfirmacao(dados: Config, selecao: string[]) {
    if (consulta) { consulta.dados = dados; delete consulta.erro; }
    setSalvas(dados.restricoes);
    setIncerto(false);
    if (mesmasRestricoes(selecao, dados.restricoes)) {
      setConfig(dados);
      setMensagem('Serviços que não realiza salvos nesta filial.');
    } else {
      setErro('A configuração atual da filial é diferente da sua seleção. O rascunho foi mantido. Você pode revisar a lista e salvar novamente.');
    }
  }
  async function salvar(e: React.FormEvent) {
    e.preventDefault(); if (editar || trava.current || !config || incerto || !alterado) return;
    const contexto = contextoAtual();
    if (contexto.filialId !== filialId || !contexto.token) return;
    trava.current = true; setOcupado(true); setErro(''); setMensagem('');
    try {
      const atual = await salvarRestricoesServicos(filialId, barbeiroId, config.restricoes);
      if (contextoValido(contexto)) {
        registrarConfirmacao({ ...config, restricoes: atual.restricoes }, config.restricoes);
      }
    } catch (falha) {
      if (contextoValido(contexto)) {
        if (escritaIncerta(falha)) {
          if (consulta) delete consulta.dados;
          setIncerto(true);
        }
        else setErro(mensagemErro(falha, 'Não foi possível salvar os serviços que não realiza.'));
      }
    } finally { trava.current = false; setOcupado(false); }
  }
  if (editar) return <ServicosPerfil filial={filial.nome} config={config} erro={erro} editar={editar}
    tentarNovamente={() => { setErro(''); setVersao(n => n + 1); }} />;
  const visiveis = config?.servicos.filter(servico => servico.nome.toLocaleLowerCase().includes(busca.trim().toLocaleLowerCase()));
  return <form className="funcionario-form funcionario-servicos" onSubmit={salvar} aria-busy={ocupado || consultando}>
    <header className="funcionario-modal-cabecalho"><div><h2>Configurar serviços</h2><p>{funcionario.nome} · {filial.nome}</p></div>
      <button type="button" aria-label="Fechar configuração de serviços" disabled={ocupado || consultando} onClick={cancelar}><Icone nome="close" /></button>
    </header>
    <p>Marque somente os serviços que o profissional não realiza. Sem exceções, ele realiza todos os serviços, inclusive os novos. As reservas existentes são preservadas.</p>
    {!config && erro && <p role="alert">{erro}</p>}
    {!config && (erro
      ? <button type="button" onClick={() => { setErro(''); setVersao(n => n + 1); }}>Consultar serviços novamente</button>
      : <p role="status">Consultando serviços…</p>)}
    {config && <>
      <div className="funcionario-servicos-filtro">
        <label>Buscar serviço<input type="search" placeholder="Nome do serviço" value={busca} onChange={e => setBusca(e.target.value)} /></label>
        <span role="status">{config.restricoes.length} {config.restricoes.length === 1 ? 'exceção selecionada' : 'exceções selecionadas'}</span>
      </div>
      <fieldset className="funcionario-lista-interna" disabled={ocupado || incerto}>
        <legend>Serviços da filial</legend>
        {visiveis?.map(s => {
          const restrito = config.restricoes.includes(s.id);
          return <label key={s.id} className="funcionario-servico">
            <input type="checkbox" checked={restrito} onChange={e => {
              setMensagem(''); setErro('');
              setConfig({ ...config, restricoes: e.target.checked ? [...config.restricoes, s.id] : config.restricoes.filter(id => id !== s.id) });
            }} />
            <span><strong>{s.nome}</strong><small>{restrito ? 'Não realiza' : 'Realiza'}</small></span>
            <span className="funcionario-situacao" data-ativo={s.ativo}>{s.ativo ? 'Ativo' : 'Inativo'}</span>
          </label>;
        })}
        {!visiveis?.length && <p>{config.servicos.length ? 'Nenhum serviço encontrado.' : 'Nenhum serviço cadastrado.'}</p>}
      </fieldset>
    </>}
    <footer className="funcionario-modal-rodape funcionario-servicos-rodape">
      <div className="funcionario-servicos-retorno">
        {ocupado && <p role="status">Gravando as exceções nesta filial…</p>}
        {config && erro && <p role="alert">{erro}</p>}
        {mensagem && <p role="status">{mensagem}</p>}
        {incerto && <><p role="status">O servidor ainda não confirmou o salvamento. Confira a configuração atual da filial antes de reenviar.</p>
          {aviso && <p role="status">{aviso}</p>}</>}
      </div>
      <div className="funcionario-servicos-botoes">
        <button type="button" className="funcionario-servicos-cancelar" disabled={ocupado || consultando} onClick={cancelar}>{mensagem ? 'Fechar' : 'Cancelar'}</button>
        {incerto && config ? <button type="button" disabled={consultando} onClick={() => {
          const selecao = config.restricoes;
          void conferir(() => consultarRestricoesServicos(filialId, barbeiroId), atual => {
            registrarConfirmacao(atual, selecao);
            return true;
          });
        }}>{consultando ? 'Conferindo…' : 'Conferir resultado'}</button>
        : !mensagem && <button type="submit" disabled={!config || ocupado || !alterado}>{ocupado ? 'Salvando…' : 'Salvar configurações'}</button>}
      </div>
    </footer>
  </form>;
}
