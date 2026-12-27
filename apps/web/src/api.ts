export type Papel = "SOLICITANTE" | "TECNICO" | "ADMIN";

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  criadoEm: string;
}

export type StatusTicket = "ABERTO" | "EM_ATENDIMENTO" | "AGUARDANDO" | "RESOLVIDO";

export interface Ticket {
  id: string;
  titulo: string;
  descricao: string;
  categoria: string;
  prioridade: string;
  status: StatusTicket;
  solicitanteId: string;
  tecnicoId: string | null;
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
