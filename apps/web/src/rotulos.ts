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

/**
 * Duração em horas legível: "45 min", "2 h 30 min", "3 d 4 h".
 * null (sem resolvidos) vira "—", nunca "0".
 */
export function formatarDuracaoHoras(horas: number | null): string {
  if (horas === null) return "—";
  const minutosTotais = Math.round(horas * 60);
  if (minutosTotais < 60) return `${minutosTotais} min`;
  const horasInteiras = Math.floor(minutosTotais / 60);
  const minutos = minutosTotais % 60;
  if (horasInteiras < 24) {
    return minutos > 0 ? `${horasInteiras} h ${minutos} min` : `${horasInteiras} h`;
  }
  const dias = Math.floor(horasInteiras / 24);
  const restoHoras = horasInteiras % 24;
  return restoHoras > 0 ? `${dias} d ${restoHoras} h` : `${dias} d`;
}
