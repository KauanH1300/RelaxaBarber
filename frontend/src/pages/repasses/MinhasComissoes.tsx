import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from '../../components/Icone';
import { PaginacaoListagem } from '../../components/PaginacaoListagem';
import api from '../../services/api';
import { dataAtendimento, moeda } from '../../services/comandas';
import { useFilial } from '../../services/filialEstado';
import { mensagemErro } from '../../services/erros';
import { useUsuario } from '../../services/usuario';
import { mensal, situacoes } from './demonstrativo';
import '../unidade/ListagemClientes.css';
import './Repasses.css';

type Situacao = keyof typeof situacoes;
type Saldos = { gerada: string; disponivel: string; paga: string };
type Item = Saldos & {
  id: string; origem: string; descricao: string; tipo: 'servico' | 'produto'; situacao: Situacao;
};
type Demonstrativo = Saldos & { total: number; bloqueado: boolean; itens: Item[] };
type Resultado = { chave: string; dados: Demonstrativo } | { chave: string; erro: string };
const limite = 10;

export function MinhasComissoes() {
  const usuario = useUsuario();
  const { filialId, filiais } = useFilial();
  const permitido = usuario.perfil === 'barbeiro';
  const filial = filiais.find(item => item.id === filialId);
  const [{ inicio, fim }, setPeriodo] = useState(() => mensal());
  const [situacao, setSituacao] = useState('');
  const [pagina, setPagina] = useState(1);
  const [revisao, setRevisao] = useState(0);
  const [resultado, setResultado] = useState<Resultado>();
  const valido = Boolean(inicio && fim && inicio <= fim);
  const chave = JSON.stringify([usuario.id, filialId, inicio, fim, situacao, pagina, revisao]);
  const atual = resultado?.chave === chave ? resultado : undefined;

  useEffect(() => {
    if (!permitido || !filialId || !valido) return;
    const controller = new AbortController();
    api.get<Demonstrativo>('/repasses/minhas-comissoes', {
      params: { filial_id: filialId, inicio, fim, situacao: situacao || undefined, pagina, limite },
      signal: controller.signal,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      const ultima = Math.max(1, Math.ceil(data.total / limite));
      if (pagina > ultima) setPagina(ultima);
      else setResultado({ chave, dados: data });
    }).catch(falha => {
      if (!controller.signal.aborted) setResultado({
        chave, erro: mensagemErro(falha, 'Não foi possível consultar as comissões'),
      });
    });
    return () => controller.abort();
  }, [permitido, filialId, valido, inicio, fim, situacao, pagina, chave]);

  if (!permitido) return <p role="alert">Consulta exclusiva de barbeiros. <Link to="/agendamentos">Voltar</Link></p>;
  const dados = atual && 'dados' in atual ? atual.dados : undefined;
  const indicadores = [
    { campo: 'gerada', titulo: 'Comissões geradas', icone: 'payments' },
    { campo: 'disponivel', titulo: 'Disponíveis para recebimento', icone: 'account_balance_wallet' },
    { campo: 'paga', titulo: 'Comissões recebidas', icone: 'check_circle' },
  ] as const;

  return <section className="clientes-unidade clientes-pagina repasse-pagina comissoes-proprias" aria-labelledby="minhas-comissoes-titulo">
    <header className="clientes-topo"><div>
      <h1 id="minhas-comissoes-titulo">Comissões</h1>
      <p>Acompanhe suas comissões de serviços e vendas de produtos.</p>
      {filial && <p className="clientes-unidade-ativa"><Icone nome="location_on" />{filial.nome}</p>}
    </div></header>
    <section className="clientes-painel repasse-filtros" aria-label="Filtros de comissões">
      <label>Data inicial<input type="date" value={inicio} onChange={e => {
        setPeriodo({ inicio: e.target.value, fim }); setPagina(1);
      }} /></label>
      <label>Data final<input type="date" value={fim} onChange={e => {
        setPeriodo({ inicio, fim: e.target.value }); setPagina(1);
      }} /></label>
      <label>Situação<select value={situacao} onChange={e => {
        setSituacao(e.target.value); setPagina(1);
      }}>
        <option value="">Todas as situações</option>
        {Object.entries(situacoes).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
      </select></label>
    </section>
    {!valido && <p role="alert">Informe um período válido para consultar as comissões.</p>}
    {!filialId && <p role="status">Selecione uma filial para consultar as comissões.</p>}
    {valido && filialId && !atual && <p role="status">Carregando comissões…</p>}
    {atual && 'erro' in atual && <div className="clientes-painel repasse-aviso">
      <p role="alert">{atual.erro}</p>
      <button type="button" onClick={() => setRevisao(n => n + 1)}>Tentar novamente</button>
    </div>}
    {dados && <>
      <dl className="listagem-indicadores">
        {indicadores.map(({ campo, titulo, icone }) => <div className="clientes-painel" key={campo}>
          <dt><Icone nome={icone} />{titulo}</dt>
          <dd>{moeda(dados[campo])}</dd>
        </div>)}
      </dl>
      <p className="repasse-nota">Os indicadores mostram os saldos atuais das comissões originadas no período. Os valores recebidos já descontam estornos.</p>
      {dados.bloqueado && <p className="repasse-aviso" role="status">Novos repasses estão bloqueados até a conciliação do saldo.</p>}
      <section className="clientes-painel" aria-labelledby="historico-comissoes">
        <h2 id="historico-comissoes" className="repasse-nota">Histórico de comissões</h2>
        {dados.itens.length === 0 ? <p className="clientes-estado" role="status">Nenhuma comissão encontrada para os filtros selecionados.</p> :
          <div className="repasse-tabela-scroll" role="region" aria-label="Histórico de comissões" tabIndex={0}>
            <table className="repasse-tabela">
              <thead><tr>{['Data de origem', 'Item', 'Tipo', 'Gerada', 'Disponível', 'Recebida', 'Situação']
                .map(coluna => <th key={coluna} scope="col">{coluna}</th>)}</tr></thead>
              <tbody>{dados.itens.map(item => <tr key={item.id}>
                <td>{dataAtendimento(item.origem)}</td><th scope="row">{item.descricao}</th>
                <td>{item.tipo === 'servico' ? 'Serviço' : 'Produto'}</td>
                <td>{moeda(item.gerada)}</td><td>{moeda(item.disponivel)}</td><td>{moeda(item.paga)}</td>
                <td>{situacoes[item.situacao]}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        {dados.total > limite && <div className="listagem-paginacao">
          <PaginacaoListagem rotulo="Páginas do histórico de comissões" pagina={pagina}
            total={Math.ceil(dados.total / limite)} mudar={setPagina} compacta />
        </div>}
      </section>
    </>}
  </section>;
}
