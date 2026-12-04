# Provisionar o primeiro ADMIN de produção

O workflow **Provisionar primeiro ADMIN de producao** executa `python -m app.bootstrap_admin` em um runner do GitHub Actions. O processo é manual, separado da inicialização da API e dispensa terminal remoto no Render.

## Antes de executar

1. Aplique ao banco Supabase de produção as migrações do mesmo commit que executará o workflow. A cadeia atual cria uma empresa e a **Filial inicial** ativa, com ID `97fa517c-d7d7-4e97-a9ea-e332699918fd`. Confirme o ID da filial escolhida e que ela e sua empresa estão ativas.
2. Em **Settings → Environments**, configure o ambiente `production` com aprovação obrigatória por um revisor autorizado e acesso restrito à branch padrão protegida. Desative a autoaprovação e o bypass, quando disponíveis. Confirme que o repositório tem suporte às regras necessárias antes de adicionar os secrets. O nome no YAML referencia o ambiente, cujas proteções são configuradas no GitHub. Em repositórios privados, a aprovação obrigatória exige um plano compatível. Consulte a [documentação de proteção de ambientes do GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments#required-reviewers).
3. Use uma credencial temporária com acesso integral às contas da equipe e às tabelas usadas pelo comando, inclusive às linhas protegidas por RLS. A credencial precisa poder bloquear `public.alembic_version` e `public.usuarios`, ler e bloquear a empresa e a filial e inserir em `public.usuarios` e `public.usuario_filiais`. Use o papel de migração com essas permissões; mantenha o papel da API separado. Para um runner IPv4, use a URL do **Session pooler** na porta `5432`. A conexão direta também é aceita quando o runner alcança o host direto do projeto. A porta `6543` do pooler de transações é recusada.

Configure as seguintes **variáveis do ambiente** com valores conferidos no projeto Supabase de produção.

| Variável | Valor |
| --- | --- |
| `BOOTSTRAP_EXPECTED_PROJECT_REF` | Identificador do projeto Supabase |
| `BOOTSTRAP_EXPECTED_HOST` | Host exato da conexão aprovada |
| `BOOTSTRAP_EXPECTED_DATABASE` | Nome do banco |
| `BOOTSTRAP_EXPECTED_DB_ROLE` | Papel retornado por `current_user`, sem o sufixo de projeto do pooler |
| `BOOTSTRAP_FILIAL_ID` | UUID da filial ativa escolhida |

Cadastre os seguintes **secrets temporários somente no ambiente protegido**.

| Secret | Valor |
| --- | --- |
| `BOOTSTRAP_DATABASE_URL` | DSN PostgreSQL do projeto, com senha e porta 5432; a única opção de consulta aceita é `sslmode=verify-full` |
| `BOOTSTRAP_DB_CA` | Certificado CA em formato PEM fornecido pelo Supabase |
| `BOOTSTRAP_ADMIN_NAME` | Nome do primeiro ADMIN |
| `BOOTSTRAP_ADMIN_EMAIL` | E-mail acessível pelo titular |
| `BOOTSTRAP_ADMIN_PASSWORD` | Senha inicial compatível com a política de equipe, de 15 a 128 caracteres e fora da lista de senhas comuns |

## Execução e limpeza

Na branch padrão protegida e no commit compatível com o banco, abra **Actions → Provisionar primeiro ADMIN de producao → Run workflow**, marque a confirmação e aguarde a aprovação do ambiente. A habilitação explícita e `ENV=production` são exigidas pelo comando.

O comando valida o destino com TLS e confere o nome do banco, o papel conectado e a revisão Alembic dentro da transação. A criação do ADMIN e do vínculo com a filial é atômica. A execução é recusada se já existir um ADMIN, mesmo inativo ou pendente de confirmação, ou se o e-mail já pertencer a uma conta da equipe. Uma reexecução retorna erro sem atualizar credenciais.

Depois do sucesso, acesse a aplicação publicada pelo fluxo normal de login da equipe e confirme o e-mail pelo fluxo da aplicação, com SMTP configurado. As regras de 2FA continuam valendo. Remova os cinco secrets temporários, encerre o acesso da credencial de banco usada para o bootstrap conforme a política de rotação e mantenha os registros de auditoria da execução. Se houver falha, revise destino, revisão e privilégios antes de tentar novamente. Remova os secrets também se abandonar a operação.
