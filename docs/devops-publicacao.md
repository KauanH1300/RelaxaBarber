# Publicação DevOps em uma VM Linux

Use também o [roteiro de ativação](devops-ativacao.md) para preparar o Ubuntu, configurar os dois Environments e ensaiar a restauração.

Use uma VM já disponível com custo zero confirmado, Docker Engine, Compose v2, Bash, curl, flock e OpenSSL. A imagem da raiz executa o frontend e a API juntos. Staging e produção têm bancos, volumes e redes próprios. As portas públicas são 80 e 443 para o Caddy. Restrinja SSH à administração e ao mecanismo de deploy aprovado no provedor. Zabbix e Grafana escutam somente no loopback, acessível via túnel SSH.

Uma VM de 4 GiB pode servir ao ensaio de baixo tráfego com imagens pré-construídas e logs limitados. Valide a memória durante pull e migração antes da apresentação. Em 8 GiB há mais folga para picos e cache. Use, como ponto de partida, 25 a 40 GiB de disco conforme as cotas gratuitas e confira `docker system df`, os volumes e os backups.

## Instalação inicial

1. Escolha dois hostnames DNS próprios ou subdomínios delegados ao grupo. Aponte ambos para o IP da VM e permita a validação ACME do Caddy. Se o provedor oferecer outra forma de HTTPS, valide forwarding, origem e a identidade do proxy antes de alterar a configuração.
2. Prepare `/srv/relaxabarber/{staging,production,borda}` com leitura restrita. Instale `devops/publicacao/deploy.sh` em `/srv/relaxabarber/deploy.sh` com permissão de execução. Em cada ambiente, copie `compose.publicacao.yml`, `pg_hba.conf`, `operacao.py`, `devops/postgres/10-papeis.sql` e `backend/integration_tests/runtime_roles.py`. Copie `compose.borda.yml` e `Caddyfile` para `borda`. Atualize explicitamente esses arquivos operacionais quando houver uma alteração de infraestrutura.
3. Crie duas redes bridge externas com sub-redes livres e sem sobreposição. Exemplo para uma VM que dispõe de ambas as faixas.

   ```sh
   docker network create --subnet 172.30.70.0/24 relaxabarber-borda-staging
   docker network create --subnet 172.30.71.0/24 relaxabarber-borda-production
   ```

4. Em cada ambiente, crie `settings.env` com `DEPLOY_ENV`, `PUBLIC_HOST`, `PROXY_IP`, `DB_ADMIN_PASSWORD`, `DB_APP_PASSWORD` e `APP_SECRET_KEY`. Use segredos hexadecimais distintos gerados por `openssl rand -hex 32`. Use `172.30.70.2` e `172.30.71.2` para o proxy se tiver adotado as sub-redes do exemplo. Em `runtime.env`, configure SMTP com TLS e remetente aprovado. Para a vitrine, configure Storage separado em cada ambiente se o upload fizer parte da demonstração. Restrinja ambos os arquivos de runtime a 0600.
5. Em cada ambiente, emita um certificado PostgreSQL de CA própria com SAN `DNS:banco`. Execute em diretório privado com `umask 077`. Preserve a CA em local seguro para renovar o certificado. O Compose faz a cópia da chave para dentro do contêiner com modo 0600 e proprietário postgres.

   ```sh
   mkdir -p tls
   chmod 755 tls
   openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj '/CN=CA PostgreSQL RelaxaBarber' -keyout ca.key -out tls/ca.crt
   openssl req -new -newkey rsa:2048 -nodes -subj '/CN=banco' -keyout tls/server.key -out banco.csr
   printf 'subjectAltName=DNS:banco\nextendedKeyUsage=serverAuth\n' > banco.ext
   openssl x509 -req -in banco.csr -CA tls/ca.crt -CAkey ca.key -CAcreateserial -days 90 -extfile banco.ext -out tls/server.crt
   chmod 644 tls/ca.crt tls/server.crt
   ```

6. Em `borda`, defina `STAGING_HOST`, `PRODUCTION_HOST`, `STAGING_PROXY_IP` e `PRODUCTION_PROXY_IP` em `.env`. Inicie o proxy com `docker compose -p relaxabarber-borda -f compose.borda.yml up -d`.

## CI/CD e banco

