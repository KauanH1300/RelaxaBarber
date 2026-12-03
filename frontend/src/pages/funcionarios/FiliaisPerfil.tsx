import { Icone } from '../../components/Icone';
import type { Filial } from '../../services/filialAtiva';
import type { VinculoFuncionario } from '../../services/funcionarios';
import { CarregandoPerfil } from './CarregandoPerfil';
import './FiliaisPerfil.css';

export function FiliaisPerfil({ filiais, selecionada, vinculos, erro, pendente, tentarNovamente, gerenciar }: {
  filiais: Filial[]; selecionada?: string; vinculos: Record<string, VinculoFuncionario | null>;
  erro: boolean; pendente: boolean; tentarNovamente: () => void; gerenciar: () => void;
}) {
  const vinculadas = filiais.flatMap(filial => {
    const vinculo = vinculos[filial.id];
    return vinculo ? [{ filial, vinculo }] : [];
  }).sort((a, b) => Number(b.vinculo.ativo) - Number(a.vinculo.ativo));
  const ativos = vinculadas.filter(({ vinculo }) => vinculo.ativo).length;
  const inativos = vinculadas.length - ativos;
  const completa = !pendente && !erro;

  return <section className="filiais-perfil" aria-label="Filiais do profissional">
    <header className="filiais-perfil-topo">
      <div><h3>Filiais do profissional</h3><p>Consulte a situação dos vínculos por unidade.</p></div>
      <button type="button" onClick={gerenciar}><Icone nome="location_on" />Gerenciar filiais</button>
    </header>
    {completa ? <div className="funcionario-comissao-cards filiais-perfil-resumo">
      <div><span><Icone nome="check_circle" />Vínculos ativos</span><strong>{ativos}</strong></div>
      <div><span><Icone nome="info" />Vínculos inativos</span><strong>{inativos}</strong></div>
    </div> : pendente && <CarregandoPerfil rotulo="Consultando vínculos" />}
    {erro && <div className="filiais-perfil-erro">
      <p role="alert">Não foi possível consultar todos os vínculos. Os totais estarão disponíveis após a consulta completa.</p>
      <button type="button" onClick={tentarNovamente}>Tentar novamente</button>
    </div>}
    {vinculadas.length ? <ul className="filiais-perfil-lista" aria-label="Filiais vinculadas">
      {vinculadas.map(({ filial, vinculo }) => <li key={filial.id}>
        <span className="filiais-perfil-icone"><Icone nome="storefront" /></span>
        <div><strong>{filial.nome}</strong>{selecionada === filial.id && <small>Filial selecionada</small>}</div>
        <span className="funcionario-situacao" data-ativo={vinculo.ativo}>{vinculo.ativo ? 'Vínculo ativo' : 'Vínculo inativo'}</span>
      </li>)}
    </ul> : completa && <div className="filiais-perfil-vazio">
      <Icone nome="location_on" />
      <div><strong>Nenhum vínculo cadastrado.</strong><p>Use Gerenciar filiais para vincular uma unidade.</p></div>
    </div>}
    <p className="filiais-perfil-orientacao">Os vínculos ativos definem em quais unidades o profissional pode atuar e ter serviços, jornada e comissões configurados, conforme seu perfil.</p>
  </section>;
}
