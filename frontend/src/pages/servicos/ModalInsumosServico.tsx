import { useNavigate, useParams } from 'react-router-dom';
import { Icone } from '../../components/Icone';
import { ClienteOverlay } from '../unidade/ClienteOverlay';
import { InsumosServico } from './InsumosServico';
import './servicos.css';

export function ModalInsumosServico() {
  const { id } = useParams();
  const navigate = useNavigate();
  if (!id) return null;

  const fechar = () => navigate('..', { replace: true });
  return <ClienteOverlay aninhado rotulo="Configurar insumos" fechar={fechar}>
    <div className="novo-servico-form servicos-modal-insumos">
      <header className="cliente-modal-cabecalho novo-servico-cabecalho">
        <h2>Configurar insumos</h2>
        <button className="novo-servico-fechar" type="button" aria-label="Fechar" onClick={fechar}>
          <Icone nome="close" />
        </button>
      </header>
      <div className="novo-servico-conteudo">
        <InsumosServico servicoId={id} />
      </div>
    </div>
  </ClienteOverlay>;
}
