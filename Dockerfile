# Imagem única do deploy público (e do docker compose local): a API
# serve o build do front na mesma origem — um serviço só, cookie
# httpOnly sameSite=lax sem CORS e um único cold start no free tier.
# O banco é externo (DATABASE_URL por ambiente: Neon, Render ou o
# PostgreSQL do compose).

# --- build do front ---
FROM node:22-alpine AS web
WORKDIR /web
COPY apps/web/package*.json ./
RUN npm ci
COPY apps/web ./
RUN npm run build

# --- build da API ---
FROM node:22-alpine AS api
# openssl: exigido pelos engines do Prisma no Alpine
RUN apk add --no-cache openssl
WORKDIR /api
COPY apps/api/package*.json ./
COPY apps/api/prisma ./prisma
# npm ci roda o postinstall (prisma generate), por isso o schema
# precisa estar presente antes da instalação
RUN npm ci
COPY apps/api/tsconfig.json apps/api/tsconfig.build.json ./
COPY apps/api/src ./src
RUN npm run build && npm prune --omit=dev

# --- runtime ---
FROM node:22-alpine
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
# A API serve o front a partir daqui (ver apps/api/src/estatico.ts)
ENV WEB_DIST=/app/public
COPY --from=api /api/package.json ./package.json
COPY --from=api /api/node_modules ./node_modules
COPY --from=api /api/dist ./dist
COPY --from=api /api/prisma ./prisma
COPY --from=web /web/dist ./public
# Porta padrão local; plataformas injetam PORT e a API escuta nela
# (PORT tem precedência sobre API_PORT — ver apps/api/src/env.ts).
EXPOSE 3333
# Na subida: aplica migrations pendentes (idempotente), roda o seed de
# demonstração só quando SEED_DEMO=true/1 (demo pública; idempotente)
# e sobe a API. Sem JWT_SECRET real, a API se recusa a subir em
# produção. Healthcheck da plataforma: GET /health.
CMD ["sh", "-c", "npx prisma migrate deploy && if [ \"$SEED_DEMO\" = \"true\" ] || [ \"$SEED_DEMO\" = \"1\" ]; then node prisma/seed.mjs; fi && exec node dist/server.js"]
