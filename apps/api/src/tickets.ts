import { randomUUID } from "node:crypto";
import type {
  InMemoryHistoricoRepository,
  NovoEventoTicket,
} from "./comentarios.js";
import type { Papel, UserRepository } from "./users.js";

/** Resumo de usuário embutido no chamado, para a tela mostrar o nome. */
export interface UsuarioResumoTicket {
  id: string;
  nome: string;
  papel: Papel;
}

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
  solicitante: UsuarioResumoTicket;
  tecnicoId: string | null;
  tecnico: UsuarioResumoTicket | null;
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
 * Agregações do dashboard, sempre dentro da visibilidade de quem pede
 * (SOLICITANTE só os próprios; TECNICO/ADMIN todos).
 */
export interface ResumoDashboard {
  total: number;
  /** Os 4 status sempre presentes (zero quando não há chamados). */
  porStatus: Record<StatusTicket, number>;
  /** As 3 prioridades sempre presentes (zero quando não há chamados). */
  porPrioridade: Record<Prioridade, number>;
  /** Não resolvidos ainda sem técnico atribuído (fila esperando dono). */
  abertosSemTecnico: number;
  /** Resolvidos com resolvidoEm nos últimos 7 dias. */
  resolvidosUltimos7Dias: number;
  /**
   * Média de (resolvidoEm - criadoEm) em horas, só dos resolvidos;
   * null quando não há nenhum resolvido.
   */
  tempoMedioResolucaoHoras: number | null;
  /** 5 chamados visíveis mais recentes, com nomes resolvidos. */
  ultimosChamados: Ticket[];
}

export const STATUS_TICKET: StatusTicket[] = [
  "ABERTO",
  "EM_ATENDIMENTO",
  "AGUARDANDO",
  "RESOLVIDO",
];

export const PRIORIDADES: Prioridade[] = ["BAIXA", "MEDIA", "ALTA"];

/** Janela de "resolvidos recentes" do dashboard. */
export const JANELA_RESOLVIDOS_MS = 7 * 24 * 60 * 60 * 1000;

/** Média de resolução em horas (2 casas), ou null sem resolvidos. */
export function tempoMedioResolucaoHoras(
  resolvidos: { criadoEm: Date; resolvidoEm: Date | null }[],
): number | null {
  const duracoes = resolvidos
    .filter((t) => t.resolvidoEm !== null)
    .map((t) => (t.resolvidoEm!.getTime() - t.criadoEm.getTime()) / 3_600_000);
  if (duracoes.length === 0) return null;
  const media = duracoes.reduce((soma, d) => soma + d, 0) / duracoes.length;
  return Math.round(media * 100) / 100;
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
  /**
   * Agregações do dashboard. `solicitanteId` definido restringe aos
   * chamados desse solicitante (visibilidade do SOLICITANTE); `agora`
   * é injetável para a janela de 7 dias ser testável.
   */
  dashboard(solicitanteId?: string, agora?: Date): Promise<ResumoDashboard>;
}

/** Chamado como guardado no fake, sem os resumos resolvidos. */
type TicketArmazenado = Omit<Ticket, "solicitante" | "tecnico">;

/** Fake em memória para testes (sem banco). */
export class InMemoryTicketRepository implements TicketRepository {
  private tickets: TicketArmazenado[] = [];
  private historico: InMemoryHistoricoRepository | null = null;
  private usuarios: UserRepository | null = null;

  /**
   * Liga o repositório de usuários usado para resolver os nomes de
   * solicitante/técnico (no Prisma isso é o include das relações).
   * O buildApp faz essa ligação; sem ela, enriquecer lança erro.
   */
  vincularUsuarios(usuarios: UserRepository): void {
    this.usuarios = usuarios;
  }

