import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { buscarMe, listarTickets, login, logout, type StatusTicket } from "./api";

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
