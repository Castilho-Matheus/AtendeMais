# Atende+

Sistema de chamados de suporte de TI para uma escola ou pequena empresa:
abertura, acompanhamento e resolução de chamados com papéis de solicitante,
técnico e administrador.

> Status: **em construção** — sessão 1 (esqueleto do monorepo). Ainda não há
> autenticação nem CRUD de chamados; isso entra nas próximas sessões.

## Stack (planejada)

- **Web:** React + TypeScript (Vite)
- **API:** Node.js + TypeScript (Fastify), validação com zod
- **Banco:** PostgreSQL (Docker Compose), migrations com Prisma (a confirmar)
- **Testes:** Vitest na API; Testing Library na web (sessões seguintes)
- **CI:** GitHub Actions (typecheck, testes e build)

## Como rodar (desenvolvimento)

Pré-requisitos: Node.js 20+ e Docker (para o PostgreSQL).

```bash
# API (http://localhost:3333/health)
cd apps/api && npm install && npm run dev

# Web (http://localhost:5173, com proxy /api -> API)
cd apps/web && npm install && npm run dev

# Banco (e, quando os Dockerfiles estiverem validados, tudo junto)
docker compose up -d db
```

Copie `.env.example` para `.env` e ajuste se necessário — nenhum segredo real
vai para o repositório.

## Estrutura

```
apps/api/   API Fastify (GET /health por enquanto)
apps/web/   Front React/Vite mostrando o status da API
docker-compose.yml   PostgreSQL + API + web
```

## Roadmap

1. Esqueleto do monorepo (esta sessão)
2. Schema, migrations, seed e autenticação (JWT em cookie httpOnly, Argon2)
3. CRUD de chamados com testes
4. Front completo, dashboard, CI e deploy público
