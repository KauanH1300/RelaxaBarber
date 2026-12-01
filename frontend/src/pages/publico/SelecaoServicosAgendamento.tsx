import { useState } from 'react';
import type { FilialPublica } from '../../services/agendamentoPublico';
import type { Servico } from '../../services/servico';
import { SimboloAgendamento } from './EstruturaAgendamento';
import { precoPublico, useCatalogoPublico } from './useCatalogoPublico';

export function SeletorUnidade({ unidades, selecionada, alterar }: {
  unidades: FilialPublica[];
  selecionada?: FilialPublica;
  alterar: (id: string) => void;
}) {
  return <div className="agendar-unidade">
    <span className="agendar-unidade-icone"><SimboloAgendamento nome="location_on" /></span>
    <div className="agendar-unidade-dados">
      <span>Unidade</span>
      <strong>{selecionada?.nome ?? 'Selecione uma unidade'}</strong>
      {selecionada?.endereco && <small>{selecionada.endereco}</small>}
    </div>
    {unidades.length > 1 && <div className="agendar-unidade-controle">
      <span aria-hidden="true">{selecionada ? 'Alterar' : 'Selecionar'} <SimboloAgendamento nome="expand_more" /></span>
      <select aria-label="Unidade" value={selecionada?.id ?? ''} onChange={e => alterar(e.target.value)}>
        <option value="" disabled>Selecione uma unidade</option>
        {unidades.map(({ id, nome, endereco }) => <option key={id} value={id}>
          {nome}{endereco ? ` · ${endereco}` : ''}
        </option>)}
      </select>
    </div>}
  </div>;
}

type DadosServico = Servico & { descricao?: string };

export function SelecaoServicosAgendamento({ servicos, selecionados, alternar }: {
  servicos: DadosServico[];
  selecionados: string[];
  alternar: (id: string, ativo: boolean) => void;
}) {
  const { servicos: catalogo } = useCatalogoPublico();
  const [filtro, setFiltro] = useState<string | null>(null);
  const detalhes = new Map<string, DadosServico>(catalogo.map(servico => [servico.id, servico]));
  const itens = servicos.map(servico => ({
    ...servico,
    categorias: servico.categorias ?? detalhes.get(servico.id)?.categorias ?? [],
    descricao: servico.descricao ?? detalhes.get(servico.id)?.descricao,
  }));
  const categorias = [...new Map(itens.flatMap(servico => servico.categorias)
    .map(categoria => [categoria.id, categoria])).values()]
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const categoriaAtiva = categorias.find(categoria => categoria.id === filtro);
  const visiveis = categoriaAtiva ? itens.filter(servico => servico.categorias.some(c => c.id === filtro)) : itens;

  return <>
    {categorias.length > 0 && <div className="agendar-filtros" role="group" aria-label="Categorias de serviços">
      <button type="button" aria-pressed={!categoriaAtiva} onClick={() => setFiltro(null)}>Todos</button>
      {categorias.map(categoria => <button key={categoria.id} type="button"
        aria-pressed={categoriaAtiva?.id === categoria.id} onClick={() => setFiltro(categoria.id)}>
        {categoria.nome}
      </button>)}
    </div>}
    <fieldset className="agendar-servicos">
      <legend><SimboloAgendamento nome="content_cut" />{categoriaAtiva?.nome ?? 'Serviços disponíveis'}</legend>
      <div className="agendar-lista">
        {visiveis.map(servico => <label className="agendar-servico" key={servico.id}>
          <input type="checkbox" aria-label={servico.nome} aria-describedby={`agendar-detalhes-${servico.id}`}
            checked={selecionados.includes(servico.id)}
            onChange={e => alternar(servico.id, e.target.checked)} />
          <span className="agendar-servico-texto">
            <strong>{servico.nome}</strong>
            <span className="agendar-servico-info" id={`agendar-detalhes-${servico.id}`}>
              {servico.descricao && <span className="agendar-servico-descricao">{servico.descricao}</span>}
              <span className="agendar-servico-detalhes">
                <b>{precoPublico(servico.preco)}</b>
                <span><SimboloAgendamento nome="schedule" />{servico.tempo_estimado} min</span>
              </span>
            </span>
          </span>
          <span className="agendar-servico-acao" aria-hidden="true">
            {selecionados.includes(servico.id)
              ? <><SimboloAgendamento nome="check_circle" />Selecionado</>
              : <><SimboloAgendamento nome="add" />Adicionar</>}
          </span>
        </label>)}
      </div>
    </fieldset>
  </>;
}
