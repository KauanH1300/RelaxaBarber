# 💈 RelaxaBarber — Sistema de Gestão para Barbearias

> Sistema web full-stack para digitalização operacional, controle financeiro, gestão de estoque e sugestões de horários para barbearias físicas.

[![Python](https://img.shields.io/badge/Python-3.12+-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18+-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)

---

## 📌 Sumário
- [Sobre o Projeto](#-sobre-o-projeto)
- [Arquitetura da Solução](#-arquitetura-da-solução)
- [Regras de Negócio Inegociáveis](#-regras-de-negócio-inegociáveis)
- [Motor de Otimização de Horários](#-motor-de-otimização-de-horários)
- [Controle de Acesso Baseado em Papéis (RBAC)](#-controle-de-acesso-baseado-em-papéis-rbac)
- [Estrutura do Repositório](#-estrutura-do-repositório)
- [Variáveis de Ambiente](#-variáveis-de-ambiente)
- [Como Executar Localmente](#-como-executar-localmente)
  - [Pré-requisitos](#pré-requisitos)
  - [Backend (FastAPI)](#backend-fastapi)
  - [Frontend (React + Vite)](#frontend-react--vite)
- [Requisitos do Sistema](#-requisitos-do-sistema)
- [Equipe de Desenvolvimento](#-equipe-de-desenvolvimento)

---

## 📖 Sobre o Projeto

O **RelaxaBarber** foi concebido para erradicar o controle informal e mitigar gargalos operacionais em micro e pequenas barbearias de bairro. O sistema resolve as dores clássicas de concorrência de agenda, ausência de controle financeiro automatizado e inconsistências no estoque físico causadas pela falta de distinção entre insumos de bancada e produtos de revenda comercial.

---

## 🏗 Arquitetura da Solução

A aplicação é estruturada em **3 camadas desacopladas**, operando exclusivamente com soluções internas, sem dependência de serviços proprietários ou bibliotecas externas de IA:

1. **Camada de Apresentação (Frontend):** SPA em React.js inicializada via Vite, interface responsiva adaptada a desktop e mobile, consumindo a API via HTTPS com autenticação JWT.
2. **Camada de Aplicação (Backend):** Python 3.12+ utilizando FastAPI, validação estrita com Pydantic v2 e persistência mapeada via SQLAlchemy ORM.
3. **Camada de Persistência (Banco de Dados):** PostgreSQL com restrições relacionais estritas, índices compostos e transações ACID para prevenir condições de corrida em agendamentos concorrentes.

```text
[ React SPA (Vite) ]  <--- HTTPS / REST (JSON + JWT) --->  [ FastAPI Application ]
                                                                   │
                                           ┌───────────────────────┴───────────────────────┐
                                           ▼                                               ▼
                           [ PostgreSQL Relational DB ]                  [ Pontuação de encaixes ]
                             (Transações ACID & Constraints)               (Motor Heurístico de Grade)
```

---

## ⚖ Regras de Negócio Inegociáveis

### 1. Separação Estrita de Estoque e Saídas
* **Consumo de bancada:** ADMIN configura os insumos e as quantidades padrão de cada serviço na filial ativa, na unidade cadastrada no estoque. Ao concluir o atendimento, o sistema soma os insumos dos serviços da reserva e registra uma única baixa por atendimento e produto, na mesma transação. Se faltar saldo, registra a quantidade não baixada e mostra o aviso na Agenda. Cancelamentos e faltas não baixam insumos. Correções usam a movimentação manual auditada de estoque. O consumo não gera cobrança nem altera comanda, valores ou comissões.
* **`ItemComanda` (Comercial/Faturado):** Produtos de revenda de balcão (pomadas, tônicos, bebidas). Cada registro é associado a uma `Comanda`, contendo preço unitário registrado no ato e quantidade. **Ação:** Cobra o cliente e apura comissão do atendente/barbeiro quando configurado.

### 2. Fluxo Financeiro Baseado em Comandas
* A entidade **`Comanda`** é o cabeçalho financeiro mandatório da operação.
* Uma `Comanda` pode originar-se de um `Agendamento` (atendimento finalizado) ou diretamente de um `Cliente` (venda balcão sem serviço agendado).
* O **`Pagamento`** (Dinheiro, Pix, Cartão) quita a **`Comanda`** e não o agendamento de forma isolada.

### 3. Modelagem de Usuários e Extensões 1:1
* Tabela base `USUARIO` armazena credenciais unificadas (`id`, `nome`, `email`, `senha_hash`, `role`).
* Especializações via relacionamentos 1:1 exclusivos:
  * `CLIENTE`: Dados de preferências de corte, histórico clínico/técnico e restrições.
  * `BARBEIRO`: Jornada de trabalho, intervalos, taxa padrão e comissões customizadas por serviço.

### 4. Parametrizador Central (`ConfiguracaoBarbearia`)
* Todas as regras globais de negócio são lidas da tabela de parâmetros:
  * Horários de funcionamento por dia da semana.
  * Tempo de antecedência mínima para reserva de horários.
  * Tempo de antecedência mínima para cancelamento ou reagendamento.

---

## ⚡ Motor de Otimização de Horários

Quando o cliente opta por realizar o agendamento através da opção **"Sem preferência de profissional"**, o sistema executa um algoritmo combinatório para encontrar a alocação que minimize janelas de ociosidade na grade dos barbeiros:

* **Operação normal.** A pontuação dos candidatos é sequencial por padrão.
* **Comparação experimental.** O modo paralelo usa `concurrent.futures.ProcessPoolExecutor`. Os [benchmarks](docs/otimizacao-agenda-benchmarks.md) comparam tempos, speedup e eficiência e documentam a escolha do modo sequencial.

---

## 🔐 Controle de Acesso Baseado em Papéis (RBAC)

| Papel (Role) | Agenda | Atendimentos e Insumos | Comandas e Caixa | Gestão e Relatórios |
| :--- | :--- | :--- | :--- | :--- |
| **Admin / Dono** | Total | Acesso total | Acesso total | Cadastros, DRE, parametrização, comissões |
| **Recepção** | Total | Encaixes imediatos | Abertura, fechamento e cobrança | Cadastro de clientes e agendamentos |
| **Barbeiro** | Individual | Conclusão dos próprios atendimentos com baixa automática de insumos | Caixa conforme escopo autorizado | Histórico próprio |
| **Cliente** | Individual | Autoagendamento / Histórico | Apenas visualização da própria fatura | Vitrine digital de produtos |

---

## 📂 Estrutura do Repositório

```text
RelaxaBarber/
├──.github/
|   ├── workflows/
├──backend/
│   ├── app/
│   │   ├── api/
│   │   │   ├── v1/
│   │   │   │   ├── endpoints/    # Rotas separadas por domínio (auth, agenda, comanda)
│   │   │   │   └── router.py     # Agrupador central de rotas
│   │   │   └── deps.py           # Injeção de dependências (get_db, auth)
│   │   ├── core/
│   │   │   ├── config.py         # Carregamento de env vars (Pydantic BaseSettings)
│   │   │   └── security.py       # Hashing de senhas e geração de JWT
│   │   ├── db/
│   │   │   ├── base.py           # Base declarativa SQLAlchemy
│   │   │   └── session.py        # Engine e fábrica de sessões (sessionmaker)
│   │   ├── models/               # Entidades SQLAlchemy (Usuario, Agendamento, Comanda, etc.)
│   │   ├── schemas/              # Schemas Pydantic para validação de DTOs
│   │   ├── services/             # Regras de negócio, serviços de estoque e financeiro
│   │   └── main.py               # Instanciação da aplicação FastAPI
│   ├── alembic/                  # Versionamento de migrações de banco
│   ├── requirements.txt          # Dependências do ecossistema Python
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── assets/               # Imagens e ícones estáticos
│   │   ├── components/           # Componentes atômicos e estruturais
│   │   ├── context/              # Contextos React (AuthContext, ThemeContext)
│   │   ├── pages/                # Views (Dashboard, Grade, Comandas, Estoque, Vitrine)
│   │   ├── routes/               # Configuração do React Router com guardas de perfil
│   │   ├── services/             # Clientes HTTP (Axios) integrados com a API REST
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   └── .env.example
└── README.md
```

---

## 🔑 Variáveis de Ambiente

Antes de iniciar os serviços, crie os arquivos de variáveis baseando-se nos exemplos:

### Backend (`backend/.env`)
```ini
# Configuração Geral
PROJECT_NAME="RelaxaBarber API"
ENV="development"
DEBUG=True

# Conexão com o PostgreSQL
DATABASE_URL="postgresql+psycopg2://postgres:postgres@localhost:5432/relaxabarber"

# Criptografia e Autenticação
SECRET_KEY="SUA_CHAVE_SECRETA_JWT_AQUI_DEVE_SER_LONGA_E_SEGURA"
ALGORITHM="HS256"
ACCESS_TOKEN_EXPIRE_MINUTES=480

# CORS
BACKEND_CORS_ORIGINS=["http://localhost:5173", "http://127.0.0.1:5173"]
```

### Frontend (`frontend/.env`)
```ini
VITE_API_URL="http://localhost:8000"
```

---

## 🚀 Como Executar Localmente

Para uma instalação acadêmica independente, siga o [guia do Docker Compose](docs/devops-compose.md) para gerar as variáveis locais, aplicar as migrações com Alembic e criar o primeiro administrador. A aplicação abre em [localhost:18082](http://localhost:18082) e o código do primeiro login chega ao [Mailpit](http://localhost:18025). O fluxo usa PostgreSQL local e dispensa credenciais do Supabase e de um provedor de e-mail.

Para consultar e testar a API, importe a [coleção Postman](postman/relaxabarber.postman_collection.json) e o [ambiente local](postman/local.postman_environment.json). Ao usar o Compose acadêmico, configure `base_url` e `origin` como `http://localhost:18082`. Para o roteiro específico da disciplina, consulte o [guia de testes DevOps](docs/devops-postman.md).

### Pré-requisitos
* **Python:** Versão 3.12 ou superior
* **Node.js:** Versão 18 ou superior
* **PostgreSQL:** Instância ativa com base de dados criada (`relaxabarber`)

---

### Backend (FastAPI)

1. Entre no diretório do backend:
   ```bash
   cd backend
   ```

2. Crie e ative o ambiente virtual:
   ```bash
   python -m venv venv
   # No Linux/macOS:
   source venv/bin/activate
   # No Windows:
   venv\Scripts\activate
   ```

3. Instale as dependências:
   ```bash
   pip install --upgrade pip
   pip install -r requirements.txt
   ```

4. Aplique as migrações do banco de dados:
   ```bash
   alembic upgrade head
   ```

5. Inicialize a API via Uvicorn:
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```
   * A documentação interativa Swagger UI estará disponível em: `http://localhost:8000/docs`
   * A documentação alternativa Redoc estará disponível em: `http://localhost:8000/redoc`

---

### Frontend (React + Vite)

1. Entre no diretório do frontend:
   ```bash
   cd frontend
   ```

2. Instale as dependências:
   ```bash
   npm install
   ```

3. Inicie o servidor de desenvolvimento:
   ```bash
   npm run dev
   ```
   * A interface web estará acessível em: `http://localhost:5173`

---

## Linha do tempo do cliente (RF03)

Em Clientes, abra o cadastro para consultar os atendimentos da filial selecionada. A linha do tempo é paginada, mostra os concluídos do mais recente ao mais antigo e pode incluir cancelamentos e faltas. Cada atendimento mostra profissional, serviços, produtos, insumos efetivamente baixados e observações. Somente ADMIN recebe o total líquido dos pagamentos registrados, descontados os estornos. Atendimentos sem pagamento continuam na linha do tempo.

## Vitrine pública de produtos

A página `/vitrine` consome `GET /publico/filiais/{filial_id}/produtos`, com paginação e cache de 30 segundos. Mostra itens ativos, visíveis e exclusivos de revenda na filial publicada, com disponibilidade sem quantidade. ADMIN edita descrição, visibilidade e foto na tela de Estoque.

Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_STORAGE_BUCKET` somente no `backend/.env` ignorado pelo Git. O Compose entrega essas variáveis ao backend pelo `env_file`. Use o bucket público de leitura `produtos-vitrine`, limitado a 8 MiB e `image/webp`. Mantenha RLS sem políticas de escrita para `anon` e `authenticated`. O backend processa JPEG, PNG ou WebP e serve a versão WebP sem EXIF, com lado máximo de 1200 px. Troca e remoção enfileiram a exclusão segura do arquivo anterior. A chave não integra o bundle nem as respostas da API.

## Gestão de Serviços: contrato de acesso

- `GET /servicos/`: catálogo de serviços ativos, disponível sem login. Retorna `id`, `nome`, `preco`, `tempo_estimado` e `ativo`.
- `GET /servicos/{id}`: consulta individual. Serviço inexistente retorna 404; serviço inativo também retorna 404 para público, recepção, barbeiro e barbeiro-chefe. Administradores podem consultar inativos pelo ID.
- Somente o perfil `admin`, autenticado por Bearer token válido, recebe `comissao_padrao`, `data_cadastro` e `atualizado_em` nas consultas. Os demais perfis recebem exclusivamente os campos do catálogo. Token Bearer inválido ou expirado retorna 401.
- `POST /servicos/`, `PUT /servicos/{id}` e `DELETE /servicos/{id}` continuam restritos ao administrador. A exclusão é lógica (`ativo=false`).
- Comissão padrão: de 0% a 100%, inclusive, até duas casas decimais, validada com `Decimal`, sem arredondamento. O JSON mantém valores numéricos. Preço zero é permitido; duração deve ser um inteiro entre 1 e 480 minutos.
- Na atualização parcial, campos omitidos permanecem inalterados; `null` explícito em nome, preço, duração, comissão ou ativo retorna 422.
- O formulário administrativo consulta diretamente o serviço pelo ID. A listagem e os consumidores de catálogo não dependem do campo de comissão.

---

## 📋 Requisitos do Sistema

* **Requisitos Funcionais Principais:** Gestão de jornada dos profissionais, autoagendamento pelo cliente, validação atômica de horários livres, baixa automática de insumos de bancada sem custo adicional, fechamento de comandas de clientes e vendas de balcão avulsas, painel analítico com cálculo automático de repasses e comissões.
* **Requisitos Não Funcionais Críticos:** Comunicação restrita a HTTPS, senhas hasheadas utilizando algoritmos robustos, tempo de resposta inferior a 2 segundos para operações de leitura/escrita convencionais e garantia de não-bloqueio através de processos isolados no cálculo combinatorial da grade.

---

## 👥 Equipe de Desenvolvimento

Projeto concebido e desenvolvido no âmbito acadêmico

* **Álvaro Amaral Oliveira** 
* **Ian Luka Ferreira Rosa** 
* **Kauan Henrique Barbosa da Costa** 
* **Kleiner Maurício Silva de Sá** 
* **Murilo William Trindade Guedes**
