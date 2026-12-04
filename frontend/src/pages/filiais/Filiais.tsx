import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icone } from '../../components/Icone';
import api from '../../services/api';
import { mensagemErro } from '../../services/erros';
import { useFilial } from '../../services/filialEstado';
import { EVENTO_ACESSO_FILIAIS, type Filial } from '../../services/filialAtiva';
import { useUsuario } from '../../services/usuario';
import { ModalFilial, type OperacaoFilial } from './ModalFilial';
import './Filiais.css';

export interface FilialGerenciada extends Filial {
  ativa: boolean;
  agenda_publica: boolean;
  atualizado_em: string;
}

function normalizarNome(valor: string) {
  return valor.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

export function Filiais() {
  const contexto = useFilial();
  const { perfil, ativo } = useUsuario();
  const administrador = ativo && perfil === 'admin';
  const navigate = useNavigate();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('todas');
  const [gestao, setGestao] = useState<FilialGerenciada[]>();
  const [erroGestao, setErroGestao] = useState('');
  const [consulta, setConsulta] = useState(0);
  const [modal, setModal] = useState<OperacaoFilial | null>(null);
  const [mensagem, setMensagem] = useState('');
  const atualizar = useCallback(() => setConsulta(n => n + 1), []);

  useEffect(() => {
    if (!administrador) return;
    window.addEventListener(EVENTO_ACESSO_FILIAIS, atualizar);
    window.addEventListener('focus', atualizar);
    return () => {
      window.removeEventListener(EVENTO_ACESSO_FILIAIS, atualizar);
      window.removeEventListener('focus', atualizar);
    };
  }, [administrador, atualizar]);

  useEffect(() => {
    if (!administrador) return;
    const controller = new AbortController();
    api.get<FilialGerenciada[]>('/filiais/gestao', { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) { setGestao(data); setErroGestao(''); }
    }).catch((erro: unknown) => {
      if (!controller.signal.aborted) setErroGestao(mensagemErro(erro, 'Não foi possível consultar as filiais.'));
    });
    return () => controller.abort();
  }, [administrador, consulta]);

  const unidades = administrador ? gestao ?? [] : contexto.filiais.map(filial => ({
    ...filial, ativa: true, agenda_publica: filial.agenda_publica ?? false, atualizado_em: '',
  }));
  const erro = administrador ? erroGestao : contexto.erro;
  const carregando = !erro && (administrador ? !gestao : contexto.carregando);
  const termo = normalizarNome(busca);
  const visiveis = unidades.filter(filial => normalizarNome(filial.nome).includes(termo)
    && (filtro === 'todas' || (filtro === 'ativas') === filial.ativa));
  const ativas = unidades.filter(filial => filial.ativa).length;
  const online = unidades.filter(filial => filial.ativa && filial.agenda_publica).length;

  function salvar(mensagemFinal: string) {
    if (modal?.tipo === 'nova') { setBusca(''); setFiltro('ativas'); }
    setModal(null);
    setMensagem(mensagemFinal);
    contexto.recarregar();
  }

  return <section className="gestao-filiais" aria-labelledby="filiais-titulo">
    <header className="gestao-filiais-cabecalho">
      <h1 id="filiais-titulo">Filiais</h1>
      {administrador && <button type="button" className="gestao-filiais-primario" onClick={() => setModal({ tipo: 'nova' })}>
        <Icone nome="add" />Nova filial
      </button>}
    </header>
    <dl className="gestao-filiais-resumo">
      <div><dt>Filiais acessíveis</dt><dd>{carregando || erro ? '—' : unidades.length}</dd></div>
      <div><dt>Ativas</dt><dd>{carregando || erro ? '—' : ativas}</dd></div>
      {administrador && <div><dt>Inativas</dt><dd>{carregando || erro ? '—' : unidades.length - ativas}</dd></div>}
      <div><dt>Agendamento online</dt><dd>{carregando || erro ? '—' : online}</dd></div>
    </dl>

    <div className="gestao-filiais-filtros">
      <label>Buscar por nome
        <span><Icone nome="search" /><input type="search" value={busca} onChange={event => setBusca(event.target.value)} placeholder="Nome da filial" /></span>
      </label>
      {administrador && <label>Situação
        <select value={filtro} onChange={event => setFiltro(event.target.value)}>
          <option value="todas">Todas</option>
          <option value="ativas">Ativas</option>
          <option value="inativas">Inativas</option>
        </select>
      </label>}
    </div>

    {mensagem && <p role="status">{mensagem}</p>}
    {carregando ? <p role="status">Carregando filiais…</p>
      : erro ? <div>
        {administrador && <p role="alert" className="gestao-filiais-erro">{erro}</p>}
        <button type="button" onClick={administrador ? atualizar : contexto.recarregar}>Tentar novamente</button>
      </div> : visiveis.length ? <ul className="gestao-filiais-lista">
        {visiveis.map(filial => {
          const selecionada = filial.ativa && filial.id === contexto.filialId;
          const disponivel = filial.ativa && contexto.filiais.some(unidade => unidade.id === filial.id);
          return <li key={filial.id} data-atual={selecionada}>
            <div className="gestao-filiais-dados">
              <Icone nome="storefront" />
              <div>
                <h2>{filial.nome}</h2>
                <p>{filial.endereco || 'Endereço não informado'}</p>
                <p>{filial.ativa ? 'Ativa' : 'Inativa'} · Agendamento online {filial.ativa && filial.agenda_publica ? 'habilitado' : 'desabilitado'}</p>
              </div>
            </div>
            <div className="gestao-filiais-acoes">
              {selecionada && <span className="gestao-filiais-atual"><Icone nome="check_circle" />Unidade atual</span>}
              {filial.ativa && !selecionada && <button disabled={!disponivel} type="button" onClick={() => contexto.selecionar(filial.id)}>Selecionar unidade</button>}
              {filial.ativa && <button disabled={!disponivel} type="button" onClick={() => {
                contexto.selecionar(filial.id);
                navigate('/expediente');
              }}>{administrador ? 'Configurar expediente' : 'Consultar expediente'}</button>}
              {administrador && <details name="acoes-filiais">
                <summary aria-label={`Mais ações para ${filial.nome}`}><Icone nome="more_vert" /></summary>
                <div className="gestao-filiais-menu" onClick={event => {
                  if (!(event.target instanceof HTMLButtonElement)) return;
                  const menu = event.currentTarget.closest('details');
                  menu?.removeAttribute('open');
                  menu?.querySelector('summary')?.focus();
                }}>
                  <button type="button" onClick={() => setModal({ tipo: 'editar', filial })}>Editar filial</button>
                  <button type="button" className={filial.ativa ? 'gestao-filiais-erro' : undefined} onClick={() =>
                    setModal({ tipo: filial.ativa ? 'desativar' : 'reativar', filial })}>
                    {filial.ativa ? 'Desativar filial' : 'Reativar filial'}
                  </button>
                </div>
              </details>}
            </div>
          </li>;
        })}
      </ul> : <p role="status">{unidades.length ? 'Nenhuma filial corresponde aos filtros.' : 'Nenhuma filial disponível.'}</p>}
    {administrador && modal && <ModalFilial operacao={modal} fechar={() => setModal(null)} salvar={salvar} atualizar={atualizar} />}
  </section>;
}
