import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import type { Dashboard, Usuario } from "./api";

const usuario: Usuario = {
  id: "u1",
  nome: "Maria Técnica",
  email: "maria@empresa.local",
  papel: "TECNICO",
  criadoEm: "2026-12-01T12:00:00.000Z",
};

const dashboard: Dashboard = {
  total: 5,
  porStatus: { ABERTO: 1, EM_ATENDIMENTO: 1, AGUARDANDO: 1, RESOLVIDO: 2 },
  porPrioridade: { BAIXA: 1, MEDIA: 2, ALTA: 2 },
  abertosSemTecnico: 2,
  resolvidosUltimos7Dias: 1,
  tempoMedioResolucaoHoras: 36,
  ultimosChamados: [
    {
      id: "t1",
      titulo: "Impressora não imprime",
      status: "ABERTO",
      prioridade: "ALTA",
      criadoEm: "2026-12-27T15:30:00.000Z",
      solicitante: { id: "u2", nome: "João Solicitante", papel: "SOLICITANTE" },
      tecnico: null,
    },
    {
      id: "t2",
      titulo: "Senha do e-mail expirada",
      status: "RESOLVIDO",
      prioridade: "MEDIA",
      criadoEm: "2026-12-26T15:30:00.000Z",
      solicitante: { id: "u2", nome: "João Solicitante", papel: "SOLICITANTE" },
      tecnico: { id: "u1", nome: "Maria Técnica", papel: "TECNICO" },
    },
  ],
};

function respostaJson(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type Manipulador = (url: string, init?: RequestInit) => Promise<Response> | Response;

function mockFetch(manipulador: Manipulador) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(manipulador(String(input), init)),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderApp(rotaInicial: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[rotaInicial]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("dashboard", () => {
  it("mostra os cards, distribuições e últimos chamados com link ao detalhe", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ usuario });
      if (url === "/api/dashboard") return respostaJson({ dashboard });
      throw new Error(`fetch inesperado: ${url}`);
    });
    renderApp("/dashboard");

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    // Navegação principal com os dois destinos.
    expect(screen.getByRole("link", { name: "Chamados" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "href",
      "/dashboard",
    );

    const cardTotal = (
      await screen.findByRole("heading", { name: "Total de chamados" })
    ).closest("section")!;
    expect(within(cardTotal).getByText("5")).toBeInTheDocument();

    const cardSemTecnico = screen
      .getByRole("heading", { name: "Sem técnico" })
      .closest("section")!;
    expect(within(cardSemTecnico).getByText("2")).toBeInTheDocument();

    const cardResolvidos = screen
      .getByRole("heading", { name: "Resolvidos (7 dias)" })
      .closest("section")!;
    expect(within(cardResolvidos).getByText("1")).toBeInTheDocument();

    // 36h formatado de forma legível.
    const cardTempo = screen
      .getByRole("heading", { name: "Tempo médio de resolução" })
      .closest("section")!;
    expect(within(cardTempo).getByText("1 d 12 h")).toBeInTheDocument();

    const porStatus = screen
      .getByRole("heading", { name: "Por status" })
      .closest("section")!;
    expect(within(porStatus).getByText("Aberto")).toBeInTheDocument();
    expect(within(porStatus).getByText("Em atendimento")).toBeInTheDocument();
    expect(within(porStatus).getByText("Aguardando")).toBeInTheDocument();
    expect(within(porStatus).getByText("Resolvido")).toBeInTheDocument();

    const porPrioridade = screen
      .getByRole("heading", { name: "Por prioridade" })
      .closest("section")!;
    expect(within(porPrioridade).getByText("Alta")).toBeInTheDocument();
    expect(within(porPrioridade).getByText("Média")).toBeInTheDocument();
    expect(within(porPrioridade).getByText("Baixa")).toBeInTheDocument();

    const link = screen.getByRole("link", { name: "Impressora não imprime" });
    expect(link).toHaveAttribute("href", "/chamados/t1");
    expect(screen.getByRole("link", { name: "Senha do e-mail expirada" })).toHaveAttribute(
      "href",
      "/chamados/t2",
    );
    // Nomes de solicitante/técnico nos últimos (nunca ids).
    expect(screen.getAllByText(/João Solicitante/)).toHaveLength(2);
    expect(screen.getByText(/Não atribuído/)).toBeInTheDocument();
  });

  it("tempo médio null mostra travessão e estado vazio nos últimos", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ usuario });
      if (url === "/api/dashboard")
        return respostaJson({
          dashboard: {
            total: 0,
            porStatus: { ABERTO: 0, EM_ATENDIMENTO: 0, AGUARDANDO: 0, RESOLVIDO: 0 },
            porPrioridade: { BAIXA: 0, MEDIA: 0, ALTA: 0 },
            abertosSemTecnico: 0,
            resolvidosUltimos7Dias: 0,
            tempoMedioResolucaoHoras: null,
            ultimosChamados: [],
          } satisfies Dashboard,
        });
      throw new Error(`fetch inesperado: ${url}`);
    });
    renderApp("/dashboard");

    const cardTempo = (
      await screen.findByRole("heading", { name: "Tempo médio de resolução" })
    ).closest("section")!;
    expect(within(cardTempo).getByText("—")).toBeInTheDocument();
    expect(
      within(cardTempo).getByText("nenhum chamado resolvido ainda"),
    ).toBeInTheDocument();
    expect(screen.getByText("Nenhum chamado por aqui ainda.")).toBeInTheDocument();
  });

  it("mostra erro com botão de tentar de novo", async () => {
    let tentativas = 0;
    mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ usuario });
      if (url === "/api/dashboard") {
        tentativas += 1;
        if (tentativas === 1) return respostaJson({ erro: "Falha interna." }, 500);
        return respostaJson({ dashboard });
      }
      throw new Error(`fetch inesperado: ${url}`);
    });
    const user = userEvent.setup();
    renderApp("/dashboard");

    expect(
      await screen.findByText(/Não foi possível carregar o dashboard: Falha interna\./),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(
      await screen.findByRole("heading", { name: "Total de chamados" }),
    ).toBeInTheDocument();
  });
});
