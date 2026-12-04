# Bases do dashboard Gerencial

## Correção das agregações

A consulta anterior não retornava composição do faturamento, ranking de produtos ou recebimentos por forma de pagamento. Os gráficos não podiam ser preenchidos apenas com os totais financeiros. Foram adicionadas agregações de leitura ao mesmo endpoint, mantendo os campos e as regras anteriores. Não houve migração nem alteração nas operações financeiras.

O faturamento considera comandas com fechamento financeiro registrado no período e usa os valores após descontos e cortesias. A composição entre serviços e produtos utiliza o mesmo rateio dos abatimentos já aplicado no relatório.

Os recebimentos por forma de pagamento são valores brutos pelas datas efetivas. O recebido líquido desconta os estornos pelas suas próprias datas efetivas. A distribuição por forma de pagamento não representa o caixa líquido.

O saldo a receber apresenta a posição atual das comandas com origem no período selecionado. A origem é a data do agendamento ou a data de abertura local da venda avulsa. Soma o total calculado dos itens menos os pagamentos e mais os estornos de cada comanda. Comandas canceladas são excluídas. Quando existem comandas sem controle financeiro verificado, o indicador retorna nulo e informa a quantidade desses registros.

Comissões a pagar utiliza os eventos históricos e as alocações de repasses líquidos de estornos, incluindo as parcelas já consolidadas em fechamentos. O saldo é apurado por item e por profissional antes da soma. O valor elegível para um novo fechamento continua disponível no contrato anterior e não representa o total devido.

As séries de evolução incluem agrupamentos zerados somente após a consulta completa do período. Erros de consulta preservam os dados anteriores e apresentam um aviso. Campos de agregação ausentes exibem indisponibilidade, enquanto uma coleção vazia recebida com sucesso representa ausência de movimento.

## Limites preservados

O ticket médio usa atendimentos com fechamento financeiro no período. Atendimentos, clientes e taxas da agenda usam a data do atendimento. O histórico usa a data de registro e contempla todos os profissionais da filial, conforme seu contrato existente. O profissional do caixa e faturamento é o da comanda, enquanto as comissões seguem os eventos de cada profissional.

As referências históricas permanecem identificadores dos eventos originais. O endpoint atual não informa o tipo de destino necessário para transformar todas as referências em links de comandas. A menor extensão futura seria retornar o tipo do recurso e seu identificador de comanda quando comprovados por cada fonte.

Nenhum indicador de despesas, margem ou lucro é calculado.

## Refinamento da visão geral

A comparação consulta o mesmo endpoint para o intervalo imediatamente anterior, com a mesma quantidade de dias e os mesmos filtros de filial e profissional. São comparados faturamento, recebido líquido, atendimentos concluídos, clientes distintos, ticket médio e taxa de cancelamento. A taxa usa diferença em pontos percentuais. Uma base anterior nula não gera comparação; uma base zero não gera percentual de variação. Falhas na consulta comparativa não apagam o dashboard e não produzem valores simulados.

Saldos a receber e comissões a pagar não têm comparação: o contrato retorna posições atuais por origem, sem snapshots históricos. Comparar dois conjuntos de origens diferentes não provaria a evolução histórica desses saldos.

Na investigação somente leitura da base local, a comanda sem verificação no intervalo de 01/12/2026 a 03/12/2026 pertence a uma reserva do portal, está pendente, possui itens e não possui pagamentos registrados. A conferência explícita de `habilitacao_financeira.conferir` está disponível. A ausência do controle é uma proteção existente: não comprova dívida nem pagamento. O dashboard não deve criar o controle automaticamente. Nenhum registro foi habilitado, conciliado ou modificado nesta investigação.

O movimento por dia e horário usa exclusivamente atendimentos concluídos da consulta completa, incluindo contagens zero. O destaque de maior volume é descritivo, sem projeções, e só aparece com pelo menos três atendimentos e um único agrupamento de maior contagem. O ranking de produtos é exibido quando há produtos faturados; os rankings resumidos não alteram a coleção completa da aba Desempenho.

O recorte visual por horário utiliza o expediente atual cadastrado da filial nos dias da semana presentes no período. Intervalos parciais são incluídos no agrupamento horário correspondente. Registros reais fora dessas faixas permanecem visíveis; o expediente atual não é tratado como histórico de horários de funcionamento. Sem configuração ou em caso de falha na consulta, os 24 horários permanecem disponíveis com explicação contextual. A linha sem profissional é excluída somente do ranking resumido, mantendo os valores e os relatórios completos.

## Verificação

O teste `frontend/tests/gerencial.browser.mjs` utiliza uma API simulada exclusivamente no navegador de teste e verifica os oito indicadores, os gráficos, a exportação única, a preservação de consultas ao alternar abas e o layout móvel. Pode ser executado com `node tests/gerencial.browser.mjs`; `GERENCIAL_ORIGIN` permite verificar a interface servida na porta de homologação.

O teste de integração `test_gerencial_dashboard.py` utiliza PostgreSQL descartável e sessão autenticada, incluindo saldo por origem, zeros confirmados, filtro de profissional, comissão consolidada, repasse parcial, estorno de repasse e recebimento por forma de pagamento.

Na execução conjunta, os 12 testes existentes de Repasses passaram. Os quatro testes legados de `integration_tests/test_gerencial.py` falharam antes das verificações do relatório: três enviam autenticação antiga por bearer token e recebem 401; um utiliza a fixture de administrador sem confirmação exigida para fechamento e recebe acesso negado. Essas fixtures precisam ser atualizadas para a sessão e os requisitos atuais; nenhuma validação de segurança foi flexibilizada.
