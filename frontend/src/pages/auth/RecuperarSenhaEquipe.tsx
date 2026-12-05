import { RecuperacaoSenha } from '../../components/RecuperacaoSenha';
import { redefinirSenhaEquipe, solicitarCodigoEquipe, verificarCodigoEquipe } from '../../services/auth';

export function RecuperarSenhaEquipe() {
  return <RecuperacaoSenha publico="equipe" login="/login"
    solicitar={solicitarCodigoEquipe} verificar={verificarCodigoEquipe} redefinir={redefinirSenhaEquipe} />;
}
