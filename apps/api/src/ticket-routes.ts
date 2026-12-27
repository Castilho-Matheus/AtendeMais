import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { usuarioAutenticado } from "./auth.js";
import type { Ticket, TicketRepository } from "./tickets.js";
import type { User, UserRepository } from "./users.js";

const prioridade = z.enum(["BAIXA", "MEDIA", "ALTA"]);
const status = z.enum(["ABERTO", "EM_ATENDIMENTO", "AGUARDANDO", "RESOLVIDO"]);

const criarBody = z.object({
  titulo: z.string().trim().min(3, "titulo deve ter pelo menos 3 caracteres"),
  descricao: z
    .string()
    .trim()
    .min(10, "descricao deve ter pelo menos 10 caracteres"),
  categoria: z.string().trim().min(2, "categoria é obrigatória"),
  prioridade: prioridade.default("MEDIA"),
});

const listarQuery = z.object({
  status: status.optional(),
  prioridade: prioridade.optional(),
  busca: z.string().trim().min(1).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(100).default(20),
});

const patchBody = z
  .object({
    status: status.optional(),
    prioridade: prioridade.optional(),
    tecnicoId: z.string().trim().min(1).nullable().optional(),
  })
  .refine((dados) => Object.keys(dados).length > 0, {
    message: "informe ao menos um campo para atualizar",
  });

function ticketPublico(ticket: Ticket) {
  return {
    id: ticket.id,
    titulo: ticket.titulo,
    descricao: ticket.descricao,
    categoria: ticket.categoria,
    prioridade: ticket.prioridade,
    status: ticket.status,
    solicitanteId: ticket.solicitanteId,
    tecnicoId: ticket.tecnicoId,
    criadoEm: ticket.criadoEm.toISOString(),
    atualizadoEm: ticket.atualizadoEm.toISOString(),
    resolvidoEm: ticket.resolvidoEm?.toISOString() ?? null,
  };
}

function erroValidacao(reply: FastifyReply, error: z.ZodError) {
  return reply.status(400).send({
    erro: "Dados inválidos",
    detalhes: error.issues.map((i) => ({
      campo: i.path.join("."),
      mensagem: i.message,
    })),
  });
}

export interface TicketRoutesOptions {
  tickets: TicketRepository;
  users: UserRepository;
  jwtSecret: string;
}

export function registerTicketRoutes(
  app: FastifyInstance,
  { tickets, users, jwtSecret }: TicketRoutesOptions,
) {
  async function exigirUsuario(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<User | null> {
    const usuario = await usuarioAutenticado(request.cookies, users, jwtSecret);
    if (!usuario) {
      await reply.status(401).send({ erro: "Não autenticado" });
      return null;
    }
    return usuario;
  }

  /** SOLICITANTE só enxerga os próprios chamados; os demais veem todos. */
  function podeVer(usuario: User, ticket: Ticket): boolean {
    return usuario.papel !== "SOLICITANTE" || ticket.solicitanteId === usuario.id;
  }

  app.post("/tickets", async (request, reply) => {
    const usuario = await exigirUsuario(request, reply);
    if (!usuario) return;
    const parsed = criarBody.safeParse(request.body);
    if (!parsed.success) return erroValidacao(reply, parsed.error);
    const ticket = await tickets.criar({
      ...parsed.data,
      solicitanteId: usuario.id,
    });
    return reply.status(201).send({ ticket: ticketPublico(ticket) });
  });

  app.get("/tickets", async (request, reply) => {
    const usuario = await exigirUsuario(request, reply);
    if (!usuario) return;
    const parsed = listarQuery.safeParse(request.query);
    if (!parsed.success) return erroValidacao(reply, parsed.error);
    const { pagina, limite, ...filtros } = parsed.data;
    const { itens, total } = await tickets.listar({
      ...filtros,
      pagina,
      limite,
      ...(usuario.papel === "SOLICITANTE"
        ? { solicitanteId: usuario.id }
        : {}),
    });
    return reply.send({
      tickets: itens.map(ticketPublico),
      total,
      pagina,
      limite,
      totalPaginas: Math.max(1, Math.ceil(total / limite)),
    });
  });

  app.get("/tickets/:id", async (request, reply) => {
    const usuario = await exigirUsuario(request, reply);
    if (!usuario) return;
    const { id } = request.params as { id: string };
    const ticket = await tickets.buscarPorId(id);
    // 404 também para chamado de outro solicitante: não vaza existência.
    if (!ticket || !podeVer(usuario, ticket)) {
      return reply.status(404).send({ erro: "Chamado não encontrado" });
    }
    return reply.send({ ticket: ticketPublico(ticket) });
  });

  app.patch("/tickets/:id", async (request, reply) => {
    const usuario = await exigirUsuario(request, reply);
    if (!usuario) return;
    // Só TECNICO/ADMIN alteram chamado; solicitante acompanha.
    if (usuario.papel === "SOLICITANTE") {
      return reply
        .status(403)
        .send({ erro: "Solicitante não pode alterar chamados" });
    }
    const parsed = patchBody.safeParse(request.body);
    if (!parsed.success) return erroValidacao(reply, parsed.error);
    const { id } = request.params as { id: string };
    const atual = await tickets.buscarPorId(id);
    if (!atual) {
      return reply.status(404).send({ erro: "Chamado não encontrado" });
    }
    const { tecnicoId } = parsed.data;
    if (tecnicoId) {
      const tecnico = await users.buscarPorId(tecnicoId);
      if (!tecnico || tecnico.papel === "SOLICITANTE") {
        return reply
          .status(400)
          .send({ erro: "tecnicoId deve ser um usuário TECNICO ou ADMIN" });
      }
    }
    const resolvidoEm =
      parsed.data.status === undefined
        ? undefined
        : parsed.data.status === "RESOLVIDO"
          ? (atual.resolvidoEm ?? new Date())
          : null;
    const ticket = await tickets.atualizar(id, {
      ...parsed.data,
      ...(resolvidoEm !== undefined ? { resolvidoEm } : {}),
    });
    return reply.send({ ticket: ticketPublico(ticket) });
  });
}
