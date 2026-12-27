import { randomUUID } from "node:crypto";
import type {
  InMemoryHistoricoRepository,
  NovoEventoTicket,
} from "./comentarios.js";

export type Prioridade = "BAIXA" | "MEDIA" | "ALTA";
export type StatusTicket =
  | "ABERTO"
  | "EM_ATENDIMENTO"
  | "AGUARDANDO"
  | "RESOLVIDO";

export interface Ticket {
  id: string;
  titulo: string;
  descricao: string;
  categoria: string;
  prioridade: Prioridade;
  status: StatusTicket;
  solicitanteId: string;
  tecnicoId: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
  resolvidoEm: Date | null;
}

export interface NovoTicket {
  titulo: string;
  descricao: string;
  categoria: string;
  prioridade: Prioridade;
  solicitanteId: string;
}

export interface FiltroTickets {
  /** Quando definido, restringe aos chamados desse solicitante (visibilidade). */
  solicitanteId?: string;
  status?: StatusTicket;
  prioridade?: Prioridade;
  /** Busca em titulo/descricao, sem diferenciar maiúsculas. */
  busca?: string;
  pagina: number;
  limite: number;
}

export interface PaginaTickets {
  itens: Ticket[];
  total: number;
}

export interface AtualizacaoTicket {
  status?: StatusTicket;
  prioridade?: Prioridade;
  tecnicoId?: string | null;
  resolvidoEm?: Date | null;
}

/**
 * Interface do repositório de chamados. As rotas dependem só dela:
 * em produção entra a implementação Prisma, nos testes um fake em memória.
 */
export interface TicketRepository {
  criar(dados: NovoTicket): Promise<Ticket>;
  listar(filtro: FiltroTickets): Promise<PaginaTickets>;
  buscarPorId(id: string): Promise<Ticket | null>;
  atualizar(id: string, dados: AtualizacaoTicket): Promise<Ticket>;
  /**
   * Atualiza o chamado e grava os eventos de histórico na MESMA
   * operação (transação no Prisma): ou os dois acontecem, ou nenhum.
   * É o caminho do PATCH; `atualizar` puro fica para usos sem auditoria.
   */
  atualizarComEventos(
    id: string,
    dados: AtualizacaoTicket,
    eventos: NovoEventoTicket[],
  ): Promise<Ticket>;
}

/** Fake em memória para testes (sem banco). */
export class InMemoryTicketRepository implements TicketRepository {
  private tickets: Ticket[] = [];
  private historico: InMemoryHistoricoRepository | null = null;

  /**
   * Liga o fake de histórico onde os eventos do PATCH serão gravados.
   * O buildApp faz essa ligação com a mesma instância que as rotas de
   * comentários/eventos leem; sem ela, atualizarComEventos só atualiza.
   */
  vincularHistorico(historico: InMemoryHistoricoRepository): void {
    this.historico = historico;
  }

  async criar(dados: NovoTicket): Promise<Ticket> {
    const agora = new Date();
    const ticket: Ticket = {
      id: randomUUID(),
      status: "ABERTO",
      tecnicoId: null,
      criadoEm: agora,
      atualizadoEm: agora,
      resolvidoEm: null,
      ...dados,
    };
    this.tickets.push(ticket);
    return ticket;
  }

  async listar(filtro: FiltroTickets): Promise<PaginaTickets> {
    const busca = filtro.busca?.trim().toLowerCase();
    const filtrados = this.tickets
      .filter(
        (t) =>
          (!filtro.solicitanteId || t.solicitanteId === filtro.solicitanteId) &&
          (!filtro.status || t.status === filtro.status) &&
          (!filtro.prioridade || t.prioridade === filtro.prioridade) &&
          (!busca ||
            t.titulo.toLowerCase().includes(busca) ||
            t.descricao.toLowerCase().includes(busca)),
      )
      // Mais recentes primeiro; o índice desempata criações no mesmo ms.
      .map((t, indice) => ({ t, indice }))
      .sort(
        (a, b) =>
          b.t.criadoEm.getTime() - a.t.criadoEm.getTime() || b.indice - a.indice,
      )
      .map(({ t }) => t);
    const inicio = (filtro.pagina - 1) * filtro.limite;
    return {
      itens: filtrados.slice(inicio, inicio + filtro.limite),
      total: filtrados.length,
    };
  }

  async buscarPorId(id: string): Promise<Ticket | null> {
    return this.tickets.find((t) => t.id === id) ?? null;
  }

  async atualizar(id: string, dados: AtualizacaoTicket): Promise<Ticket> {
    const ticket = this.tickets.find((t) => t.id === id);
    if (!ticket) throw new Error(`Ticket não encontrado: ${id}`);
    Object.assign(ticket, dados, { atualizadoEm: new Date() });
    return ticket;
  }

  async atualizarComEventos(
    id: string,
    dados: AtualizacaoTicket,
    eventos: NovoEventoTicket[],
  ): Promise<Ticket> {
    const ticket = await this.atualizar(id, dados);
    this.historico?.registrarEventos(eventos);
    return ticket;
  }
}