- No GitHub, configure os ambientes `staging` e `production`, com restrições de branches, variáveis `DEPLOY_HOST`, `DEPLOY_USER` e secrets `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`. Confirme a fingerprint por um canal administrativo independente. Use conta e chave de deploy dedicadas. Acesso ao Docker equivale a acesso administrativo à VM. Se o GHCR estiver privado, autentique a VM com uma credencial somente de leitura.
- No nível do repositório, defina `PRODUCTION_BRANCH` se o avaliador exigir `master` ou `Master`. O padrão é `main`. Ative `DEVOPS_DEPLOY_ENABLED=true` somente após preparar a VM e verificar o SSH. Defina `DEPLOY_READY=true` separadamente em cada Environment preparado. O workflow executa build em PRs para `develop` e, com a publicação habilitada, publica a imagem das branches de deploy no GHCR. O deploy usa o digest e serializa por ambiente.
- O deploy sobe o PostgreSQL, registra a revisão, faz um dump, migra com papel separado e atualiza somente a API. Testa `/`, `/health` e `/ready` por HTTPS. Após falha, tenta recuperar a imagem anterior quando a revisão Alembic é a mesma. Se a revisão mudou, confirme compatibilidade antes de qualquer mudança na aplicação. Teste a restauração do dump em banco separado. Guarde o dump fora da VM para recuperar de perda de disco e preserve os volumes.
- Para o primeiro ADMIN, execute no diretório do ambiente `APP_IMAGE="$(cat image.current)" docker compose -p relaxabarber-<ambiente> --env-file settings.env -f compose.publicacao.yml run --rm migrar python /operacao/operacao.py admin`. Digite o UUID da filial ativa e as credenciais no terminal interativo. O primeiro login exige confirmação e código por e-mail.

## Monitoramento compartilhado

A partir de uma cópia do repositório na VM, prepare o arquivo privado de monitoramento conforme [o guia original](devops-monitoramento.md) e inclua `MON_STAGING_URL` e `MON_PRODUCTION_URL` com as origens HTTPS. Inicie o projeto à parte.

```sh
docker compose -p relaxabarber-observabilidade --env-file devops/.env.monitoramento \
  -f compose.monitoramento.yml -f compose.metricas.yml -f compose.monitoramento-publicado.yml \
  up -d --build --wait grafana
```

O Server reutiliza as sondas existentes e cadastra front-end, health e readiness para cada ambiente. O Agent 2 usa o template oficial Docker da linha 7.0 incluído no Zabbix. O proxy local aceita apenas leituras específicas no socket privado e restringe descoberta e inspeção aos prefixos de staging e produção. O dashboard de infraestrutura exibe CPU, RAM, tráfego, estado, ocupação do filesystem dos volumes Docker e disponibilidade HTTPS. O disco do dashboard é o filesystem que hospeda os volumes Docker. O painel acadêmico original continua disponível no ensaio local.

Use o túnel SSH para `18083` e `18084`. Depois do primeiro boot, remova a variável com a senha inicial de fábrica e preserve os outros segredos junto aos volumes. Para uma demonstração curta, configure no Zabbix **Administration → Housekeeping** o histórico global de 7 dias e tendências de 30 dias. A composição limita o tamanho dos logs dos serviços publicados. Interrompa e recupere somente a API de staging para demonstrar a coleta.

## Postman

Importe a coleção em `postman/` e selecione a pasta **Disponibilidade**. Em um ambiente privado com dados fictícios, use os pedidos de CSRF, login, renovação de CSRF, confirmação de código do ADMIN (quando houver 202), novo CSRF e `GET /auth/me`. Se houver mais de uma filial, preencha o UUID do contexto. Rode **Fluxo · Cadastro idempotente**, depois `PATCH /clientes/{cliente_id}` com um nome fictício atualizado e faça uma nova leitura seguida de logout. Configure `executar_escrita=true` somente em ambiente descartável. Para publicar, use a documentação da coleção com exemplos saneados e valores compartilhados vazios. Gere o OpenAPI em ambiente local para comparar o contrato, mantendo a documentação interativa desativada na publicação.

O ensaio automatizado `node postman/demonstracao.cjs` usa Newman 6.2.1 disponível no `NODE_PATH`. Forneça `QA_BASE_URL` e `QA_MAILPIT_URL` de loopback do projeto descartável, `QA_ADMIN_PASSWORD` e `QA_FILIAL_ID` por variáveis privadas. O script insere o código do Mailpit e valida HTTP, JSON, acesso anônimo, CSRF, entrada inválida, criação, idempotência, alteração, leitura e logout. O relatório contém somente os nomes das operações, códigos HTTP e resultados das asserções.
