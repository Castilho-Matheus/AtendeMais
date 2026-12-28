import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import type { Comentario, EventoTicket, Ticket, Usuario } from "./api";

const tecnico: Usuario = {
  id: "u1",
  nome: "Maria Técnica",
  email: "maria@empresa.local",
  papel: "TECNICO",
  criadoEm: "2026-12-01T12:00:00.000Z",
};

const solicitante: Usuario = {
  id: "u2",
  nome: "João Solicitante",
  email: "joao@empresa.local",
  papel: "SOLICITANTE",
  criadoEm: "2026-12-01T12:00:00.000Z",
};

const ticket: Ticket = {
  id: "t1",
  titulo: "Impressora não imprime",
  descricao: "Trava na fila de impressão do segundo andar.",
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
};

const comentarios: Comentario[] = [
  {
    id: "c1",
    ticketId: "t1",
    autorId: "u2",
    autor: { nome: "João Solicitante", papel: "SOLICITANTE" },
    texto: "Acontece desde ontem à tarde.",
    criadoEm: "2026-12-27T16:00:00.000Z",
  },
];

const eventos: EventoTicket[] = [
  {
    id: "e1",
    ticketId: "t1",
    atorId: "u1",
    ator: { nome: "Maria Técnica", papel: "TECNICO" },
    campo: "prioridade",
    valorAntigo: "MEDIA",
    valorNovo: "ALTA",
    criadoEm: "2026-12-27T17:00:00.000Z",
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

function mockDetalhe(
  usuario: Usuario,
  extras?: (url: string, init?: RequestInit) => Response | undefined,
) {
  return mockFetch((url, init) => {
    const extra = extras?.(url, init);
    if (extra) return extra;
    if (url === "/api/auth/me") return respostaJson({ usuario });
    if (url === "/api/tickets/t1") return respostaJson({ ticket });
    if (url === "/api/tickets/t1/comments" && (!init || init.method === undefined))
      return respostaJson({ comentarios });
    if (url === "/api/tickets/t1/events") return respostaJson({ eventos });
    throw new Error(`fetch inesperado: ${url} ${init?.method ?? "GET"}`);
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("detalhe do chamado", () => {
  it("renderiza chamado, comentários e histórico", async () => {
    mockDetalhe(tecnico);
    renderApp("/chamados/t1");

    expect(
      await screen.findByRole("heading", { name: "Impressora não imprime" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Trava na fila de impressão/)).toBeInTheDocument();
    // Solicitante pelo nome (não id); técnico ainda não atribuído.
    expect(screen.getByText("João Solicitante")).toBeInTheDocument();
    expect(screen.getByText("Não atribuído")).toBeInTheDocument();
    expect(await screen.findByText("Acontece desde ontem à tarde.")).toBeInTheDocument();
    expect(screen.getByText(/João Solicitante · Solicitante/)).toBeInTheDocument();
    expect(await screen.findByText(/Prioridade: Média → Alta/)).toBeInTheDocument();
    expect(screen.getByText(/Maria Técnica · Técnico ·/)).toBeInTheDocument();
  });

  it("comentar envia, atualiza a lista e limpa o campo", async () => {
    let lista = [...comentarios];
    mockDetalhe(tecnico, (url, init) => {
      if (url === "/api/tickets/t1/comments" && init?.method === "POST") {
        const novo: Comentario = {
          id: "c2",
          ticketId: "t1",
          autorId: "u1",
          autor: { nome: "Maria Técnica", papel: "TECNICO" },
          texto: "Vou verificar a fila agora.",
          criadoEm: "2026-12-27T18:00:00.000Z",
        };
        lista = [...lista, novo];
        return respostaJson({ comentario: novo }, 201);
      }
      if (url === "/api/tickets/t1/comments") return respostaJson({ comentarios: lista });
      return undefined;
    });
    const user = userEvent.setup();
    renderApp("/chamados/t1");

    const campo = await screen.findByLabelText("Novo comentário");
    await user.type(campo, "Vou verificar a fila agora.");
    await user.click(screen.getByRole("button", { name: "Comentar" }));

    expect(await screen.findByText("Vou verificar a fila agora.")).toBeInTheDocument();
    expect(campo).toHaveValue("");
  });

  it("solicitante não vê controles; técnico vê e altera o status via PATCH", async () => {
    mockDetalhe(solicitante);
    const { unmount } = renderApp("/chamados/t1");

    expect(
      await screen.findByRole("heading", { name: "Impressora não imprime" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Status")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Prioridade")).not.toBeInTheDocument();
    unmount();

    let atual = { ...ticket };
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return respostaJson({ usuario: tecnico });
      if (url === "/api/tickets/t1" && init?.method === "PATCH") {
        const dados = JSON.parse(String(init.body)) as Partial<Ticket>;
        atual = { ...atual, ...dados };
        return respostaJson({ ticket: atual });
      }
      if (url === "/api/tickets/t1") return respostaJson({ ticket: atual });
      if (url === "/api/tickets/t1/comments") return respostaJson({ comentarios });
      if (url === "/api/tickets/t1/events") return respostaJson({ eventos });
      throw new Error(`fetch inesperado: ${url} ${init?.method ?? "GET"}`);
    });
    const user = userEvent.setup();
    renderApp("/chamados/t1");

    const selectStatus = await screen.findByLabelText("Status");
    await user.selectOptions(selectStatus, "EM_ATENDIMENTO");

    // "Em atendimento" aparece na opção do select e no selo de status.
    await vi.waitFor(() =>
      expect(screen.getAllByText("Em atendimento")).toHaveLength(2),
    );
    const patches = fetchMock.mock.calls.filter(
      ([, init]) => init?.method === "PATCH",
    );
    expect(patches).toHaveLength(1);
    expect(JSON.parse(String(patches[0][1]?.body))).toEqual({
      status: "EM_ATENDIMENTO",
    });
  });

  it("404 mostra chamado não encontrado", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ usuario: solicitante });
      if (url === "/api/tickets/alheio")
        return respostaJson({ erro: "Chamado não encontrado" }, 404);
      throw new Error(`fetch inesperado: ${url}`);
    });
    renderApp("/chamados/alheio");

    expect(await screen.findByText("Chamado não encontrado.")).toBeInTheDocument();
  });
});

