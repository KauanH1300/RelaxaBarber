# Promoção por pull na EC2

O GitHub Actions verifica o build em PRs e em `develop`. Promova usando PR de `develop` para `staging`, verifique a homologação, e abra um PR de `staging` para `main`. Os Environments `staging` e `production` permitem exclusivamente as branches `staging` e `main`, respectivamente. Configure `PUBLISH_READY=true` e `PUBLIC_URL` em cada Environment. A publicação exige `DEVOPS_DEPLOY_ENABLED=true` e, para produção, também `DEVOPS_PRODUCTION_ENABLED=true`.

O Actions publica em `ghcr.io/kauanh1300/relaxabarber-staging` ou `ghcr.io/kauanh1300/relaxabarber-production` e assina a proveniência do digest. Os pacotes acadêmicos precisam permitir leitura na EC2. O servidor usa o manifesto pelo digest e a atestação da API pública do GitHub. Mantenha o contexto Docker sem segredos. O workflow usa o `GITHUB_TOKEN` somente para publicar.

## Instalar e acompanhar

Instale `gh` com suporte a `gh attestation verify --source-digest`, Docker Compose, Buildx, Git e Python 3. Copie `pull.sh` e `deploy.sh` para `/srv/relaxabarber/` com modo 0755 e `promocao.py` com modo 0644. Instale as unidades `relaxabarber-pull@.service` e `relaxabarber-pull@.timer` em `/etc/systemd/system/` e execute `sudo systemctl daemon-reload`. Na EC2, o projeto publicado pode carregar `compose.local.yml` ao lado do Compose base para o Mailpit. Preserve os arquivos privados e os volumes.

Para ativar o modo automático, registre em `/srv/relaxabarber/<ambiente>/image.commit` a revisão da imagem saudável correspondente a `image.current`, quando já existir. Crie `/etc/relaxabarber/staging.automatic` e `/etc/relaxabarber/production.automatic` como root e habilite os timers. Isso preserva os digests em execução enquanto as branches ainda apontam para as revisões registradas.

A EC2 busca o commit atual da branch, verifica se ele veio do PR permitido e se o job `publish` passou. Em produção, a revisão de origem do PR também deve estar saudável em staging. O host resolve a tag do commit para um digest e verifica a atestação antes de aplicar a imagem. O link em Deployments acompanha o workflow de publicação. Use o journal e `image.current` para confirmar a promoção efetiva.

Antes de promover a revisão que adiciona o indicador de ambiente, atualize a cópia de `compose.publicacao.yml` na pasta de cada ambiente na EC2. Preserve `settings.env`, `runtime.env` e `compose.local.yml`. O Compose passa `DEPLOY_ENV` como `APP_DEPLOY_ENV` para a API, que mostra **STAGING** nas páginas HTML somente com o valor `staging`.

## Aprovação manual de contingência

Para voltar à seleção manual, desative o modo automático no ambiente correspondente removendo o arquivo vazio `<ambiente>.automatic`.

Depois de conferir o commit e o Actions, escreva em arquivo temporário dentro de `/etc/relaxabarber` e renomeie-o para `staging.approved`. Use modo 0600 e proprietário root. A linha tem três campos separados por espaço.

```text
refs/heads/feat/devops-entrega-final <SHA-do-commit> sha256:<digest-da-imagem>
```

Em staging permanente, use `refs/heads/staging`. Para produção, use `refs/heads/main` e o arquivo `production.approved` após aprovação. Em seguida execute `sudo systemctl start relaxabarber-pull@staging.service` e confira `sudo journalctl -u relaxabarber-pull@staging.service -n 80 --no-pager`. Habilite `sudo systemctl enable --now relaxabarber-pull@staging.timer` para processar futuras aprovações. A EC2 exige correspondência entre o pacote, digest, repositório, workflow assinante, ref e SHA autorizado.

O deploy serializa alterações com `flock`, salva backup do banco e exige HTTP 200 nas três sondas HTTPS. Quando o candidato falha e a revisão do banco é a mesma, a API volta à última imagem saudável. O candidato com falha fica registrado em `image.failed`; um digest novo pode seguir. Para repetir o mesmo candidato após diagnóstico, mova esse marcador para um arquivo de evidência e acione o serviço. Mudanças de revisão em banco existente exigem uma janela de migração e recuperação ensaiada. A recuperação automática preserva os dados e volumes.

## Dois ambientes e apresentação

Para uma apresentação temporária, mantenha staging no IP com o certificado atual e use um hostname DNS que aponte ao mesmo IP para produção, com certificado próprio e Caddy na porta 443. O DNS público `producao.18-217-116-120.sslip.io` resolveu para a EC2 no ensaio. A emissão de certificado para esse nome depende da disponibilidade e dos limites ACME do domínio compartilhado. Confirme a emissão e a renovação após aprovação. Portas distintas no mesmo hostname formam origens distintas para o navegador, mas cookies são compartilhados entre portas. Preserve as origens em hosts separados e as chaves, bancos, redes, volumes e caixas de e-mail exclusivos de cada ambiente.

O Mailpit captura e-mails de confirmação, recuperação e segundo fator para a demonstração acadêmica. Use uma caixa por ambiente vinculada ao loopback e acessível via túnel SSH. A demonstração exercita a geração, entrega SMTP local com STARTTLS e consumo dos códigos. Entrega externa fica fora do escopo.

Mostre o run do Actions com o SHA e o digest, o journal da EC2 com a verificação e as sondas, `image.current`, a revisão Alembic e o painel de infraestrutura via túnel. Demonstre os fluxos com dados fictícios no staging.
