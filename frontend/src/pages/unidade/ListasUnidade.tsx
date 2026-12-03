import { useEffect, useState } from 'react';
import axios from 'axios';
import { useUsuario } from '../../services/usuario';
import { useFilial } from '../../services/filialEstado';
import { formatarTelefone, iniciaisAgenda } from '../../services/agenda';
import { LinhaTempoCliente } from './LinhaTempoCliente';
import { ResumoClientePerfil } from './ResumoClientePerfil';
import { listarClientes, podeGerenciarClientes } from '../../services/clientes';
import type { Cliente } from '../../services/clientes';
import { Icone } from '../../components/Icone';
import { AlertasEstoque } from '../../components/AlertasEstoque';
import { FormCliente } from './FormCliente';
import { DetalheCliente } from './DetalheCliente';
import { AssociarContaOnline, PossiveisDuplicidades } from './PossiveisDuplicidades';
import './clientes.css';
import './ListagemClientes.css';
import { ClienteOverlay } from './ClienteOverlay';
import './ClienteOverlay.css';

function telefoneExibido(telefone: string) {
  return /[^\d+().\s-]/.test(telefone) ? telefone : formatarTelefone(telefone);
}

export function ClientesUnidade() {
  const usuario = useUsuario();
  const { filialId, filiais } = useFilial();
  const filial = filiais.find(item => item.id === filialId);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [aba, setAba] = useState('dados');
  const [formulario, setFormulario] = useState<{ id?: string } | null>(null);
  const [sucesso, setSucesso] = useState('');
  const [registros, setRegistros] = useState<Cliente[]>([]);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState('');
  const [consulta, setConsulta] = useState({ termo: '', espera: 0 });
  const filtro = consulta.termo;
  const [tentativa, setTentativa] = useState(0);
  const [versao, setVersao] = useState(0);
  const [verDuplicidades, setVerDuplicidades] = useState(false);
  const habilitado = podeGerenciarClientes(usuario);
  const podeVerDuplicidades = usuario.perfil === 'admin' || usuario.perfil === 'recepcao';
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      listarClientes(consulta.termo, controller.signal).then((data) => {
        if (!controller.signal.aborted) { setRegistros(data); setErro(''); }
      }).catch((falha) => {
        if (!controller.signal.aborted && !axios.isCancel(falha)) {
          setRegistros([]);
          setErro('Não foi possível carregar os clientes da unidade.');
        }
      }).finally(() => { if (!controller.signal.aborted) setCarregando(false); });
    }, consulta.espera);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [consulta]);
  function consultar(termo: string, espera = 0) {
    setCarregando(true);
    setErro('');
    setConsulta({ termo, espera });
  }
  function recarregar() {
    consultar(filtro);
    setTentativa(n => n + 1);
  }
  function alterarBusca(valor: string) {
    setBusca(valor);
    if (valor.trim() !== filtro) consultar(valor.trim(), valor.trim() ? 350 : 0);
  }
  function abrirFormulario(id?: string) { setSucesso(''); setFormulario({ id }); }
  function revisaoSalva() { setSucesso('Decisão registrada.'); setSelecionado(null); setVersao(n => n + 1); recarregar(); }
  function salvo(cliente: Cliente) {
    setSucesso(formulario?.id ? 'Cliente atualizado com sucesso.' : 'Cliente cadastrado com sucesso.');
    setFormulario(null); setVersao((n) => n + 1);
    if (selecionado === cliente.id) setSelecionado(cliente.id);
    recarregar();
  }
  return <section className="clientes-unidade clientes-pagina" aria-labelledby="clientes-titulo">
    <header className="clientes-topo">
      <div><h1 id="clientes-titulo">Clientes</h1><p>Gerencie os clientes cadastrados nesta unidade.</p>
        {filial && <p className="clientes-unidade-ativa"><Icone nome="location_on" />{filial.nome}</p>}</div>
      <div className="clientes-topo-acoes">
        {filialId && podeVerDuplicidades && <AlertasEstoque filialId={filialId} compacto />}
        {habilitado && <button className="clientes-primario" type="button" disabled={!!formulario} onClick={() => abrirFormulario()}><Icone nome="add" />Novo cliente</button>}
      </div>
    </header>
    {sucesso && <p role="status">{sucesso}{filtro && ' A lista continua filtrada pela busca atual.'}</p>}
    {formulario && <ClienteOverlay fechar={() => document.querySelector<HTMLButtonElement>('.cliente-modal .cliente-fechar')?.click()}><FormCliente key={formulario.id ?? 'novo'} usuarioId={usuario.id} habilitado={habilitado}
      id={formulario.id} aoSalvar={salvo} aoCancelar={() => { setFormulario(null); recarregar(); }}
      aoSelecionar={id => { setFormulario(null); setSelecionado(id); }} /></ClienteOverlay>}
    <div className="clientes-painel">
      <div className="clientes-ferramentas">
        <form className="clientes-pesquisa" role="search" onSubmit={event => { event.preventDefault(); consultar(busca.trim()); }}>
          <Icone nome="search" />
          <input id="busca-clientes" aria-label="Buscar por nome ou telefone" type="search" maxLength={150} value={busca}
            onChange={event => alterarBusca(event.target.value)} placeholder="Buscar por nome ou telefone..." />
          {busca && <button className="clientes-icone" type="button" title="Limpar busca" aria-label="Limpar busca" onClick={() => {
            alterarBusca('');
            document.getElementById('busca-clientes')?.focus();
          }}><Icone nome="close" /></button>}
        </form>
        <div className="clientes-ferramentas-acoes">
          {podeVerDuplicidades && filialId && <button type="button" aria-label={verDuplicidades ? 'Ocultar possíveis duplicidades' : 'Ver possíveis duplicidades'}
            aria-controls={verDuplicidades ? 'clientes-duplicidades-painel' : undefined} aria-expanded={verDuplicidades} onClick={() => setVerDuplicidades(aberto => !aberto)}>
            <Icone nome="group" />Possíveis duplicidades
          </button>}
          <button className="clientes-icone" type="button" title="Atualizar clientes" aria-label="Atualizar clientes" disabled={carregando} onClick={recarregar}><Icone nome="refresh" /></button>
        </div>
      </div>
      <div className="clientes-resultados" aria-busy={carregando}>
        <table className="clientes-tabela" aria-label="Clientes encontrados" role="table">
          <thead role="rowgroup"><tr role="row">
            <th scope="col" role="columnheader">Cliente</th><th scope="col" role="columnheader">Telefone</th><th scope="col" role="columnheader">E-mail</th>
            <th scope="col" role="columnheader">Conta online</th><th scope="col" role="columnheader">Ações</th>
          </tr></thead>
          <tbody role="rowgroup">
            {carregando && registros.length === 0 && Array.from({ length: 5 }, (_, linha) => <tr key={linha} className="clientes-esqueleto" aria-hidden="true">
              {Array.from({ length: 5 }, (_, coluna) => <td key={coluna}><span /></td>)}
            </tr>)}
            {registros.map(cliente => <tr key={cliente.id} role="row">
              <th scope="row" role="rowheader"><div className="clientes-pessoa"><span className="clientes-avatar" aria-hidden="true">{iniciaisAgenda(cliente.nome)}</span>
                <button type="button" className="clientes-nome" onClick={() => setSelecionado(cliente.id)}>{cliente.nome}</button></div></th>
              <td role="cell" className="clientes-telefone">{cliente.telefone ? telefoneExibido(cliente.telefone) : '—'}</td>
              <td role="cell" className="clientes-email">{cliente.email || '—'}</td>
              <td role="cell" className="clientes-conta"><span className="clientes-badge" data-vinculada={cliente.conta_ativada}>{cliente.conta_ativada ? 'Vinculada' : 'Não vinculada'}</span></td>
              <td role="cell" className="clientes-linha-acoes"><div>
                <button className="clientes-icone" type="button" title="Ver cadastro" aria-label={`Ver cadastro de ${cliente.nome}`} onClick={() => setSelecionado(cliente.id)}><Icone nome="visibility" /></button>
                {habilitado && <button className="clientes-icone" type="button" title="Editar" disabled={!!formulario} aria-label={`Editar ${cliente.nome}`} onClick={() => abrirFormulario(cliente.id)}><Icone nome="edit" /></button>}
              </div></td>
            </tr>)}
          </tbody>
        </table>
        {!carregando && (erro || registros.length === 0) && <div className="clientes-estado">
          <span className="clientes-estado-icone"><Icone nome={erro ? 'info' : filtro ? 'search' : 'group'} /></span>
          {erro ? <><strong role="alert">{erro}</strong><button type="button" onClick={recarregar}><Icone nome="refresh" />Tentar novamente</button></>
            : filtro ? <><strong>Nenhum resultado para esta busca</strong><p>Confira o nome ou telefone ou limpe o campo para ver todos os clientes.</p>
              <button type="button" onClick={() => alterarBusca('')}>Limpar busca</button></>
              : <><strong>Nenhum cliente cadastrado nesta unidade</strong>{habilitado && <button type="button" disabled={!!formulario} onClick={() => abrirFormulario()}>Cadastrar primeiro cliente</button>}</>}
        </div>}
      </div>
      <footer className="clientes-rodape" role="status">{carregando ? (registros.length ? 'Atualizando clientes…' : 'Carregando clientes…')
        : erro ? 'Listagem indisponível' : registros.length === 0 ? 'Nenhum cliente encontrado'
          : registros.length === 1 ? '1 cliente encontrado' : `${registros.length} clientes encontrados`}</footer>
    </div>
    {podeVerDuplicidades && filialId && verDuplicidades && <ClienteOverlay rotulo="Possíveis duplicidades" fechar={() => setVerDuplicidades(false)}><div id="clientes-duplicidades-painel" className="clientes-duplicidades-modal">
      <header><h2>Possíveis duplicidades</h2><button type="button" aria-label="Fechar possíveis duplicidades" onClick={() => setVerDuplicidades(false)}><Icone nome="close" /></button></header>
      <PossiveisDuplicidades key={`${filialId}:${versao}:${tentativa}`} filialId={filialId}
        selecionar={id => { setVerDuplicidades(false); setSelecionado(id); }} administrador={usuario.perfil === 'admin'}
        mudou={revisaoSalva} />
      <footer><button type="button" onClick={() => setVerDuplicidades(false)}>Fechar</button></footer>
    </div></ClienteOverlay>}
    {selecionado && filialId && !formulario && <ClienteOverlay drawer fechar={() => setSelecionado(null)}><section className="cliente-perfil" aria-label="Perfil do cliente">
      <header><h2>Perfil do cliente</h2>
      <button type="button" className="cliente-perfil-fechar" aria-label="Fechar perfil" title="Fechar perfil" onClick={() => { setSelecionado(null); document.querySelector<HTMLInputElement>('#busca-clientes')?.focus(); }}><Icone nome="close" /></button>
      </header>
      <DetalheCliente key={`${selecionado}:${versao}`} id={selecionado} filialId={filialId} identificacao
        acao={habilitado && <button type="button" className="cliente-perfil-editar" onClick={() => abrirFormulario(selecionado)}><Icone nome="edit" />Editar</button>} />
      <ResumoClientePerfil key={`indicadores:${selecionado}:${versao}`} clienteId={selecionado} administrador={usuario.perfil === 'admin'} indicadores />
      <div className="cliente-drawer-abas" role="tablist" aria-label="Conteúdo do perfil">
        {['dados', 'historico', 'financeiro'].map(valor => <button key={valor} role="tab" aria-selected={aba === valor} onClick={() => setAba(valor)}>{valor === 'dados' ? 'Visão geral' : valor === 'historico' ? 'Histórico' : 'Financeiro'}</button>)}
      </div>
      <div hidden={aba !== 'dados'}>
      <DetalheCliente key={`${selecionado}:${versao}`} id={selecionado} filialId={filialId} />
      <section className="cliente-conta-card"><div className="cliente-conta-titulo"><Icone nome="person" /><h3>Conta online</h3></div>
      <p>{registros.find(cliente => cliente.id === selecionado)?.conta_ativada ? 'Vinculada' : 'Não vinculada'}</p>
      <p className="cliente-conta-descricao">A vinculação reúne a conta online e a ficha presencial após a conferência da identidade.</p>
      {podeVerDuplicidades && registros.some(cliente => cliente.id === selecionado && !cliente.conta_ativada) &&
        <AssociarContaOnline key={`${filialId}:${selecionado}`} filialId={filialId} presencialId={selecionado}
          administrador={usuario.perfil === 'admin'} mudou={revisaoSalva} />}
      </section>
      </div><div hidden={aba !== 'historico'}>
      <LinhaTempoCliente key={`linha-tempo:${selecionado}:${versao}`} clienteId={selecionado} filialId={filialId} />
      </div><div hidden={aba !== 'financeiro'}>
      <ResumoClientePerfil key={`${selecionado}:${usuario.perfil}:${versao}`} clienteId={selecionado} administrador={usuario.perfil === 'admin'} />
      </div>
    </section></ClienteOverlay>}
  </section>;
}
