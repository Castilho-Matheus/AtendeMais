# Dockerfile só da API (alternativa ao deploy de um serviço só da raiz).
# A API escuta em PORT (injetado pela plataforma) ou API_PORT/3333.
FROM node:22-alpine
# openssl: exigido pelos engines do Prisma no Alpine
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
COPY prisma ./prisma
# npm ci roda o postinstall (prisma generate), por isso o schema
# precisa estar presente antes da instalação
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev
EXPOSE 3333
# Na subida: migrations pendentes (idempotente), seed de demonstração
# só com SEED_DEMO=true/1, e a API. Sem JWT_SECRET real ela se recusa
# a subir em produção. Healthcheck: GET /health.
CMD ["sh", "-c", "npx prisma migrate deploy && if [ \"$SEED_DEMO\" = \"true\" ] || [ \"$SEED_DEMO\" = \"1\" ]; then node prisma/seed.mjs; fi && exec node dist/server.js"]
