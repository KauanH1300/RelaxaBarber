import { useEffect, useState } from 'react';
import api from '../../services/api';
import { mensagemErro } from '../../services/erros';
import { dinheiro } from '../gerencial/formatacao';
import { descricaoEscopo } from '../../services/resumoCliente';
import type { ResumoCliente } from '../../services/resumoCliente';
import { Icone } from '../../components/Icone';

const dataLocal = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Recife' });

export function ResumoClientePerfil({ clienteId, administrador, indicadores = false }: { clienteId: string; administrador: boolean; indicadores?: boolean }) {
  const [resumo, setResumo] = useState<ResumoCliente | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const endpoint = administrador ? 'resumo-financeiro' : 'resumo';
    api.get<ResumoCliente>(`/clientes/${clienteId}/${endpoint}`, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResumo(data);
    }).catch((falha) => {
      if (!controller.signal.aborted) setErro(mensagemErro(falha, 'Não foi possível consultar o resumo do cliente'));
    });
    return () => controller.abort();
  }, [clienteId, administrador]);
  return <section className={indicadores ? 'cliente-indicadores' : 'cliente-financeiro'} aria-label="Resumo do cliente">
    {erro ? <p role="alert">{erro}</p> : !resumo ? <p role="status">Carregando resumo...</p> : <>
      {indicadores ? <>
        <div className="cliente-indicadores-grid">
          <div><span><Icone nome="payments" />Total gasto líquido</span><strong>{administrador && resumo.financeiro_disponivel ? dinheiro(resumo.total_gasto ?? null) : 'Restrito'}</strong></div>
          <div><span><Icone nome="event" />Atendimentos concluídos</span><strong>{resumo.atendimentos_concluidos}</strong></div>
        </div><p className="cliente-escopo">{descricaoEscopo(resumo)}</p>
      </> : <>
      {administrador && resumo.financeiro_disponivel && <div className="cliente-financeiro-resumo"><span>Total líquido confirmado</span><strong>{dinheiro(resumo.total_gasto ?? null)}</strong><small>{descricaoEscopo(resumo)}</small></div>}
      <details className="cliente-financeiro-filiais"><summary><Icone nome="location_on" />Detalhamento por filial<Icone nome="expand_more" /></summary>
        <ul>{resumo.filiais.map((filial) => <li key={filial.filial_id}>
          {filial.filial_nome}: {filial.atendimentos_concluidos} atendimento(s) concluído(s)
          {administrador && resumo.financeiro_disponivel && filial.total_gasto != null && <> · Total pago líquido {dinheiro(filial.total_gasto)}</>}
        </li>)}</ul>
      </details>
      {administrador && resumo.financeiro_disponivel && <>
        <h3>Histórico financeiro</h3>
        {resumo.movimentacoes?.length ? <ul className="cliente-extrato">{resumo.movimentacoes.map(m => <li key={m.comanda_id} data-origem={m.tipo}>
          <span className="cliente-extrato-icone"><Icone nome={m.tipo === 'agendada' ? 'content_cut' : 'inventory_2'} /></span>
          <div className="cliente-extrato-conteudo"><strong>{m.tipo === 'agendada' ? 'Atendimento agendado' : 'Venda avulsa'}</strong>
          <p>{dataLocal.format(new Date(m.ultima_movimentacao_em))} · {m.filial_nome}</p>
          <dl><div><dt>Pago</dt><dd>{dinheiro(m.recebido)}</dd></div><div><dt>Estornado</dt><dd className={Number(m.estornado) > 0 ? 'cliente-extrato-estorno' : undefined}>{dinheiro(m.estornado)}</dd></div></dl></div>
          <div className="cliente-extrato-liquido" data-positivo={Number(m.total_gasto) > 0}><span>Líquido</span><strong>{dinheiro(m.total_gasto)}</strong></div>
        </li>)}</ul> : <p>Nenhum pagamento registrado no escopo.</p>}
      </>}
      {!administrador && <p>Os valores financeiros deste resumo são exclusivos da administração.</p>}
      </>}
    </>}
  </section>;
}
