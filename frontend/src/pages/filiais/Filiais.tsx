import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icone } from '../../components/Icone';
import api from '../../services/api';
import { mensagemErro } from '../../services/erros';
import { useFilial } from '../../services/filialEstado';
import { obterToken } from '../../services/sessao';
import { useUsuario } from '../../services/usuario';
import './Filiais.css';

function normalizarNome(valor: string) {
  return valor.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

export function Filiais() {
  const { filiais, filialId, selecionar, recarregar, carregando, erro: erroConsulta } = useFilial();
  const { perfil, ativo } = useUsuario();
  const administrador = ativo && perfil === 'admin';
  const navigate = useNavigate();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('todas');
  const [desativando, setDesativando] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState('');
  const [erro, setErro] = useState('');
  const atual = filiais.find(filial => filial.id === filialId);
  const termo = normalizarNome(busca);
  const visiveis = filiais.filter(filial => normalizarNome(filial.nome).includes(termo)
    && (filtro === 'todas' || (filtro === 'atual') === (filial.id === filialId)));

  async function desativar(id: string, nome: string) {
    if (!administrador || desativando || !filiais.some(filial => filial.id === id)) return;
    if (!window.confirm(`Desativar a filial “${nome}”? Ela deixará de aparecer na lista de unidades disponíveis.`)) return;
    const sessao = obterToken();
    setDesativando(id);
    setMensagem('');
    setErro('');
    try {
      await api.delete(`/filiais/${id}`);
      if (obterToken() !== sessao) return;
      recarregar();
      setMensagem('Filial desativada.');
    } catch (falha) {
      if (obterToken() === sessao) setErro(mensagemErro(falha, 'Não foi possível desativar a filial.'));
    } finally {
      setDesativando(null);
    }
  }

  return <section className="gestao-filiais" aria-labelledby="filiais-titulo">
    <h1 id="filiais-titulo">Filiais</h1>
    <dl className="gestao-filiais-resumo">
      <div><dt>Unidades ativas</dt><dd>{carregando || erroConsulta ? '—' : filiais.length}</dd></div>
      <div><dt>Unidade atual</dt><dd title={atual?.nome}>{atual?.nome ?? 'Nenhuma selecionada'}</dd></div>
    </dl>

    <div className="gestao-filiais-filtros">
      <label>Buscar por nome
        <span><Icone nome="search" /><input type="search" value={busca} onChange={event => setBusca(event.target.value)} placeholder="Nome da filial" /></span>
      </label>
      <label>Unidade
        <select value={filtro} onChange={event => setFiltro(event.target.value)}>
          <option value="todas">Todas as disponíveis</option>
          <option value="atual">Unidade atual</option>
          <option value="demais">Demais unidades</option>
        </select>
      </label>
    </div>

    {mensagem && <p role="status">{mensagem}</p>}
    {erro && <p className="gestao-filiais-erro" role="alert">{erro}</p>}
    {carregando ? <p role="status">Carregando filiais…</p>
      : erroConsulta ? <button type="button" onClick={recarregar}>Tentar novamente</button>
      : visiveis.length ? <ul className="gestao-filiais-lista">
        {visiveis.map(filial => {
          const selecionada = filial.id === filialId;
          return <li key={filial.id} data-atual={selecionada}>
            <div className="gestao-filiais-dados">
              <Icone nome="storefront" />
              <div>
                <h2>{filial.nome}</h2>
                {filial.endereco && <p>{filial.endereco}</p>}
                <p>{filial.fuso_horario}</p>
              </div>
            </div>
            <div className="gestao-filiais-acoes">
              {selecionada ? <span className="gestao-filiais-atual"><Icone nome="check_circle" />Unidade atual</span>
                : <button type="button" onClick={() => selecionar(filial.id)}>Selecionar unidade</button>}
              <button type="button" onClick={() => {
                selecionar(filial.id);
                navigate('/expediente');
              }}>{administrador ? 'Configurar expediente' : 'Consultar expediente'}</button>
              {administrador && <details name="acoes-filiais">
                <summary aria-label={`Mais ações para ${filial.nome}`}><Icone nome="more_vert" /></summary>
                <button type="button" disabled={desativando !== null} onClick={(event) => {
                  const menu = event.currentTarget.closest('details');
                  menu?.removeAttribute('open');
                  menu?.querySelector('summary')?.focus();
                  void desativar(filial.id, filial.nome);
                }}>Desativar filial</button>
              </details>}
            </div>
          </li>;
        })}
      </ul> : <p role="status">{filiais.length ? 'Nenhuma filial corresponde aos filtros.' : 'Nenhuma filial ativa disponível.'}</p>}
  </section>;
}
