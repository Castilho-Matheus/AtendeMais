import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import type { Ticket, Usuario } from "./api";

const usuario: Usuario = {
  id: "u1",
  nome: "Maria Técnica",
  email: "maria@empresa.local",
  papel: "TECNICO",
  criadoEm: "2026-12-01T12:00:00.000Z",
};

const tickets: Ticket[] = [
  {
    id: "t1",
    titulo: "Impressora não imprime",
    descricao: "Trava na fila de impressão.",
    categoria: "Hardware",
    prioridade: "ALTA",
    status: "ABERTO",
    solicitanteId: "u2",
    solicitante: { id: "u2", nome: "João Solicitante", papel: "SOLICITANTE" },
    tecnicoId: null,
    tecnico: null,
    criadoEm: "2026-12-27T15:30:00.000Z",
    atualizadoEm: "2026-12-27T15:30:00.000Z",
    resolvidoEm: null,
  },
  {
    id: "t2",
    titulo: "Senha do e-mail expirada",
    descricao: "Não consigo entrar no webmail.",
    categoria: "Acesso",
    prioridade: "MEDIA",
    status: "RESOLVIDO",
    solicitanteId: "u2",
    solicitante: { id: "u2", nome: "João Solicitante", papel: "SOLICITANTE" },
    tecnicoId: "u1",
    tecnico: { id: "u1", nome: "Maria Técnica", papel: "TECNICO" },
    criadoEm: "2026-12-26T15:30:00.000Z",
    atualizadoEm: "2026-12-26T18:00:00.000Z",
    resolvidoEm: "2026-12-26T18:00:00.000Z",
  },
];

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

describe("login", () => {
  it("valida e-mail e senha sem chamar a API de login", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ erro: "Não autenticado." }, 401);
      throw new Error(`fetch inesperado: ${url}`);
    });
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(await screen.findByLabelText("E-mail"), "nao-e-email");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByText("Informe um e-mail válido.")).toBeInTheDocument();
    expect(screen.getByText("Informe a senha.")).toBeInTheDocument();
    const chamadasLogin = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/auth/login"),
    );
    expect(chamadasLogin).toHaveLength(0);
  });

  it("mostra o erro da API com credenciais erradas", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ erro: "Não autenticado." }, 401);
      if (url === "/api/auth/login")
        return respostaJson({ erro: "E-mail ou senha inválidos." }, 401);
      throw new Error(`fetch inesperado: ${url}`);
    });
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(await screen.findByLabelText("E-mail"), "maria@empresa.local");
    await user.type(screen.getByLabelText("Senha"), "senha-errada");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByText("E-mail ou senha inválidos.")).toBeInTheDocument();
  });

  it("entra com sucesso, mostra a lista e sai pelo botão Sair", async () => {
    let logado = false;
    mockFetch((url) => {
      if (url === "/api/auth/me")
        return logado
          ? respostaJson({ usuario })
          : respostaJson({ erro: "Não autenticado." }, 401);
      if (url === "/api/auth/login") {
        logado = true;
        return respostaJson({ usuario });
      }
      if (url === "/api/auth/logout") {
        logado = false;
        return new Response(null, { status: 204 });
      }
      if (url.startsWith("/api/tickets"))
        return respostaJson({ tickets: [], total: 0, pagina: 1, limite: 50, totalPaginas: 0 });
      throw new Error(`fetch inesperado: ${url}`);
    });
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(await screen.findByLabelText("E-mail"), "maria@empresa.local");
    await user.type(screen.getByLabelText("Senha"), "senha-certa");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("heading", { name: "Chamados" })).toBeInTheDocument();
    expect(screen.getByText(/Maria Técnica · Técnico/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sair" }));
    expect(await screen.findByRole("button", { name: "Entrar" })).toBeInTheDocument();
  });

  it("usuário já logado acessando /login vai para a lista", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ usuario });
      if (url.startsWith("/api/tickets"))
        return respostaJson({ tickets: [], total: 0, pagina: 1, limite: 50, totalPaginas: 0 });
      throw new Error(`fetch inesperado: ${url}`);
    });
    renderApp("/login");

    expect(await screen.findByRole("heading", { name: "Chamados" })).toBeInTheDocument();
  });
});

describe("lista de chamados", () => {
  it("guarda redireciona para /login sem sessão", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ erro: "Não autenticado." }, 401);
      throw new Error(`fetch inesperado: ${url}`);
    });
    renderApp("/");

    expect(await screen.findByLabelText("E-mail")).toBeInTheDocument();
    const chamadasTickets = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/tickets"),
    );
    expect(chamadasTickets).toHaveLength(0);
  });

  it("mostra os chamados e filtra por status", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ usuario });
      if (url.startsWith("/api/tickets")) {
        const status = new URL(url, "http://localhost").searchParams.get("status");
        const filtrados = status ? tickets.filter((t) => t.status === status) : tickets;
        return respostaJson({
          tickets: filtrados,
          total: filtrados.length,
          pagina: 1,
          limite: 50,
          totalPaginas: 1,
        });
      }
      throw new Error(`fetch inesperado: ${url}`);
    });
    const user = userEvent.setup();
    renderApp("/");

    expect(await screen.findByText("Impressora não imprime")).toBeInTheDocument();
    expect(screen.getByText("Senha do e-mail expirada")).toBeInTheDocument();
    // Nomes de solicitante/técnico na lista (nunca ids).
    expect(screen.getAllByText("João Solicitante")).toHaveLength(2);
    expect(screen.getByText("Maria Técnica")).toBeInTheDocument();
    expect(screen.getByText("Não atribuído")).toBeInTheDocument();
    // "Aberto" aparece no select do filtro e no selo do chamado.
    expect(screen.getAllByText("Aberto")).toHaveLength(2);
    expect(screen.getByText(/27\/12\/2026/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status"), "RESOLVIDO");

    expect(await screen.findByText("Senha do e-mail expirada")).toBeInTheDocument();
    expect(screen.queryByText("Impressora não imprime")).not.toBeInTheDocument();
  });

  it("mostra estado vazio quando não há chamados", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ usuario });
      if (url.startsWith("/api/tickets"))
        return respostaJson({ tickets: [], total: 0, pagina: 1, limite: 50, totalPaginas: 0 });
      throw new Error(`fetch inesperado: ${url}`);
    });
    renderApp("/");

    expect(await screen.findByText("Nenhum chamado por aqui ainda.")).toBeInTheDocument();
  });

  it("mostra erro com botão de tentar de novo", async () => {
    let tentativas = 0;
    mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ usuario });
      if (url.startsWith("/api/tickets")) {
        tentativas += 1;
        if (tentativas === 1) return respostaJson({ erro: "Falha interna." }, 500);
        return respostaJson({ tickets: [], total: 0, pagina: 1, limite: 50, totalPaginas: 0 });
      }
      throw new Error(`fetch inesperado: ${url}`);
    });
    const user = userEvent.setup();
    renderApp("/");

    expect(
      await screen.findByText(/Não foi possível carregar os chamados: Falha interna\./),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Nenhum chamado por aqui ainda.")).toBeInTheDocument();
  });
});
