import { Link } from 'react-router-dom';
import { MarcaEstabelecimento } from '../../components/MarcaEstabelecimento';
import { estabelecimento, software } from '../../config/identidade';
import type { FilialPublica } from '../../services/agendamentoPublico';
import { ContatoInicio, HorariosInicio } from './ContatoInicio';
import { secoesInicio } from './NavegacaoInicio';

export function RodapeInicio({ filial, prefixo = '' }: { filial?: FilialPublica | null; prefixo?: string }) {
  return <footer className="landing-footer">
      <div className="landing-container landing-footer-grid">
        <div><a href={prefixo + "#inicio"}><MarcaEstabelecimento /></a><p>Cuidado nos detalhes. Tempo para você.</p></div>
        <nav aria-label="Navegação do rodapé"><h2>Navegação rápida</h2>
          <a href={prefixo + "#sobre"}>A barbearia</a>
          {secoesInicio.slice(1).map(([id, rotulo]) => <a href={`${prefixo}#${id}`} key={id}>{rotulo}</a>)}
        </nav>
        <div><h2>Horário de funcionamento</h2><HorariosInicio /><Link to="/agendar">Consultar horários</Link><Link to="/cliente/entrar">Portal do cliente</Link>
          <Link to="/login">Área dos funcionários</Link></div>
        <div><h2>Localização e contato</h2><a href={prefixo + "#localizacao"}>Consultar unidades e rotas</a>
          <ContatoInicio />
          {filial && <p>{filial.nome}{filial.endereco && <><br />{filial.endereco}</>}</p>}</div>
      </div>
      <div className="landing-container landing-credito">{estabelecimento.nome} · {software.nome}</div>
    </footer>;
}
