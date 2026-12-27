import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { buildApp } from "./app.js";
import { PrismaHistoricoRepository } from "./prisma-comentarios.js";
import { PrismaTicketRepository } from "./prisma-tickets.js";
import { PrismaUserRepository } from "./prisma-users.js";

const env = z
  .object({
    API_PORT: z.coerce.number().int().positive().default(3333),
    JWT_SECRET: z.string().min(16).optional(),
  })
  .parse(process.env);

if (!env.JWT_SECRET) {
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
  jwtSecret: env.JWT_SECRET,
});

try {
  await app.listen({ port: env.API_PORT, host: "0.0.0.0" });
} catch (error) {
  app.log.error(error);
  await prisma.$disconnect();
  process.exit(1);
}
