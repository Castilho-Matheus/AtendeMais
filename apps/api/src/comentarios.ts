import { randomUUID } from "node:crypto";

/** Comentário de um usuário num chamado (tabela TicketComment). */
export interface TicketComment {
  id: string;
  ticketId: string;
  autorId: string;
  texto: string;
  criadoEm: Date;
}

export interface NovoComentario {
  ticketId: string;
  autorId: string;
  texto: string;
}

/**
 * Registro de auditoria de uma alteração de campo do chamado
 * (tabela TicketEvent). valorAntigo/valorNovo são o valor como texto;
 * null quando o campo estava vazio (ex.: tecnicoId sem atribuição).
 */
export interface TicketEvent {
  id: string;
  ticketId: string;
  atorId: string;
  campo: string;
  valorAntigo: string | null;
  valorNovo: string | null;
  criadoEm: Date;
}

/** Evento ainda sem id/criadoEm, pronto para gravar junto do PATCH. */
export interface NovoEventoTicket {
  ticketId: string;
  atorId: string;
  campo: string;
  valorAntigo: string | null;
  valorNovo: string | null;
}

/**
 * Repositório de comentários e histórico do chamado. Um só repositório
 * para os dois porque ambos são a "linha do tempo" do chamado e são
 * lidos juntos na tela de detalhe.
 *
 * A escrita de eventos NÃO fica aqui: ela acontece dentro de
 * TicketRepository.atualizarComEventos, na mesma transação da
 * atualização do chamado — assim nunca existe alteração sem histórico
 * nem histórico sem alteração. Aqui só há leitura de eventos.
 */
export interface HistoricoRepository {
  criarComentario(dados: NovoComentario): Promise<TicketComment>;
  /** Comentários do chamado, do mais antigo para o mais novo. */
  listarComentarios(ticketId: string): Promise<TicketComment[]>;
  /** Eventos do chamado, do mais antigo para o mais novo. */
  listarEventos(ticketId: string): Promise<TicketEvent[]>;
}

/**
 * Fake em memória para testes (sem banco). registrarEventos é o lado de
 * escrita usado pelo fake de chamados (InMemoryTicketRepository), que
 * recebe esta mesma instância via vincularHistorico — no Prisma quem
 * grava os eventos é a transação em PrismaTicketRepository.
 */
export class InMemoryHistoricoRepository implements HistoricoRepository {
  private comentarios: TicketComment[] = [];
  private eventos: TicketEvent[] = [];

  async criarComentario(dados: NovoComentario): Promise<TicketComment> {
    const comentario: TicketComment = {
      id: randomUUID(),
      criadoEm: new Date(),
      ...dados,
    };
    this.comentarios.push(comentario);
    return comentario;
  }

  async listarComentarios(ticketId: string): Promise<TicketComment[]> {
    return this.ordenar(this.comentarios.filter((c) => c.ticketId === ticketId));
  }

  async listarEventos(ticketId: string): Promise<TicketEvent[]> {
    return this.ordenar(this.eventos.filter((e) => e.ticketId === ticketId));
  }

  /** Usado só pelo fake de chamados ao aplicar um PATCH com histórico. */
  registrarEventos(novos: NovoEventoTicket[]): void {
    const agora = new Date();
    for (const novo of novos) {
      this.eventos.push({ id: randomUUID(), criadoEm: agora, ...novo });
    }
  }

  /** Mais antigos primeiro; o índice desempata criações no mesmo ms. */
  private ordenar<T extends { criadoEm: Date }>(itens: T[]): T[] {
    return itens
      .map((item, indice) => ({ item, indice }))
      .sort(
        (a, b) =>
          a.item.criadoEm.getTime() - b.item.criadoEm.getTime() ||
          a.indice - b.indice,
      )
      .map(({ item }) => item);
  }
}
