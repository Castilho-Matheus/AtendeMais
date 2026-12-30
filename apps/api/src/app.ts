import Fastify from "fastify";
import { z } from "zod";
import { registerAuthRoutes } from "./auth.js";
import {
  InMemoryHistoricoRepository,
  type HistoricoRepository,
} from "./comentarios.js";
import { JWT_SECRET_DEV } from "./env.js";
import { registerStatic } from "./estatico.js";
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
  /**
   * Build do front para servir na mesma origem (deploy de um serviço
   * só). Sem isso, a API responde apenas JSON.
   */
  webDist?: string;
}

export { JWT_SECRET_DEV };

export function buildApp(options: BuildAppOptions = {}) {
  const app = Fastify({
    logger: true,
    // O front sempre chama /api/* (em dev, o proxy do Vite tira o
    // prefixo; no deploy de um serviço só, quem tira é este rewrite).
    // Assim /dashboard continua sendo a página do front e
    // /api/dashboard a agregação da API, sem colisão.
    rewriteUrl: (req) => {
      const url = req.url ?? "/";
      if (url === "/api") return "/";
      return url.startsWith("/api/") ? url.slice("/api".length) : url;
    },
  });

  // Healthcheck da plataforma (Render): barato, sem tocar no banco.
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

  if (options.webDist) {
    registerStatic(app, options.webDist);
  }

  return app;
}
