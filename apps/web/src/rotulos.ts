import type { Papel, PrioridadeTicket, StatusTicket } from "./api";

export const ROTULOS_PAPEL: Record<Papel, string> = {
  SOLICITANTE: "Solicitante",
  TECNICO: "Técnico",
  ADMIN: "Administrador",
};

export const ROTULOS_STATUS: Record<StatusTicket, string> = {
  ABERTO: "Aberto",
  EM_ATENDIMENTO: "Em atendimento",
  AGUARDANDO: "Aguardando",
  RESOLVIDO: "Resolvido",
};

export const ROTULOS_PRIORIDADE: Record<PrioridadeTicket, string> = {
  BAIXA: "Baixa",
  MEDIA: "Média",
  ALTA: "Alta",
};

const formatoData = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

export function formatarData(iso: string): string {
  return formatoData.format(new Date(iso));
}
