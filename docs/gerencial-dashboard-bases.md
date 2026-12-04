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

O histórico preserva os identificadores originais e acrescenta nomes, cargos cadastrais e referências relacionadas numa única projeção SQL. A busca e os filtros são aplicados antes da paginação e da contagem. A interface solicita sete registros; os identificadores técnicos permanecem no modal de detalhes. Não há numeração sequencial de comanda no contrato atual: quando disponível, a referência utiliza explicitamente o código público do atendimento, além dos nomes vinculados. Vendas avulsas não recebem números inventados.

O nome e o cargo resolvidos são do cadastro atual, não snapshots históricos. Autores clientes e usuários são tratados separadamente; ausência de autor é exibida como não identificada e nunca interpretada como ação do sistema. O fechamento automático por recebimentos só recebe essa sinalização quando há vínculo entre os fingerprints persistidos do fechamento e dos pagamentos na mesma comanda e filial, mantendo o usuário iniciador como responsável. Nenhum fingerprint é exposto na resposta. Valores e motivos vêm dos registros originais; as tabelas de auditoria não são modificadas.

Nenhum indicador de despesas, margem ou lucro é calculado.

## Aba Desempenho: produtividade, demanda e vendas

O resumo acrescenta `desempenho` com a quantidade de serviços ativos nas comandas de atendimentos concluídos, unidades de produtos nas comandas com fechamento financeiro, estados explícitos da agenda e o cruzamento real de dia da semana e hora de início dos atendimentos concluídos. O cruzamento é agrupado sobre os próprios agendamentos, nunca obtido pela combinação de totais marginais. Sem a agregação completa, a interface informa indisponibilidade em vez de simular células.

Serviços realizados seguem a data e o estado concluído da agenda, incluindo cortesias. Se existir um atendimento concluído sem comanda compatível, a quantidade retorna nula com `atendimentos_sem_base_servicos`; não se apresenta uma contagem parcial como completa. Produtos vendidos e os rankings de itens mantêm a base existente de comandas com fechamento financeiro no período, após descontos e cortesias. Por isso, o total operacional de serviços pode diferir das quantidades do ranking financeiro de itens.

Cada profissional recebe `base_ticket` e `ticket_medio`, seguindo a mesma definição do ticket global: valor das comandas agendadas com fechamento financeiro dividido pela quantidade desses fechamentos. Não se divide o faturamento pela contagem de concluídos na agenda, que tem outra base temporal. Ausência de base produz nulo. Vendas sem profissional ficam em um resumo separado, permanecendo nas agregações financeiras e exportações.

O mapa de calor usa o expediente atual e preserva registros fora das faixas cadastradas, inclusive em dias hoje configurados como fechados. A distribuição de ocorrências usa cada estado explicitamente registrado, incluindo pendentes, aguardando e em atendimento. Esses estados não são tratados como concluídos. Os relatórios de profissionais, serviços e produtos usam paginação local de sete registros, sem limitar as agregações e a exportação existentes.

## Aba Financeiro: vendas e comissões na mesma base

O endpoint conserva seus campos anteriores e acrescenta `financeiro` e `financeiro_periodos`. Ambos contêm faturamento bruto, descontos e cortesias, faturamento, recebimentos, estornos, recebido líquido, comissões sobre vendas e receita após comissões. As novas seções também são acrescentadas ao CSV, preservando as seções existentes.

As comissões sobre vendas são as comissões **geradas**, não liberadas nem pagas, dos itens das comandas com fechamento financeiro no período. A consulta vincula os eventos históricos à mesma filial, comanda e chave da operação que registrou o fechamento. São contemplados fechamento explícito, quitação por recebimentos confirmados, benefícios/cortesias e ajustes de itens que encerram a comanda. Os percentuais atuais do catálogo nunca são consultados. Pagamentos parciais e estornos anteriores ao fechamento já estão refletidos nas regras e nos eventos da operação de origem; não são subtraídos novamente do faturamento ou da comissão gerada.

A validação exige a correspondência entre os snapshots dos itens e seus eventos no fechamento. Eventos de itens inativados só podem contribuir com zero. Quando a comissão está explicitamente desativada e não existem snapshots ou eventos, a comissão zero é comprovada pela regra existente. Se a evidência estiver incompleta ou inconsistente, `comissoes_vendas` e `receita_apos_comissoes` retornam nulo para o agrupamento afetado e para o total, com `comandas_comissao_indisponivel` informando a lacuna. Não se soma um total parcial apresentado como completo. Na evolução, os agrupamentos indisponíveis permanecem como lacunas.

A receita após comissões é o faturamento menos as comissões dessas mesmas vendas. Não é lucro líquido, não deduz despesas e não representa saldo de caixa. Estornos seguem as datas efetivas no caixa. As regras atuais impedem novas operações financeiras após o fechamento; não foi criada reabertura ou política retroativa para viabilizar o relatório.

O filtro financeiro de profissional continua selecionando o responsável pelas comandas; as comissões sobre essas vendas contemplam todos os profissionais dos respectivos itens. Já o resumo de comissões existente continua seguindo o profissional dos eventos e a data de origem. Saldos a receber e a pagar conservam sua posição atual por origem, com explicação contextual na interface.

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
