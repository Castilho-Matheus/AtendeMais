import { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";
import { parseEnv } from "./env.js";
import { PrismaHistoricoRepository } from "./prisma-comentarios.js";
import { PrismaTicketRepository } from "./prisma-tickets.js";
import { PrismaUserRepository } from "./prisma-users.js";

// Valida o ambiente antes de qualquer coisa: em produção, JWT_SECRET
// ausente/curto/de desenvolvimento derruba a subida aqui, com a
// mensagem no log da plataforma — nunca sobe inseguro em silêncio.
let env;
try {
  env = parseEnv();
} catch (error) {
  console.error(
    `Configuração inválida: ${error instanceof Error ? error.message : error}`,
  );
  process.exit(1);
}

if (env.jwtSecretDev) {
  console.warn(
    "AVISO: JWT_SECRET não definido — usando segredo de desenvolvimento. " +
      "Defina JWT_SECRET no ambiente em produção.",
  );
}

const prisma = new PrismaClient();
const app = buildApp({
  users: new PrismaUserRepository(prisma),
  tickets: new PrismaTicketRepository(prisma),
  historico: new PrismaHistoricoRepository(prisma),
  jwtSecret: env.jwtSecret,
  webDist: env.webDist,
});

try {
  // PORT (plataforma) tem precedência sobre API_PORT (local/compose);
  // ver parseEnv. Host 0.0.0.0 para o container aceitar conexões.
  await app.listen({ port: env.port, host: "0.0.0.0" });
} catch (error) {
  app.log.error(error);
  await prisma.$disconnect();
  process.exit(1);
}