  private async enriquecer(ticket: TicketArmazenado): Promise<Ticket> {
    if (!this.usuarios) {
      throw new Error("InMemoryTicketRepository sem usuários vinculados");
    }
    const solicitante = await this.usuarios.buscarPorId(ticket.solicitanteId);
    if (!solicitante) {
      throw new Error(`Solicitante não encontrado: ${ticket.solicitanteId}`);
    }
    const tecnico = ticket.tecnicoId
      ? await this.usuarios.buscarPorId(ticket.tecnicoId)
      : null;
    if (ticket.tecnicoId && !tecnico) {
      throw new Error(`Técnico não encontrado: ${ticket.tecnicoId}`);
    }
    const resumo = (u: typeof solicitante): UsuarioResumoTicket => ({
      id: u.id,
      nome: u.nome,
      papel: u.papel,
    });
    return {
      ...ticket,
      solicitante: resumo(solicitante),
      tecnico: tecnico ? resumo(tecnico) : null,
    };
  }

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
    const ticket: TicketArmazenado = {
      id: randomUUID(),
      status: "ABERTO",
      tecnicoId: null,
      criadoEm: agora,
      atualizadoEm: agora,
      resolvidoEm: null,
      ...dados,
    };
    this.tickets.push(ticket);
    return this.enriquecer(ticket);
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
      itens: await Promise.all(
        filtrados.slice(inicio, inicio + filtro.limite).map((t) => this.enriquecer(t)),
      ),
      total: filtrados.length,
    };
  }

  async buscarPorId(id: string): Promise<Ticket | null> {
    const ticket = this.tickets.find((t) => t.id === id);
    return ticket ? this.enriquecer(ticket) : null;
  }

  async atualizar(id: string, dados: AtualizacaoTicket): Promise<Ticket> {
    const ticket = this.tickets.find((t) => t.id === id);
    if (!ticket) throw new Error(`Ticket não encontrado: ${id}`);
    Object.assign(ticket, dados, { atualizadoEm: new Date() });
    return this.enriquecer(ticket);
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

  /**
   * Semeia um chamado com datas/status controlados, só para testes
   * (ex.: dashboard precisa de resolvidos antigos). Não existe no
   * repositório Prisma — lá quem semeia é o seed.
   */
  inserir(ticket: TicketArmazenado): void {
    this.tickets.push(ticket);
  }

  async dashboard(
    solicitanteId?: string,
    agora: Date = new Date(),
  ): Promise<ResumoDashboard> {
    const visiveis = this.tickets.filter(
      (t) => !solicitanteId || t.solicitanteId === solicitanteId,
    );
    const porStatus = Object.fromEntries(
      STATUS_TICKET.map((status) => [
        status,
        visiveis.filter((t) => t.status === status).length,
      ]),
    ) as Record<StatusTicket, number>;
    const porPrioridade = Object.fromEntries(
      PRIORIDADES.map((prioridade) => [
        prioridade,
        visiveis.filter((t) => t.prioridade === prioridade).length,
      ]),
    ) as Record<Prioridade, number>;
    const resolvidos = visiveis.filter(
      (t) => t.status === "RESOLVIDO" && t.resolvidoEm !== null,
    );
    const limite7Dias = agora.getTime() - JANELA_RESOLVIDOS_MS;
    const ultimos = [...visiveis]
      .map((t, indice) => ({ t, indice }))
      .sort(
        (a, b) =>
          b.t.criadoEm.getTime() - a.t.criadoEm.getTime() || b.indice - a.indice,
      )
      .slice(0, 5)
      .map(({ t }) => t);
    return {
      total: visiveis.length,
      porStatus,
      porPrioridade,
      abertosSemTecnico: visiveis.filter(
        (t) => t.status !== "RESOLVIDO" && t.tecnicoId === null,
      ).length,
      resolvidosUltimos7Dias: resolvidos.filter(
        (t) => t.resolvidoEm!.getTime() >= limite7Dias,
      ).length,
      tempoMedioResolucaoHoras: tempoMedioResolucaoHoras(resolvidos),
      ultimosChamados: await Promise.all(ultimos.map((t) => this.enriquecer(t))),
    };
  }
}
