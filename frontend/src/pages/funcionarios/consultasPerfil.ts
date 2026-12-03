import type { RestricoesServicos, VinculoFuncionario } from '../../services/funcionarios';
import type { DadosComissoesFuncionario } from './ComissoesFuncionario';

export type ConsultaPerfil<T> = { dados?: T; erro?: string };

export function criarConsultasPerfil(escopo: string) {
  return {
    escopo,
    vinculos: new Map<string, ConsultaPerfil<VinculoFuncionario | null>>(),
    servicos: {} as ConsultaPerfil<RestricoesServicos>,
    comissoes: {} as ConsultaPerfil<DadosComissoesFuncionario>,
  };
}

export type ConsultasPerfil = ReturnType<typeof criarConsultasPerfil>;

export function contarServicosAtivos(config: RestricoesServicos) {
  const excecoes = new Set(config.restricoes);
  const ativos = config.servicos.filter(servico => servico.ativo);
  const naoRealiza = ativos.filter(servico => excecoes.has(servico.id)).length;
  return { realiza: ativos.length - naoRealiza, naoRealiza };
}
