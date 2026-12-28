import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  atualizarTicket,
  buscarDashboard,
  buscarMe,
  buscarTicket,
  comentar,
  criarTicket,
  listarComentarios,
  listarEventos,
  listarTickets,
  login,
  logout,
  type AtualizacaoTicket,
  type NovoTicket,
  type StatusTicket,
} from "./api";

export const chaveMe = ["me"] as const;

export function useMe() {
  return useQuery({
    queryKey: chaveMe,
    queryFn: buscarMe,
    // 401 (sem sessão) não é erro transitório: não repetir.
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}

export function useDashboard() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: buscarDashboard,
  });
}

export function useTickets(status: StatusTicket | "") {
  return useQuery({
    queryKey: ["tickets", status],
    queryFn: () => listarTickets(status === "" ? undefined : status),
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ email, senha }: { email: string; senha: string }) => login(email, senha),
    onSuccess: ({ usuario }) => {
      queryClient.setQueryData(chaveMe, usuario);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSuccess: () => {
      // Descarta todo o cache do usuário que saiu (me, tickets) antes de ir ao
      // /login. clear() em vez de invalidateQueries(): invalidar refaria as
      // queries ativas já sem sessão (401 e flash de erro na lista).
      queryClient.clear();
    },
  });
}

export function useTicket(id: string) {
  return useQuery({
    queryKey: ["ticket", id],
    queryFn: () => buscarTicket(id),
    retry: false,
  });
}

export function useComentarios(id: string) {
  return useQuery({
    queryKey: ["ticket", id, "comentarios"],
    queryFn: () => listarComentarios(id),
    retry: false,
  });
}

export function useEventos(id: string) {
  return useQuery({
    queryKey: ["ticket", id, "eventos"],
    queryFn: () => listarEventos(id),
    retry: false,
  });
}

export function useComentar(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (texto: string) => comentar(id, texto),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ticket", id, "comentarios"] });
    },
  });
}

export function useAtualizarTicket(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dados: AtualizacaoTicket) => atualizarTicket(id, dados),
    onSuccess: (ticket) => {
      queryClient.setQueryData(["ticket", id], ticket);
      void queryClient.invalidateQueries({ queryKey: ["ticket", id, "eventos"] });
      void queryClient.invalidateQueries({ queryKey: ["tickets"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useCriarTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dados: NovoTicket) => criarTicket(dados),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tickets"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
