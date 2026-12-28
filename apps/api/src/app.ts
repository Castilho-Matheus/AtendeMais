import Fastify from "fastify";
import { z } from "zod";
import { registerAuthRoutes } from "./auth.js";
import {
  InMemoryHistoricoRepository,
  type HistoricoRepository,
} from "./comentarios.js";
import { registerTicketRoutes } from "./ticket-routes.js";
import { InMemoryTicketRepository, type TicketRepository } from "./tickets.js";
import { InMemoryUserRepository, type UserRepository } from "./users.js";

const healthResponse = z.object({
  status: z.literal("ok"),
  service: z.literal("atende-mais-api"),
});

export interface BuildAppOptions {
  users?: UserRepository;
  tickets?: TicketRepository;
  historico?: HistoricoRepository;
  jwtSecret?: string;
}

/**
 * Segredo usado SOMENTE quando JWT_SECRET não está definido, para
 * desenvolvimento local e testes. Em produção, defina JWT_SECRET no
 * ambiente — sem ele, qualquer pessoa poderia forjar tokens.
 */
export const JWT_SECRET_DEV = "segredo-apenas-para-dev-e-testes-nao-usar-em-producao";

export function buildApp(options: BuildAppOptions = {}) {
  const app = Fastify({ logger: true });

  app.get("/health", async () => {
    return healthResponse.parse({ status: "ok", service: "atende-mais-api" });
  });

  // Sem repositório injetado (testes de rota simples), usa o fake em
  // memória. O servidor de produção injeta o repositório Prisma.
  const users = options.users ?? new InMemoryUserRepository();
  const historico = options.historico ?? new InMemoryHistoricoRepository();
  const tickets = options.tickets ?? new InMemoryTicketRepository();
  // Com os fakes, os eventos gravados pelo PATCH precisam cair na mesma
  // instância de histórico que as rotas leem (no Prisma é a transação).
  if (tickets instanceof InMemoryTicketRepository) {
    // O fake resolve os nomes de solicitante/técnico pelos usuários.
    tickets.vincularUsuarios(users);
    if (historico instanceof InMemoryHistoricoRepository) {
      tickets.vincularHistorico(historico);
    }
  }
  const jwtSecret = options.jwtSecret ?? process.env.JWT_SECRET ?? JWT_SECRET_DEV;
  registerAuthRoutes(app, { users, jwtSecret });
  registerTicketRoutes(app, { tickets, historico, users, jwtSecret });

  return app;
}
