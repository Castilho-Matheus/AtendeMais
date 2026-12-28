import type { Prisma, PrismaClient } from "@prisma/client";
import type { NovoEventoTicket } from "./comentarios.js";
import type {
  AtualizacaoTicket,
  FiltroTickets,
  NovoTicket,
  PaginaTickets,
  Ticket,
  TicketRepository,
} from "./tickets.js";

/** Relações de solicitante/técnico sempre incluídas (nome na tela). */
const incluirUsuarios = {
  solicitante: { select: { id: true, nome: true, papel: true } },
  tecnico: { select: { id: true, nome: true, papel: true } },
} satisfies Prisma.TicketInclude;

/** Implementação de produção do repositório de chamados, via Prisma. */
export class PrismaTicketRepository implements TicketRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async criar(dados: NovoTicket): Promise<Ticket> {
    return this.prisma.ticket.create({ data: dados, include: incluirUsuarios });
  }

  async listar(filtro: FiltroTickets): Promise<PaginaTickets> {
    const where: Prisma.TicketWhereInput = {
      ...(filtro.solicitanteId
        ? { solicitanteId: filtro.solicitanteId }
        : {}),
      ...(filtro.status ? { status: filtro.status } : {}),
      ...(filtro.prioridade ? { prioridade: filtro.prioridade } : {}),
      ...(filtro.busca
        ? {
            OR: [
              { titulo: { contains: filtro.busca, mode: "insensitive" } },
              { descricao: { contains: filtro.busca, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [itens, total] = await this.prisma.$transaction([
      this.prisma.ticket.findMany({
        where,
        include: incluirUsuarios,
        orderBy: { criadoEm: "desc" },
        skip: (filtro.pagina - 1) * filtro.limite,
        take: filtro.limite,
      }),
      this.prisma.ticket.count({ where }),
    ]);
    return { itens, total };
  }

  async buscarPorId(id: string): Promise<Ticket | null> {
    return this.prisma.ticket.findUnique({ where: { id }, include: incluirUsuarios });
  }

  async atualizar(id: string, dados: AtualizacaoTicket): Promise<Ticket> {
    return this.prisma.ticket.update({ where: { id }, data: dados, include: incluirUsuarios });
  }

  async atualizarComEventos(
    id: string,
    dados: AtualizacaoTicket,
    eventos: NovoEventoTicket[],
  ): Promise<Ticket> {
    // Transação: chamado atualizado e histórico gravado juntos, ou nada.
    return this.prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.update({ where: { id }, data: dados, include: incluirUsuarios });
      if (eventos.length > 0) {
        await tx.ticketEvent.createMany({ data: eventos });
      }
      return ticket;
    });
  }
}
