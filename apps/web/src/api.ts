export type Papel = "SOLICITANTE" | "TECNICO" | "ADMIN";

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  criadoEm: string;
}

export type StatusTicket = "ABERTO" | "EM_ATENDIMENTO" | "AGUARDANDO" | "RESOLVIDO";

export interface UsuarioResumoTicket {
  id: string;
  nome: string;
  papel: Papel;
}

export interface Ticket {
  id: string;
  titulo: string;
  descricao: string;
  categoria: string;
  prioridade: string;
  status: StatusTicket;
  solicitanteId: string;
  solicitante: UsuarioResumoTicket;
  tecnicoId: string | null;
  tecnico: UsuarioResumoTicket | null;
  criadoEm: string;
  atualizadoEm: string;
  resolvidoEm: string | null;
}

export interface ListaTickets {
  tickets: Ticket[];
  total: number;
  pagina: number;
  limite: number;
  totalPaginas: number;
}

/** Erro vindo da API no formato { erro, detalhes? } (status 0 = falha de rede). */
export class ApiError extends Error {
  readonly status: number;
  readonly detalhes?: unknown;

  constructor(mensagem: string, status: number, detalhes?: unknown) {
    super(mensagem);
    this.name = "ApiError";
    this.status = status;
    this.detalhes = detalhes;
  }
}

interface CorpoErro {
  erro?: string;
  detalhes?: unknown;
}

async function requisitar<T>(caminho: string, init?: RequestInit): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`/api${caminho}`, {
      ...init,
      credentials: "same-origin",
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError("Não foi possível conectar à API. Tente novamente.", 0);
  }

  if (resposta.status === 204) {
    return undefined as T;
  }

  const corpo: unknown = await resposta.json().catch(() => null);

  if (!resposta.ok) {
    const erro = (corpo ?? {}) as CorpoErro;
    throw new ApiError(
      erro.erro ?? `Erro inesperado (HTTP ${resposta.status}).`,
      resposta.status,
      erro.detalhes,
    );
  }

  return corpo as T;
}

export function login(email: string, senha: string): Promise<{ usuario: Usuario }> {
  return requisitar("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, senha }),
  });
}

export function logout(): Promise<void> {
  return requisitar("/auth/logout", { method: "POST" });
}

export async function buscarMe(): Promise<Usuario> {
  const { usuario } = await requisitar<{ usuario: Usuario }>("/auth/me");
  return usuario;
}

export function listarTickets(status?: StatusTicket): Promise<ListaTickets> {
  const params = new URLSearchParams({ pagina: "1", limite: "50" });
  if (status) params.set("status", status);
  return requisitar(`/tickets?${params.toString()}`);
}

export type PrioridadeTicket = "BAIXA" | "MEDIA" | "ALTA";

export interface AutorResumo {
  nome: string;
  papel: Papel;
}

export interface Comentario {
  id: string;
  ticketId: string;
  autorId: string;
  autor: AutorResumo | null;
  texto: string;
  criadoEm: string;
}

export interface EventoTicket {
  id: string;
  ticketId: string;
  atorId: string;
  ator: AutorResumo | null;
  campo: string;
  valorAntigo: string | null;
  valorNovo: string | null;
  criadoEm: string;
}

export interface NovoTicket {
  titulo: string;
  descricao: string;
  categoria: string;
  prioridade: PrioridadeTicket;
}

export interface AtualizacaoTicket {
  status?: StatusTicket;
  prioridade?: PrioridadeTicket;
}

export async function buscarTicket(id: string): Promise<Ticket> {
  const { ticket } = await requisitar<{ ticket: Ticket }>(
    `/tickets/${encodeURIComponent(id)}`,
  );
  return ticket;
}

export async function criarTicket(dados: NovoTicket): Promise<Ticket> {
  const { ticket } = await requisitar<{ ticket: Ticket }>("/tickets", {
    method: "POST",
    body: JSON.stringify(dados),
  });
  return ticket;
}

export async function atualizarTicket(
  id: string,
  dados: AtualizacaoTicket,
): Promise<Ticket> {
  const { ticket } = await requisitar<{ ticket: Ticket }>(
    `/tickets/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(dados) },
  );
  return ticket;
}

export async function listarComentarios(id: string): Promise<Comentario[]> {
  const { comentarios } = await requisitar<{ comentarios: Comentario[] }>(
    `/tickets/${encodeURIComponent(id)}/comments`,
  );
  return comentarios;
}

export async function comentar(id: string, texto: string): Promise<Comentario> {
  const { comentario } = await requisitar<{ comentario: Comentario }>(
    `/tickets/${encodeURIComponent(id)}/comments`,
    { method: "POST", body: JSON.stringify({ texto }) },
  );
  return comentario;
}

export async function listarEventos(id: string): Promise<EventoTicket[]> {
  const { eventos } = await requisitar<{ eventos: EventoTicket[] }>(
    `/tickets/${encodeURIComponent(id)}/events`,
  );
  return eventos;
}

/** Chamado resumido da lista "últimos chamados" do dashboard. */
export interface UltimoChamado {
  id: string;
  titulo: string;
  status: StatusTicket;
  prioridade: PrioridadeTicket;
  criadoEm: string;
  solicitante: UsuarioResumoTicket;
  tecnico: UsuarioResumoTicket | null;
}

/**
 * Agregações de GET /dashboard, já na visibilidade de quem pede
 * (solicitante só os próprios; técnico/admin todos).
 */
export interface Dashboard {
  total: number;
  porStatus: Record<StatusTicket, number>;
  porPrioridade: Record<PrioridadeTicket, number>;
  abertosSemTecnico: number;
  resolvidosUltimos7Dias: number;
  /** null quando não há nenhum chamado resolvido. */
  tempoMedioResolucaoHoras: number | null;
  ultimosChamados: UltimoChamado[];
}

export async function buscarDashboard(): Promise<Dashboard> {
  const { dashboard } = await requisitar<{ dashboard: Dashboard }>("/dashboard");
  return dashboard;
}
