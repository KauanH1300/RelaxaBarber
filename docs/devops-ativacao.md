# Ativação do servidor e apresentação

## Capacidade da VM

A pilha acadêmica com um ambiente e monitoramento consumiu cerca de 565 MiB de RAM no Docker Desktop. A API e o banco da variante publicada somaram cerca de 132 MiB. As amostras foram feitas em projetos separados. Para dois ambientes e monitoramento, use **0,7–1,0 GiB nos contêineres** como estimativa inicial de carga leve. Reserve **0,4–0,7 GiB** para Linux mínimo, Docker, proxy e serviços auxiliares. O intervalo de planejamento é de **1,1–1,7 GiB em repouso**, com mais **0,5–1 GiB de margem** durante pull, migração, consultas ou reinício. Os intervalos são estimativas, pois não houve teste da pilha dupla em VM Linux.

| VM | Decisão |
| --- | --- |
| 2 GiB | Viável para ensaio condicionado a medições. A pilha completa pode exceder a memória durante deploy. Use imagens GHCR, inclusive a do Grafana, execute um deploy por vez, limite retenção e reserve swap de emergência se o provedor permitir. Não use como único ambiente da apresentação antes de ensaiar com ambos os projetos e tráfego realista. |
| 4 GiB | Preferida. Há margem para dois bancos da aplicação, Zabbix, Grafana, Caddy e um deploy por vez, ainda usando builds externos. Confirme RAM disponível, swap, pico e ausência de reinícios por OOM. |

Nos dois tamanhos, acompanhe `free -h`, `vmstat 1`, `docker stats --no-stream`, `docker system df` e `df -h`. Em 2 GiB, deixe a imagem Grafana pronta antes de iniciar os dois ambientes e mantenha retenção curta. As imagens, os dumps e as camadas extraídas ocupam disco simultaneamente durante a atualização.

## GitHub e SSH

| Escopo | Tipo | Nome | Valor |
| --- | --- | --- | --- |
| Repositório | Variable | `DEVOPS_DEPLOY_ENABLED` | Ausente ou `false` até a VM pronta. Ativar `true` depois. |
| Repositório | Variable | `PRODUCTION_BRANCH` | Opcional. O padrão é `main`; usar `master` ou `Master` se exigido. |
| Cada Environment `staging` e `production` | Variable | `DEPLOY_READY` | `true` somente no ambiente conferido. |
| Cada Environment | Variable | `DEPLOY_HOST`, `DEPLOY_USER` | IP/hostname SSH na porta 22 e usuário dedicado da VM. |
| Cada Environment | Secret | `DEPLOY_SSH_KEY` | Chave privada de deploy, com a pública correspondente cadastrada no usuário da VM. Use chaves distintas. |
| Cada Environment | Secret | `DEPLOY_KNOWN_HOSTS` | Entrada do host SSH conferida com a fingerprint obtida pelo console do provedor. |
| VM, se o GHCR for privado | Credencial no host | Acesso GHCR somente leitura | Configurar no Docker do usuário de deploy. O push usa o `GITHUB_TOKEN` do Actions. |

Restrinja cada Environment à branch correspondente. Quando disponível, use proteção de branch e revisor de produção. PRs para `develop` fazem somente build. A publicação precisa do interruptor do repositório e de uma branch de deploy. O comando SSH exige também `DEPLOY_READY=true`, host/usuário válidos, digest, chave e known_hosts.

## Ubuntu

1. Confira no painel do provedor custo zero, arquitetura, RAM, disco e acesso administrativo. Use Ubuntu com Docker Engine e Compose v2 instalados. Tenha `openssl`, `curl` e `flock` e um usuário SSH dedicado com acesso ao Docker. Acesso ao grupo Docker equivale a privilégios administrativos no host.
2. Clone a revisão aprovada na VM. Com duas sub-redes livres (`172.30.70.0/24` e `172.30.71.0/24`), execute `sudo bash devops/publicacao/preparar-ubuntu.sh USUARIO HOST_STAGING HOST_PRODUCAO`. O script prepara redes, arquivos, segredos locais, TLS de cada PostgreSQL e configuração do Caddy. Ele preserva segredos já criados e não inicia serviços. Se essas sub-redes estiverem ocupadas, ajuste as faixas e IPs no script antes da execução.
3. Configure DNS dos dois hosts, firewall para SSH/80/443 e o relay SMTP por ambiente no `runtime.env`. Preencha os segredos de monitoramento no host. Instale a chave de deploy e confira a fingerprint SSH fora do GitHub Actions. Use as etapas do [guia operacional](devops-publicacao.md) para iniciar a borda, ativar somente staging e cadastrar o primeiro ADMIN.
4. Durante o primeiro deploy, valide HTTPS, cookies e CSRF, SMTP real e as sondas públicas. Aprove staging antes de habilitar `production`. Preserve os volumes, transfira dumps para fora da VM e confirme uma recuperação em banco separado.

## Recuperação do banco

Num PostgreSQL descartável da mesma versão principal, com rede isolada, crie os papéis via `devops/postgres/10-papeis.sql` e um banco vazio `relaxabarber_academico`. Use credenciais distintas da origem e copie o dump por um canal protegido.

```sh
pg_restore --exit-on-error --single-transaction -d relaxabarber_academico backup.dump
psql -X -v ON_ERROR_STOP=1 -d relaxabarber_academico -c 'TABLE alembic_version'
psql -X -v ON_ERROR_STOP=1 -d relaxabarber_academico -c 'SET ROLE relaxabarber_academico_app; SELECT count(*) FROM public.clientes;'
```

Compare a revisão Alembic e a contagem com a origem antes de conectar a aplicação à cópia. O dump PostgreSQL preserva os dados e ACLs do banco. Papéis globais e credenciais são preparados antes da restauração. Para promover um banco restaurado, preserve o banco anterior e valide a cópia com a revisão da aplicação correspondente. O ensaio restaurou com sucesso o dump acadêmico em PostgreSQL 16 sem rede, com a revisão `b7c1e49f203d`, três clientes, dois editados durante o teste e leitura bem-sucedida pelo papel de runtime.

## Demonstração em cinco minutos

1. **0:00–0:45** — Mostrar as branches e o run de staging com o digest implantado. Abrir as duas URLs HTTPS quando estiverem disponíveis.
2. **0:45–2:15** — Mostrar `/health`, `/ready` e a documentação Postman. Exibir o relatório Newman. Demonstrar cadastro JSON, alteração, nova leitura e uma recusa de acesso em staging fictício.
3. **2:15–3:00** — Mostrar os projetos Docker independentes, os volumes e a revisão Alembic. Apresentar a comparação do backup restaurado.
4. **3:00–4:30** — Mostrar descoberta no Zabbix, estado, CPU, RAM, disco e tráfego no Grafana. Use o histórico já registrado, ou faça a interrupção controlada em staging com tempo para a coleta.
5. **4:30–5:00** — Mostrar o run de produção e o commit da entrega. Se as URLs ou os runs ainda estiverem pendentes, apresentar esses itens como pendentes e usar as evidências locais aprovadas para os demais requisitos.
