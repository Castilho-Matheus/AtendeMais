import type { Prisma, PrismaClient } from "@prisma/client";
import type { NovoEventoTicket } from "./comentarios.js";
import {
  JANELA_RESOLVIDOS_MS,
  PRIORIDADES,
  STATUS_TICKET,
  tempoMedioResolucaoHoras,
  type AtualizacaoTicket,
  type FiltroTickets,
  type NovoTicket,
  type PaginaTickets,
  type Prioridade,
  type ResumoDashboard,
  type StatusTicket,
  type Ticket,
  type TicketRepository,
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

  async dashboard(
    solicitanteId?: string,
    agora: Date = new Date(),
  ): Promise<ResumoDashboard> {
    // Mesma visibilidade da lista: solicitante só os próprios.
    const where: Prisma.TicketWhereInput = solicitanteId
      ? { solicitanteId }
      : {};
    const limite7Dias = new Date(agora.getTime() - JANELA_RESOLVIDOS_MS);
    // Promise.all em vez de $transaction: é só leitura (uma escrita
    // simultânea pode deixar os cards levemente dessincronizados entre
    // si, aceitável num dashboard) e o $transaction em array perde a
    // inferência de tipos do groupBy no Prisma 6.
    const [
      total,
      gruposStatus,
      gruposPrioridade,
      abertosSemTecnico,
      resolvidosUltimos7Dias,
      resolvidos,
      ultimosChamados,
    ] = await Promise.all([
      this.prisma.ticket.count({ where }),
      this.prisma.ticket.groupBy({
        by: ["status"],
        where,
        _count: { _all: true },
        orderBy: { status: "asc" },
      }),
      this.prisma.ticket.groupBy({
        by: ["prioridade"],
        where,
        _count: { _all: true },
        orderBy: { prioridade: "asc" },
      }),
      this.prisma.ticket.count({
        where: { ...where, status: { not: "RESOLVIDO" }, tecnicoId: null },
      }),
      this.prisma.ticket.count({
        where: {
          ...where,
          status: "RESOLVIDO",
          resolvidoEm: { gte: limite7Dias },
        },
      }),
      // O Prisma não tira média de (resolvidoEm - criadoEm); busca só as
      // datas dos resolvidos e calcula no mesmo helper do fake.
      this.prisma.ticket.findMany({
        where: { ...where, status: "RESOLVIDO", resolvidoEm: { not: null } },
        select: { criadoEm: true, resolvidoEm: true },
      }),
      this.prisma.ticket.findMany({
        where,
        include: incluirUsuarios,
        orderBy: { criadoEm: "desc" },
        take: 5,
      }),
    ]);
    // groupBy só devolve os grupos que existem; completa com zero.
    const porStatus = Object.fromEntries(
      STATUS_TICKET.map((status) => [
        status,
        gruposStatus.find((g) => g.status === status)?._count._all ?? 0,
      ]),
    ) as Record<StatusTicket, number>;
    const porPrioridade = Object.fromEntries(
      PRIORIDADES.map((prioridade) => [
        prioridade,
        gruposPrioridade.find((g) => g.prioridade === prioridade)?._count
          ._all ?? 0,
      ]),
    ) as Record<Prioridade, number>;
    return {
      total,
      porStatus,
      porPrioridade,
      abertosSemTecnico,
      resolvidosUltimos7Dias,
      tempoMedioResolucaoHoras: tempoMedioResolucaoHoras(resolvidos),
      ultimosChamados,
    };
  }
}
