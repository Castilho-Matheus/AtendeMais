FROM node:22-alpine
# openssl: exigido pelos engines do Prisma no Alpine
RUN apk add --no-cache openssl
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
# npm ci roda o postinstall (prisma generate), por isso o schema
# precisa estar presente antes da instalação
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev
EXPOSE 3333
# Aplica as migrations pendentes antes de subir a API (idempotente).
# O compose só inicia este serviço com o banco saudável, e o /health
# responde logo após as migrations — o job docker do CI aguarda isso.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
