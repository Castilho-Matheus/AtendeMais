# Atende+

Sistema de chamados de suporte de TI para uma escola ou pequena empresa:
abertura, acompanhamento e resolução de chamados com papéis de
solicitante, técnico e administrador, comentários, histórico de
alterações e dashboard de acompanhamento.

<!-- TODO(deploy): trocar o placeholder abaixo pela URL pública assim
     que a demo estiver no ar e verificada. -->
**Demo pública:** _em breve_ — a demo roda em plano gratuito, que dorme
após ~15 minutos sem acesso; a primeira visita depois disso leva cerca
de 1 minuto para acordar. Entre com um dos
[usuários de demonstração](#usuários-de-demonstração-seed) abaixo.

## Screenshots

<!-- TODO(deploy): capturar da demo pública (ou do compose local) e
     salvar em docs/screenshots/: login.png, lista.png, detalhe.png,
     dashboard.png. Depois descomentar as linhas abaixo. -->
<!--
| Login | Lista de chamados |
|---|---|
| ![Tela de login](docs/screenshots/login.png) | ![Lista de chamados](docs/screenshots/lista.png) |
| Detalhe do chamado | Dashboard |
| ![Detalhe do chamado](docs/screenshots/detalhe.png) | ![Dashboard](docs/screenshots/dashboard.png) |
-->

## Stack

- **Web:** React + TypeScript (Vite), React Router, TanStack Query,
  react-hook-form + zod
- **API:** Node.js + TypeScript (Fastify), validação com zod
- **Banco:** PostgreSQL, migrations e seed com Prisma
- **Auth:** senha com Argon2, JWT em cookie httpOnly
- **Testes:** Vitest na API (51 testes) e na web (18 testes, Testing
  Library)
- **CI:** GitHub Actions — typecheck, testes e build de api/web, e
  `docker compose` subindo a imagem de produção com `/health` verde

## Arquitetura

Monorepo simples, sem ferramenta extra:

```
apps/api/   API Fastify + Prisma (auth, chamados, comentários/histórico, dashboard)
apps/web/   Front React/Vite (login, lista, detalhe, abertura, dashboard)
Dockerfile  Imagem única de produção: a API serve o build do front
docker-compose.yml  PostgreSQL + a imagem única, para rodar local
render.yaml Blueprint do deploy público (um serviço web free)
```

Em produção é **um serviço só**: a API serve o build estático do front
na mesma origem. Isso elimina CORS, mantém o cookie de sessão
`httpOnly` + `SameSite=Lax` (e `Secure` em produção) sem malabarismo
entre domínios e evita um segundo cold start no plano gratuito. O
front sempre chama `/api/*`: em desenvolvimento o proxy do Vite tira o
prefixo; em produção, um `rewriteUrl` da API faz o mesmo — assim
`/dashboard` é a página do front e `/api/dashboard` é a agregação da
API, sem colisão. Deep links da SPA (`/chamados/:id`, `/dashboard`)
caem no `index.html`; rota de API desconhecida continua 404 em JSON.

O banco é externo à imagem, via `DATABASE_URL`: PostgreSQL do compose
localmente, Neon ou Postgres do Render na demo pública. Na subida do
container rodam, nesta ordem: `prisma migrate deploy` (idempotente),
o seed de demonstração **só** se `SEED_DEMO=true`, e a API escutando
na `PORT` injetada pela plataforma (com precedência sobre `API_PORT`).
O healthcheck é `GET /health`, barato e sem tocar no banco.

## Como rodar local

Pré-requisitos: Docker (compose) ou Node.js 20+ e um PostgreSQL.

```bash
# Tudo junto: PostgreSQL + imagem única (front + API), com seed demo
docker compose up --build
# App: http://localhost:3333 · Health: http://localhost:3333/health
```

Ou só o banco no Docker e API/web em modo dev (hot reload):

```bash
docker compose up -d db
cd apps/api && npm install && npm run db:deploy && npm run db:seed && npm run dev
cd apps/web && npm install && npm run dev   # http://localhost:5173
```

Variáveis de ambiente estão documentadas em `.env.example`. Nenhum
segredo real vai para o repositório: fora de produção, sem
`JWT_SECRET` a API usa um segredo de desenvolvimento e avisa no log;
com `NODE_ENV=production` ela **se recusa a subir** sem um
`JWT_SECRET` real de pelo menos 32 caracteres.

## Deploy público

O `render.yaml` descreve o serviço (Docker, plano free, healthcheck
`/health`, `SEED_DEMO=true`): `DATABASE_URL` é pedida na criação do
Blueprint (`sync: false`, nunca vai para o Git) e o `JWT_SECRET` é
gerado pelo próprio Render (`generateValue`). Para o banco, a
recomendação é o [Neon](https://neon.com) free — sem prazo de
expiração, ao contrário do Postgres free do Render, que expira em 30
dias. Como a conexão é só `DATABASE_URL`, trocar de provedor é trocar
uma variável.

## Banco de dados

- Schema em `apps/api/prisma/schema.prisma`: `User` (papel
  `SOLICITANTE`/`TECNICO`/`ADMIN`), `Ticket`, `TicketComment` e
  `TicketEvent`; migrations versionadas em
  `apps/api/prisma/migrations/`.
- `npm run db:migrate` cria uma migration nova em desenvolvimento;
  `npm run db:deploy` aplica as pendentes (é o que o container roda
  ao iniciar).
- `npm run db:seed` cria os usuários de demonstração abaixo, 3
  chamados de exemplo e comentários/eventos ligados a eles. É
  idempotente (upserts com IDs fixos): rodar de novo não duplica, só
  restaura os dados de exemplo.

### Usuários de demonstração (seed)

Senha de todos: `demo1234`. São contas fictícias de demonstração —
existem para qualquer pessoa testar os três papéis na demo pública e
localmente; não use esse padrão fora de uma demo.

| E-mail | Papel |
|---|---|
| `admin@atende.local` | ADMIN |
| `tecnico@atende.local` | TECNICO |
| `solicitante@atende.local` | SOLICITANTE |

## Autenticação

| Rota | Descrição |
|---|---|
| `POST /auth/register` | Cadastro público (sempre entra como SOLICITANTE); 201 + cookie |
| `POST /auth/login` | Login; 401 genérico se e-mail/senha não conferem |
| `GET /auth/me` | Usuário logado a partir do cookie; 401 sem cookie válido |
| `POST /auth/logout` | Limpa o cookie; 204 |

A senha é guardada com hash Argon2 e a sessão é um JWT em cookie
`httpOnly` (7 dias, `Secure` em produção) — nenhum token fica
acessível ao JavaScript. E-mail duplicado no cadastro devolve 409 e
corpo inválido devolve 400 com os campos que falharam. Papéis
TECNICO/ADMIN não são auto-atribuíveis no cadastro — só via
seed/administração. O login verifica a senha mesmo quando o e-mail
não existe (contra um hash descartável), para o tempo de resposta não
revelar se a conta existe.

## Chamados

Todas as rotas exigem login (cookie JWT); sem cookie, 401. No front
elas são chamadas com o prefixo `/api` (ex.: `/api/tickets`).

| Rota | Descrição |
|---|---|
| `POST /tickets` | Abre chamado (qualquer papel); solicitante = usuário logado, status inicial `ABERTO`; 201 |
| `GET /tickets` | Lista com filtros `status`, `prioridade`, `busca` (titulo/descricao) e paginação `pagina`/`limite` (máx. 100) |
| `GET /tickets/:id` | Detalhe do chamado |
| `PATCH /tickets/:id` | TECNICO/ADMIN alteram `status`, `prioridade` e `tecnicoId`; cada campo alterado gera um evento no histórico |
| `POST /tickets/:id/comments` | Comenta no chamado (texto de 1 a 2000 caracteres); 201 |
| `GET /tickets/:id/comments` | Comentários do chamado, em ordem cronológica, com autor |
| `GET /tickets/:id/events` | Histórico de alterações (campo, valor antigo/novo, quem alterou), em ordem cronológica |
| `GET /dashboard` | Agregações do dashboard (ver abaixo), na visibilidade de quem pede |

As respostas de chamado trazem `solicitante` e `tecnico` com nome e
papel (técnico `null` quando não atribuído) — a interface mostra
sempre nomes, nunca IDs.

## Front (web)

- `/login` — formulário validado (react-hook-form + zod); erro de
  credenciais vindo da API é exibido; já logado, redireciona para a
  lista.
- `/` — lista de chamados autenticada com filtro por status e estados
  de carregando/erro/vazio; sem sessão, volta para o login. O
  cabeçalho mostra nome e papel do usuário, navegação Chamados |
  Dashboard e o botão Sair. O título de cada chamado leva ao detalhe
  e o botão "Novo chamado" abre a abertura.
- `/chamados/:id` — detalhe do chamado: dados, comentários (listar e
  comentar), histórico de alterações e, só para técnico/admin,
  controles de status/prioridade. Chamado inexistente ou de outro
  solicitante mostra "não encontrado", igual à API.
- `/chamados/novo` — abertura de chamado com formulário validado
  (espelha a API); sucesso navega para o detalhe criado.
- `/dashboard` — cards de total, sem técnico, resolvidos nos últimos
  7 dias e tempo médio de resolução (formatado; "—" sem resolvidos),
  distribuição por status/prioridade com barras em CSS e últimos
  chamados linkando ao detalhe.

## Decisões

- **Visibilidade por papel na API, não só na tela.** SOLICITANTE só vê
  os próprios chamados — detalhe, comentários e histórico de chamado
  alheio devolvem 404, sem vazar que ele existe; TECNICO e ADMIN veem
  todos. SOLICITANTE não altera chamado (403 no PATCH, checado antes
  da existência). O dashboard agrega na mesma visibilidade.
- **Histórico transacional.** Cada campo alterado no PATCH gera um
  `TicketEvent` na mesma transação da alteração: não existe mudança
  sem registro nem registro sem mudança. Campo enviado com o mesmo
  valor não gera evento; `resolvidoEm` é derivado (preenchido ao
  resolver, limpo ao reabrir) e não vira evento próprio.
- **Um serviço só em produção** (ver Arquitetura): mesma origem,
  cookie simples, um cold start. Os Dockerfiles separados de
  `apps/api` e `apps/web` continuam no repo como alternativa.
- **Prisma pinado na v6.19.3.** A v7 mudou o formato do schema
  (removeu `url` do datasource e passou a exigir config nova +
  adapter) e a CLI nova é incompatível com o client gerado no formato
  atual. Migrar é uma tarefa própria, com testes — não um bump
  silencioso no meio do deploy.
- **Repositórios com interface + fake em memória.** As rotas dependem
  de interfaces (`UserRepository`, `TicketRepository`,
  `HistoricoRepository`); produção injeta as implementações Prisma e
  os testes rodam sem banco, com os fakes. O caminho Prisma real é
  validado pelo job docker do CI (migrations na subida do container).
- **Seed atrás de `SEED_DEMO`.** A demo pública precisa dos usuários
  demo sempre presentes (banco free pode ser resetado), mas seed
  automático fora de demo seria surpresa: só roda com
  `SEED_DEMO=true`, e é idempotente.
- **Falhar alto em produção.** `NODE_ENV=production` sem
  `JWT_SECRET` real derruba a subida com a mensagem no log, em vez de
  servir uma demo pública com segredo conhecido.

## Testes e CI

```bash
cd apps/api && npm test   # 51 testes Vitest, sem banco (fakes)
cd apps/web && npm test   # 18 testes Testing Library, mockando a API
```

Cobrem, entre outros: auth e papéis, visibilidade (404 alheio, 403 no
PATCH), comentários/histórico transacional, agregações do dashboard,
validação de ambiente de produção (porta, `JWT_SECRET`, `SEED_DEMO`),
cookie `Secure` em produção e o serviço estático/SPA do deploy de um
serviço só. O CI (GitHub Actions) roda typecheck, testes e build de
api e web, mais `docker compose up` com checagem de `/health` — a
imagem validada é a mesma do deploy.

## Limitações conhecidas

- **Plano gratuito dorme:** a demo pública hiberna após ~15 minutos
  sem acesso e leva ~1 minuto para acordar na visita seguinte. É o
  custo de uma demo sem custo; o aviso está no topo deste README.
- **Sem paginação na interface:** a API pagina (`pagina`/`limite`),
  mas a lista do front pede os 50 primeiros chamados. Para o volume
  de uma escola/pequena empresa atende; paginar a UI é o próximo
  passo natural.
- **Categoria é texto livre** no chamado (não um enum): flexível para
  cada escola/empresa, ao custo de não padronizar relatórios por
  categoria. Virar enum depois é uma migration simples.
- **Sem recuperação de senha nem administração de usuários** pela
  interface: papéis TECNICO/ADMIN só via seed/banco. Cadastro público
  sempre entra como SOLICITANTE.
- **Dados da demo são públicos e resetáveis:** qualquer pessoa pode
  entrar com os usuários demo e o seed restaura os exemplos a cada
  subida. Não coloque dados reais na demo.

## Roadmap

1. ~~Esqueleto do monorepo~~
2. ~~Schema, migrations, seed e autenticação (JWT em cookie httpOnly, Argon2)~~
3. ~~CRUD de chamados com testes~~
4. ~~Comentários/histórico e início do front (login + lista)~~
5. ~~Detalhe/abertura de chamado no front~~
6. ~~Dashboard (agregações na API + página no front)~~
7. ~~Deploy público preparado (um serviço só, blueprint) e README final~~
8. Publicar a demo, linkar aqui e capturar as screenshots
9. Paginação na lista, administração de usuários, recuperação de senha
