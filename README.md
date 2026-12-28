# Atende+

Sistema de chamados de suporte de TI para uma escola ou pequena empresa:
abertura, acompanhamento e resolução de chamados com papéis de solicitante,
técnico e administrador.

> Status: **em construção** — sessão 6 (dashboard com agregações por
> papel, na API e no front).

## Stack

- **Web:** React + TypeScript (Vite), React Router, TanStack Query,
  react-hook-form + zod
- **API:** Node.js + TypeScript (Fastify), validação com zod
- **Banco:** PostgreSQL (Docker Compose), migrations e seed com Prisma
- **Auth:** senha com Argon2, JWT em cookie httpOnly
- **Testes:** Vitest na API e na web (Testing Library)
- **CI:** GitHub Actions (typecheck, testes, build e docker compose)

## Como rodar (desenvolvimento)

Pré-requisitos: Node.js 20+ e Docker (para o PostgreSQL).

```bash
# Tudo junto (banco + API + web); a API aplica as migrations ao subir
docker compose up --build
# API: http://localhost:3333/health · Web: http://localhost:5173
```

Ou só o banco no Docker e API/web locais:

```bash
docker compose up -d db
cd apps/api && npm install && npm run db:deploy && npm run db:seed && npm run dev
cd apps/web && npm install && npm run dev
```

Copie `.env.example` para `.env` e ajuste se necessário — nenhum segredo real
vai para o repositório. Sem `JWT_SECRET` definido, a API usa um segredo de
desenvolvimento e avisa no log; em produção, defina `JWT_SECRET` no ambiente.

## Banco de dados

- Schema em `apps/api/prisma/schema.prisma` (modelos `User` (papel
  `SOLICITANTE`/`TECNICO`/`ADMIN`), `Ticket`, `TicketComment` e
  `TicketEvent`), migrations versionadas em
  `apps/api/prisma/migrations/`.
- `npm run db:migrate` cria uma migration nova em desenvolvimento;
  `npm run db:deploy` aplica as pendentes (é o que o container da API roda
  ao iniciar).
- `npm run db:seed` cria os usuários de demonstração abaixo 3 chamados de
  exemplo e comentários/eventos de exemplo ligados a eles (idempotente).

### Usuários de demonstração (seed)

Senha de todos: `demo1234` — apenas para desenvolvimento local.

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
`httpOnly` (7 dias). E-mail duplicado no cadastro devolve 409 e corpo
inválido devolve 400 com os campos que falharam. Papéis TECNICO/ADMIN não
são auto-atribuíveis no cadastro — só via seed/administração.

## Chamados

Todas as rotas exigem login (cookie JWT); sem cookie, 401.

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

Visibilidade por papel: SOLICITANTE só vê os próprios chamados — detalhe
de chamado alheio devolve 404, sem vazar que ele existe; TECNICO e ADMIN
veem todos. SOLICITANTE não altera chamado (403 no PATCH). Ao resolver,
`resolvidoEm` é preenchido; ao reabrir, é limpo. `tecnicoId` precisa ser
um usuário TECNICO ou ADMIN (ou `null` para desatribuir). Comentários e
histórico seguem a mesma visibilidade do detalhe. O histórico é gravado
na mesma transação da alteração: não existe mudança sem registro nem
registro sem mudança; campo enviado com o mesmo valor não gera evento.

`GET /dashboard` devolve, na mesma visibilidade (solicitante só agrega os
próprios chamados): `total`, `porStatus` (os 4 status, zero quando vazio),
`porPrioridade` (as 3 prioridades), `abertosSemTecnico` (não resolvidos
ainda sem técnico), `resolvidosUltimos7Dias`, `tempoMedioResolucaoHoras`
(média de `resolvidoEm - criadoEm` dos resolvidos; `null` sem resolvidos)
e `ultimosChamados` (5 mais recentes, com nomes de solicitante/técnico).

## Front (web)

- `/login` — formulário validado (react-hook-form + zod); erro de
  credenciais vindo da API é exibido; já logado, redireciona para a lista.
- `/` — lista de chamados autenticada com filtro por status e estados de
  carregando/erro/vazio; sem sessão, volta para o login. O cabeçalho
  mostra nome e papel do usuário e o botão Sair. O título de cada chamado
  leva ao detalhe e o botão "Novo chamado" abre a abertura.
- `/chamados/:id` — detalhe do chamado: dados, comentários (listar e
  comentar), histórico de alterações e, só para técnico/admin, controles
  de status/prioridade. Chamado inexistente ou de outro solicitante
  mostra "não encontrado", igual à API.
- `/chamados/novo` — abertura de chamado com formulário validado
  (espelha a API); sucesso navega para o detalhe criado.
- `/dashboard` — cards de total, sem técnico, resolvidos nos últimos 7
  dias e tempo médio de resolução (formatado; "—" sem resolvidos),
  distribuição por status/prioridade com barras em CSS e últimos
  chamados linkando ao detalhe. A navegação Chamados | Dashboard fica
  no cabeçalho; a rota inicial após o login continua sendo a lista.
- A sessão é o cookie httpOnly da API, via proxy `/api` do Vite — nenhum
  token fica acessível ao JavaScript.
- Testes com Testing Library mockando a API: `cd apps/web && npm test`.

## Estrutura

```
apps/api/   API Fastify (/health + /auth/* + /tickets + comentários/histórico + /dashboard), Prisma, testes Vitest
apps/web/   Front React/Vite: login, lista, detalhe (comentários/histórico), abertura de chamado e dashboard
docker-compose.yml   PostgreSQL + API + web
```

## Roadmap

1. ~~Esqueleto do monorepo~~
2. ~~Schema, migrations, seed e autenticação (JWT em cookie httpOnly, Argon2)~~
3. ~~CRUD de chamados com testes~~
4. ~~Comentários/histórico e início do front (login + lista)~~
5. ~~Detalhe/abertura de chamado no front~~
6. ~~Dashboard (agregações na API + página no front)~~
7. Deploy público e README final
