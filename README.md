# Atende+

Sistema de chamados de suporte de TI para uma escola ou pequena empresa:
abertura, acompanhamento e resolução de chamados com papéis de solicitante,
técnico e administrador.

> Status: **em construção** — sessão 3 (CRUD de chamados na API).
> Comentários/histórico e as telas do front entram nas próximas sessões.

## Stack

- **Web:** React + TypeScript (Vite)
- **API:** Node.js + TypeScript (Fastify), validação com zod
- **Banco:** PostgreSQL (Docker Compose), migrations e seed com Prisma
- **Auth:** senha com Argon2, JWT em cookie httpOnly
- **Testes:** Vitest na API; Testing Library na web (sessões seguintes)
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

- Schema em `apps/api/prisma/schema.prisma` (modelos `User`, com papel
  `SOLICITANTE`/`TECNICO`/`ADMIN`, e `Ticket`), migrations versionadas em
  `apps/api/prisma/migrations/`.
- `npm run db:migrate` cria uma migration nova em desenvolvimento;
  `npm run db:deploy` aplica as pendentes (é o que o container da API roda
  ao iniciar).
- `npm run db:seed` cria os usuários de demonstração abaixo e 3 chamados
  de exemplo ligados a eles (idempotente).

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
| `PATCH /tickets/:id` | TECNICO/ADMIN alteram `status`, `prioridade` e `tecnicoId` |

Visibilidade por papel: SOLICITANTE só vê os próprios chamados — detalhe
de chamado alheio devolve 404, sem vazar que ele existe; TECNICO e ADMIN
veem todos. SOLICITANTE não altera chamado (403 no PATCH). Ao resolver,
`resolvidoEm` é preenchido; ao reabrir, é limpo. `tecnicoId` precisa ser
um usuário TECNICO ou ADMIN (ou `null` para desatribuir).

## Estrutura

```
apps/api/   API Fastify (/health + /auth/* + /tickets), Prisma, testes Vitest
apps/web/   Front React/Vite mostrando o status da API
docker-compose.yml   PostgreSQL + API + web
```

## Roadmap

1. ~~Esqueleto do monorepo~~
2. ~~Schema, migrations, seed e autenticação (JWT em cookie httpOnly, Argon2)~~
3. ~~CRUD de chamados com testes~~
4. Front completo, dashboard, CI e deploy público