describe("abertura de chamado", () => {
  it("valida sem chamar a API", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return respostaJson({ usuario: solicitante });
      throw new Error(`fetch inesperado: ${url}`);
    });
    const user = userEvent.setup();
    renderApp("/chamados/novo");

    await user.click(await screen.findByRole("button", { name: "Abrir chamado" }));

    expect(
      await screen.findByText("O título deve ter pelo menos 3 caracteres."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("A descrição deve ter pelo menos 10 caracteres."),
    ).toBeInTheDocument();
    expect(screen.getByText("Informe a categoria.")).toBeInTheDocument();
    const posts = fetchMock.mock.calls.filter(
      ([url, init]) => String(url) === "/api/tickets" && init?.method === "POST",
    );
    expect(posts).toHaveLength(0);
  });

  it("cria e navega para o detalhe", async () => {
    const criado: Ticket = { ...ticket, id: "t9", titulo: "Wi-Fi caiu na sala 3" };
    mockFetch((url, init) => {
      if (url === "/api/auth/me") return respostaJson({ usuario: solicitante });
      if (url === "/api/tickets" && init?.method === "POST")
        return respostaJson({ ticket: criado }, 201);
      if (url === "/api/tickets/t9") return respostaJson({ ticket: criado });
      if (url === "/api/tickets/t9/comments") return respostaJson({ comentarios: [] });
      if (url === "/api/tickets/t9/events") return respostaJson({ eventos: [] });
      throw new Error(`fetch inesperado: ${url} ${init?.method ?? "GET"}`);
    });
    const user = userEvent.setup();
    renderApp("/chamados/novo");

    await user.type(await screen.findByLabelText("Título"), "Wi-Fi caiu na sala 3");
    await user.type(
      screen.getByLabelText("Descrição"),
      "Nenhum aparelho conecta desde cedo.",
    );
    await user.type(screen.getByLabelText("Categoria"), "Rede");
    await user.click(screen.getByRole("button", { name: "Abrir chamado" }));

    expect(
      await screen.findByRole("heading", { name: "Wi-Fi caiu na sala 3" }),
    ).toBeInTheDocument();
  });

  it("erro da API é exibido sem perder o preenchido", async () => {
    mockFetch((url, init) => {
      if (url === "/api/auth/me") return respostaJson({ usuario: solicitante });
      if (url === "/api/tickets" && init?.method === "POST")
        return respostaJson({ erro: "Falha interna." }, 500);
      throw new Error(`fetch inesperado: ${url} ${init?.method ?? "GET"}`);
    });
    const user = userEvent.setup();
    renderApp("/chamados/novo");

    await user.type(await screen.findByLabelText("Título"), "Wi-Fi caiu na sala 3");
    await user.type(
      screen.getByLabelText("Descrição"),
      "Nenhum aparelho conecta desde cedo.",
    );
    await user.type(screen.getByLabelText("Categoria"), "Rede");
    await user.click(screen.getByRole("button", { name: "Abrir chamado" }));

    expect(await screen.findByText("Falha interna.")).toBeInTheDocument();
    expect(screen.getByLabelText("Título")).toHaveValue("Wi-Fi caiu na sala 3");
  });
});
