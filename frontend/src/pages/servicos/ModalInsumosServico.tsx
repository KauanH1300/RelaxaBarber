import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { InsumosServico } from './InsumosServico';

export function ModalInsumosServico() {
  const { id } = useParams();
  const { nomeServico } = useOutletContext<{ nomeServico: string }>();
  const navigate = useNavigate();
  if (!id) return null;

  return <InsumosServico servicoId={id} nomeServico={nomeServico}
    fechar={() => navigate('..', { replace: true })} />;
}
