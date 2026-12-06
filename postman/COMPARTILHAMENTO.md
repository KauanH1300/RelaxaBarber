# Documentação Postman para a avaliação

Importe `relaxabarber.compartilhamento.postman_collection.json` e abra **View complete documentation**. A coleção de compartilhamento usa uma URL reservada de exemplo e nenhum ambiente importado. Contém somente sondas públicas e exemplos sintéticos. As operações autenticadas de demonstração estão descritas abaixo e podem ser executadas em uma cópia privada da coleção acadêmica com uma conta fictícia.

| Operação | Dados | Resultado esperado |
| --- | --- | --- |
| `GET /health` | Sem autenticação | 200 e status em JSON. |
| `GET /ready` | Sem autenticação | 200 com acesso ao banco ou 503 quando indisponível. |
| `GET /clientes` | Sem sessão | 401. |
| `POST /auth/csrf`, `POST /auth/login` | Cookie inicial, origem e cabeçalho CSRF; login em formulário | Login ADMIN pode retornar 202 e solicitar código por e-mail. |
| `POST /auth/login/email/verificar`, `GET /auth/me` | Código de uso único e cookie; renovar CSRF após verificação | 200, sessão e identidade do usuário. |
| `POST /clientes` | JSON com `nome`, `telefone`, `filial_id` e `Idempotency-Key` | 201; replay com a mesma chave preserva o ID. |
| `PATCH /clientes/{cliente_id}?filial_id={filial_id}` | JSON com o nome atualizado e CSRF válido | 200. A consulta GET subsequente traz o valor persistido. |
| `POST /clientes` | Corpo inválido ou escrita autenticada sem CSRF | 422 para entrada inválida e 403 para CSRF ausente. |
| `POST /auth/logout` | Sessão e CSRF | 204 sem corpo. |

Para compartilhar, envie o arquivo de coleção ao avaliador ou publique a documentação dessa coleção em um workspace autorizado, sem selecionar um ambiente. Use a coleção acadêmica e as variáveis locais somente no workspace privado de demonstração. A publicação no Postman pode tornar a documentação pública. Abra o link em uma janela anônima para verificar o conteúdo antes de entregar.
