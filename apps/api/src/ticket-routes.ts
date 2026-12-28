import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { usuarioAutenticado } from "./auth.js";
import type {
  HistoricoRepository,
  NovoEventoTicket,
  TicketComment,
  TicketEvent,
} from "./comentarios.js";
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

const comentarioBody = z.object({
  texto: z
    .string()
    .trim()
    .min(1, "texto é obrigatório")
    .max(2000, "texto deve ter no máximo 2000 caracteres"),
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
    solicitante: ticket.solicitante,
    tecnicoId: ticket.tecnicoId,
    tecnico: ticket.tecnico,
    criadoEm: ticket.criadoEm.toISOString(),
    atualizadoEm: ticket.atualizadoEm.toISOString(),
    resolvidoEm: ticket.resolvidoEm?.toISOString() ?? null,
  };
}

/** Nome/papel de quem comentou ou alterou, para a tela não mostrar só o id. */
type AutorResumo = { nome: string; papel: User["papel"] } | null;

function comentarioPublico(comentario: TicketComment, autor: AutorResumo) {
  return {
    id: comentario.id,
    ticketId: comentario.ticketId,
    autorId: comentario.autorId,
    autor,
    texto: comentario.texto,
    criadoEm: comentario.criadoEm.toISOString(),
  };
}

function eventoPublico(evento: TicketEvent, ator: AutorResumo) {
  return {
    id: evento.id,
    ticketId: evento.ticketId,
    atorId: evento.atorId,
    ator,
    campo: evento.campo,
    valorAntigo: evento.valorAntigo,
    valorNovo: evento.valorNovo,
    criadoEm: evento.criadoEm.toISOString(),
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
  historico: HistoricoRepository;
  users: UserRepository;
  jwtSecret: string;
}

export function registerTicketRoutes(
  app: FastifyInstance,
  { tickets, historico, users, jwtSecret }: TicketRoutesOptions,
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

  /**
   * Chamado visível para o usuário, ou null se não existe ou é de outro
   * solicitante — os dois casos respondem 404, sem vazar existência.
   * Vale para detalhe, comentários e histórico.
   */
  async function buscarVisivel(
    usuario: User,
    id: string,
  ): Promise<Ticket | null> {
    const ticket = await tickets.buscarPorId(id);
    return ticket && podeVer(usuario, ticket) ? ticket : null;
  }

  /** Resolve nome/papel dos autores/atores, uma busca por usuário distinto. */
  async function resumosDe(ids: string[]): Promise<Map<string, AutorResumo>> {
    const resumos = new Map<string, AutorResumo>();
    for (const id of new Set(ids)) {
      const usuario = await users.buscarPorId(id);
      resumos.set(
        id,
        usuario ? { nome: usuario.nome, papel: usuario.papel } : null,
      );
    }
    return resumos;
  }

  app.get("/dashboard", async (request, reply) => {
    const usuario = await exigirUsuario(request, reply);
    if (!usuario) return;
    // Mesma visibilidade da lista: SOLICITANTE só agrega os próprios.
    const resumo = await tickets.dashboard(
      usuario.papel === "SOLICITANTE" ? usuario.id : undefined,
    );
    return reply.send({
      dashboard: {
        total: resumo.total,
        porStatus: resumo.porStatus,
        porPrioridade: resumo.porPrioridade,
        abertosSemTecnico: resumo.abertosSemTecnico,
        resolvidosUltimos7Dias: resumo.resolvidosUltimos7Dias,
        tempoMedioResolucaoHoras: resumo.tempoMedioResolucaoHoras,
        ultimosChamados: resumo.ultimosChamados.map((ticket) => ({
          id: ticket.id,
          titulo: ticket.titulo,
          status: ticket.status,
          prioridade: ticket.prioridade,
          criadoEm: ticket.criadoEm.toISOString(),
          solicitante: ticket.solicitante,
          tecnico: ticket.tecnico,
        })),
      },
    });
  });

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
    const ticket = await buscarVisivel(usuario, id);
    if (!ticket) {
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
    // Histórico: um evento por campo EFETIVAMENTE alterado. Campo enviado
    // com o mesmo valor atual não gera evento. resolvidoEm é derivado do
    // status, então não vira evento próprio.
    const eventos: NovoEventoTicket[] = [];
    for (const campo of ["status", "prioridade", "tecnicoId"] as const) {
      const valorNovo = parsed.data[campo];
      if (valorNovo !== undefined && valorNovo !== atual[campo]) {
        eventos.push({
          ticketId: id,
          atorId: usuario.id,
          campo,
          valorAntigo: atual[campo],
          valorNovo,
        });
      }
    }
    const ticket = await tickets.atualizarComEventos(
      id,
      {
        ...parsed.data,
        ...(resolvidoEm !== undefined ? { resolvidoEm } : {}),
      },
      eventos,
    );
    return reply.send({ ticket: ticketPublico(ticket) });
  });

  app.post("/tickets/:id/comments", async (request, reply) => {
    const usuario = await exigirUsuario(request, reply);
    if (!usuario) return;
    const parsed = comentarioBody.safeParse(request.body);
    if (!parsed.success) return erroValidacao(reply, parsed.error);
    const { id } = request.params as { id: string };
    // Mesma visibilidade do detalhe: solicitante só comenta nos próprios.
    const ticket = await buscarVisivel(usuario, id);
    if (!ticket) {
      return reply.status(404).send({ erro: "Chamado não encontrado" });
    }
    const comentario = await historico.criarComentario({
      ticketId: id,
      autorId: usuario.id,
      texto: parsed.data.texto,
    });
    return reply.status(201).send({
      comentario: comentarioPublico(comentario, {
        nome: usuario.nome,
        papel: usuario.papel,
      }),
    });
  });

  app.get("/tickets/:id/comments", async (request, reply) => {
    const usuario = await exigirUsuario(request, reply);
    if (!usuario) return;
    const { id } = request.params as { id: string };
    const ticket = await buscarVisivel(usuario, id);
    if (!ticket) {
      return reply.status(404).send({ erro: "Chamado não encontrado" });
    }
    const comentarios = await historico.listarComentarios(id);
    const autores = await resumosDe(comentarios.map((c) => c.autorId));
    return reply.send({
      comentarios: comentarios.map((c) =>
        comentarioPublico(c, autores.get(c.autorId) ?? null),
      ),
    });
  });

  app.get("/tickets/:id/events", async (request, reply) => {
    const usuario = await exigirUsuario(request, reply);
    if (!usuario) return;
    const { id } = request.params as { id: string };
    const ticket = await buscarVisivel(usuario, id);
    if (!ticket) {
      return reply.status(404).send({ erro: "Chamado não encontrado" });
    }
    const eventos = await historico.listarEventos(id);
    const atores = await resumosDe(eventos.map((e) => e.atorId));
    return reply.send({
      eventos: eventos.map((e) => eventoPublico(e, atores.get(e.atorId) ?? null)),
    });
  });
}
