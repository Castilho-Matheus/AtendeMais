import type { PrismaClient } from "@prisma/client";
import type {
  HistoricoRepository,
  NovoComentario,
  TicketComment,
  TicketEvent,
} from "./comentarios.js";

/** Implementação de produção do histórico/comentários, via Prisma. */
export class PrismaHistoricoRepository implements HistoricoRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async criarComentario(dados: NovoComentario): Promise<TicketComment> {
    return this.prisma.ticketComment.create({ data: dados });
  }

  async listarComentarios(ticketId: string): Promise<TicketComment[]> {
    return this.prisma.ticketComment.findMany({
      where: { ticketId },
      orderBy: { criadoEm: "asc" },
    });
  }

  async listarEventos(ticketId: string): Promise<TicketEvent[]> {
    return this.prisma.ticketEvent.findMany({
      where: { ticketId },
      orderBy: { criadoEm: "asc" },
    });
  }
}
