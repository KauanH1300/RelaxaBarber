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

## Verificação

O teste `frontend/tests/gerencial.browser.mjs` utiliza uma API simulada exclusivamente no navegador de teste e verifica os oito indicadores, os gráficos, a exportação única, a preservação de consultas ao alternar abas e o layout móvel. Pode ser executado com `node tests/gerencial.browser.mjs`; `GERENCIAL_ORIGIN` permite verificar a interface servida na porta de homologação.

O teste de integração `test_gerencial_dashboard.py` utiliza PostgreSQL descartável e sessão autenticada, incluindo saldo por origem, zeros confirmados, filtro de profissional, comissão consolidada, repasse parcial, estorno de repasse e recebimento por forma de pagamento.

Na execução conjunta, os 12 testes existentes de Repasses passaram. Os quatro testes legados de `integration_tests/test_gerencial.py` falharam antes das verificações do relatório: três enviam autenticação antiga por bearer token e recebem 401; um utiliza a fixture de administrador sem confirmação exigida para fechamento e recebe acesso negado. Essas fixtures precisam ser atualizadas para a sessão e os requisitos atuais; nenhuma validação de segurança foi flexibilizada.
