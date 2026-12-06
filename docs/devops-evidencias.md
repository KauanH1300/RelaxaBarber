# Evidências do ensaio DevOps

Base `v1.0.0-academica` (`01bb7da`), Docker Engine 29.9.2, Compose 5.6.1, PostgreSQL 16, Zabbix 7.0.32, Grafana 12.4.0, plugin Zabbix 6.2.1 e Newman 6.2.1. O ensaio usou projetos Docker e volumes próprios. Aplicação acadêmica em `127.0.0.1:28082`, Mailpit em `28025`, Zabbix em `28083` e Grafana em `28084`.

| Verificação | Resultado |
| --- | --- |
| Aplicação acadêmica | `/`, `/health` e `/ready` retornaram 200. Alembic chegou a `b7c1e49f203d`. Dois clientes fictícios editados permaneceram disponíveis no banco após reiniciar o PostgreSQL do ensaio. |
| Zabbix e Grafana existentes | A fonte confirmou a API Zabbix 7.0.32. Cada um dos quatro painéis existentes retornou 13 pontos em uma janela de cinco minutos. Ao parar e restaurar a API, `health` e `ready` registraram a sequência 0 → 1 → 0 no indicador de falha. |
| Agent 2 | `docker.ping=1`; descoberta passiva validada do Zabbix Server. O agente registrou CPU, RAM, RX/TX, estado e espaço de disco. A API isolada foi observada em estado `exited` durante a interrupção. O proxy restringe a descoberta e a inspeção aos nomes do projeto de teste. Inventário de imagens e uso detalhado de camadas ficam fora dos endpoints permitidos. |
| Painéis novos | A consulta via API do Grafana retornou 9 séries de CPU, 9 de RAM, 18 de tráfego RX/TX, 11 de estado e 1 de disco do Docker. O painel de sondas públicas espera as URLs de staging e produção. |
| Postman | Newman executou 19 de 19 requisições com 37 asserções e zero falhas. Verificou login ADMIN 202, código do Mailpit 200, sessão 200, acesso anônimo 401, bloqueio CSRF 403, validação 422, criação e replay 201, alteração e releitura 200 e logout 204. |
| Compose de publicação | Em projeto separado, migração de banco vazio chegou a `b7c1e49f203d`; `/health` e `/ready` internos responderam 200. `pg_stat_ssl` confirmou uma conexão TLS do usuário restrito da API. O dump em formato custom foi criado e seu catálogo foi lido por `pg_restore -l`. |
| Configuração | Os Compose de ensaio, publicação, borda e observabilidade passaram em `docker compose config --quiet`. A imagem Caddy aceitou o Caddyfile com `caddy validate`. O workflow foi analisado por parser YAML e o script de deploy passou em `bash -n`. |

A primeira criação de conta via pipe do PowerShell incluiu CR na senha fictícia. A execução usou a senha efetivamente cadastrada e manteve a segurança da aplicação. Ao repetir o diagnóstico, foram reabertas somente as janelas de rate limit da conta criada no banco descartável. O `PATCH` usa o UUID da filial na query. A descoberta Docker exigiu aumentar o timeout dos itens do agente no Zabbix para 15 s e reduzir o cache de nomes da fonte Grafana para 1 min.

## Recursos observados

| Recurso | Amostra |
| --- | --- |
| Pilha acadêmica e monitoramento | 9 contêineres em execução, cerca de 565 MiB de RAM e soma de aproximadamente 4% de CPU em uma amostra de `docker stats --no-stream`. |
| Armazenamento persistente | 66 MiB no volume PostgreSQL da aplicação, 238 MiB no do Zabbix e 1,4 MiB no do Grafana, medidos com `du -sh`. |
| Imagens construídas | Imagem da aplicação 335.336.648 bytes e imagem Grafana com plugin 1.054.578.357 bytes, conforme `docker image inspect`. Esse valor não mede o espaço físico incremental após deduplicação. |
| Variante de publicação | API e PostgreSQL somaram cerca de 132 MiB de RAM. A amostra de CPU durante atividade do banco registrou cerca de 59% na API e 132% no PostgreSQL. |

As medições são instantâneas no Docker Desktop. O consumo total da VM, o pico do build, o deploy via SSH, a emissão do certificado público, a entrega SMTP externa, o painel das duas URLs públicas e a recuperação em um servidor remoto exigem validação na VM gratuita. Guia operacional em [Publicação DevOps](devops-publicacao.md).
