import { hash } from "@node-rs/argon2";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { InMemoryTicketRepository } from "../src/tickets.js";
import { InMemoryUserRepository, type Papel, type User } from "../src/users.js";

const SENHA = "senha-forte-123";

let app: ReturnType<typeof buildApp>;
let users: InMemoryUserRepository;
let tickets: InMemoryTicketRepository;

beforeEach(() => {
  users = new InMemoryUserRepository();
  tickets = new InMemoryTicketRepository();
  app = buildApp({
    users,
    tickets,
    jwtSecret: "segredo-de-teste-com-mais-de-16-chars",
  });
});

afterEach(async () => {
  await app.close();
});

/** Cria usuário direto no repositório e devolve o cookie de login dele. */
async function logarComo(
  email: string,
  papel: Papel,
): Promise<{ usuario: User; cookie: string }> {
  const usuario = await users.criar({
    nome: email,
    email,
    senhaHash: await hash(SENHA),
    papel,
  });
  const login = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { email, senha: SENHA },
  });
  const setCookie = login.headers["set-cookie"];
  const bruto = Array.isArray(setCookie) ? setCookie[0] : String(setCookie);
  return { usuario, cookie: bruto.split(";")[0] };
}

async function abrirChamado(cookie: string, titulo = "Computador não liga") {
  const response = await app.inject({
    method: "POST",
    url: "/tickets",
    headers: { cookie },
    payload: {
      titulo,
      descricao: "O computador da sala não liga desde hoje cedo.",
      categoria: "hardware",
      prioridade: "ALTA",
    },
  });
  return response;
}

describe("tickets", () => {
  it("sem cookie devolve 401 em todas as rotas", async () => {
    for (const [method, url] of [
      ["POST", "/tickets"],
      ["GET", "/tickets"],
      ["GET", "/tickets/qualquer"],
      ["PATCH", "/tickets/qualquer"],
    ] as const) {
      const response = await app.inject({ method, url, payload: {} });
      expect(response.statusCode).toBe(401);
    }
  });

  it("abrir chamado logado devolve 201, ABERTO e solicitante = logado", async () => {
    const { usuario, cookie } = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const response = await abrirChamado(cookie);
    expect(response.statusCode).toBe(201);
    const { ticket } = response.json();
    expect(ticket.status).toBe("ABERTO");
    expect(ticket.solicitanteId).toBe(usuario.id);
    expect(ticket.solicitante).toEqual({
      id: usuario.id,
      nome: usuario.nome,
      papel: "SOLICITANTE",
    });
    expect(ticket.tecnicoId).toBeNull();
    expect(ticket.tecnico).toBeNull();
    expect(ticket.resolvidoEm).toBeNull();
  });

  it("abrir com dados inválidos devolve 400", async () => {
    const { cookie } = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const response = await app.inject({
      method: "POST",
      url: "/tickets",
      headers: { cookie },
      payload: { titulo: "x", descricao: "curta", categoria: "" },
    });
    expect(response.statusCode).toBe(400);
  });

  it("solicitante lista só os próprios; técnico e admin veem todos", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const bia = await logarComo("bia@exemplo.local", "SOLICITANTE");
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const admin = await logarComo("adm@exemplo.local", "ADMIN");
    await abrirChamado(ana.cookie, "Chamado da Ana");
    await abrirChamado(bia.cookie, "Chamado da Bia");

    const listaAna = await app.inject({
      method: "GET",
      url: "/tickets",
      headers: { cookie: ana.cookie },
    });
    expect(listaAna.json().total).toBe(1);
    expect(listaAna.json().tickets[0].titulo).toBe("Chamado da Ana");
    expect(listaAna.json().tickets[0].solicitante).toEqual({
      id: ana.usuario.id,
      nome: ana.usuario.nome,
      papel: "SOLICITANTE",
    });
    expect(listaAna.json().tickets[0].tecnico).toBeNull();

    for (const { cookie } of [tecnico, admin]) {
      const lista = await app.inject({
        method: "GET",
        url: "/tickets",
        headers: { cookie },
      });
      expect(lista.json().total).toBe(2);
    }
  });

  it("filtros por status/prioridade/busca e paginação", async () => {
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    await abrirChamado(ana.cookie, "Impressora quebrada");
    await abrirChamado(ana.cookie, "Rede lenta no laboratório");
    const terceiro = await abrirChamado(ana.cookie, "Impressora sem tinta");
    await app.inject({
      method: "PATCH",
      url: `/tickets/${terceiro.json().ticket.id}`,
      headers: { cookie: tecnico.cookie },
      payload: { status: "RESOLVIDO", prioridade: "BAIXA" },
    });

    const porStatus = await app.inject({
      method: "GET",
      url: "/tickets?status=RESOLVIDO",
      headers: { cookie: tecnico.cookie },
    });
    expect(porStatus.json().total).toBe(1);

    const porPrioridade = await app.inject({
      method: "GET",
      url: "/tickets?prioridade=ALTA",
      headers: { cookie: tecnico.cookie },
    });
    expect(porPrioridade.json().total).toBe(2);

    const porBusca = await app.inject({
      method: "GET",
      url: "/tickets?busca=impressora",
      headers: { cookie: tecnico.cookie },
    });
    expect(porBusca.json().total).toBe(2);

    const pagina2 = await app.inject({
      method: "GET",
      url: "/tickets?limite=2&pagina=2",
      headers: { cookie: tecnico.cookie },
    });
    expect(pagina2.json().total).toBe(3);
    expect(pagina2.json().tickets).toHaveLength(1);
    expect(pagina2.json().totalPaginas).toBe(2);
  });

  it("detalhe de chamado alheio devolve 404 para solicitante", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const bia = await logarComo("bia@exemplo.local", "SOLICITANTE");
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const criado = await abrirChamado(ana.cookie);
    const id = criado.json().ticket.id;

    const alheio = await app.inject({
      method: "GET",
      url: `/tickets/${id}`,
      headers: { cookie: bia.cookie },
    });
    expect(alheio.statusCode).toBe(404);

    const proprio = await app.inject({
      method: "GET",
      url: `/tickets/${id}`,
      headers: { cookie: ana.cookie },
    });
    expect(proprio.statusCode).toBe(200);

    const doTecnico = await app.inject({
      method: "GET",
      url: `/tickets/${id}`,
      headers: { cookie: tecnico.cookie },
    });
    expect(doTecnico.statusCode).toBe(200);
    expect(doTecnico.json().ticket.solicitante.nome).toBe(ana.usuario.nome);
    expect(doTecnico.json().ticket.tecnico).toBeNull();
  });

  it("PATCH por solicitante devolve 403, mesmo no próprio chamado", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const criado = await abrirChamado(ana.cookie);
    const response = await app.inject({
      method: "PATCH",
      url: `/tickets/${criado.json().ticket.id}`,
      headers: { cookie: ana.cookie },
      payload: { status: "RESOLVIDO" },
    });
    expect(response.statusCode).toBe(403);
  });

  it("resolver preenche resolvidoEm e reabrir limpa", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const criado = await abrirChamado(ana.cookie);
    const id = criado.json().ticket.id;

    const resolvido = await app.inject({
      method: "PATCH",
      url: `/tickets/${id}`,
      headers: { cookie: tecnico.cookie },
      payload: { status: "RESOLVIDO", tecnicoId: tecnico.usuario.id },
    });
    expect(resolvido.statusCode).toBe(200);
    expect(resolvido.json().ticket.resolvidoEm).not.toBeNull();
    expect(resolvido.json().ticket.tecnicoId).toBe(tecnico.usuario.id);
    expect(resolvido.json().ticket.tecnico).toEqual({
      id: tecnico.usuario.id,
      nome: tecnico.usuario.nome,
      papel: "TECNICO",
    });
    expect(resolvido.json().ticket.solicitante.nome).toBe(ana.usuario.nome);

    const reaberto = await app.inject({
      method: "PATCH",
      url: `/tickets/${id}`,
      headers: { cookie: tecnico.cookie },
      payload: { status: "EM_ATENDIMENTO" },
    });
    expect(reaberto.json().ticket.status).toBe("EM_ATENDIMENTO");
    expect(reaberto.json().ticket.resolvidoEm).toBeNull();
  });

  it("PATCH com tecnicoId de solicitante ou inexistente devolve 400", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const criado = await abrirChamado(ana.cookie);
    const id = criado.json().ticket.id;

    for (const tecnicoId of [ana.usuario.id, "nao-existe"]) {
      const response = await app.inject({
        method: "PATCH",
        url: `/tickets/${id}`,
        headers: { cookie: tecnico.cookie },
        payload: { tecnicoId },
      });
      expect(response.statusCode).toBe(400);
    }
  });

  it("PATCH em chamado inexistente devolve 404 e corpo vazio devolve 400", async () => {
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const inexistente = await app.inject({
      method: "PATCH",
      url: "/tickets/nao-existe",
      headers: { cookie: tecnico.cookie },
      payload: { status: "RESOLVIDO" },
    });
    expect(inexistente.statusCode).toBe(404);

    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const criado = await abrirChamado(ana.cookie);
    const vazio = await app.inject({
      method: "PATCH",
      url: `/tickets/${criado.json().ticket.id}`,
      headers: { cookie: tecnico.cookie },
      payload: {},
    });
    expect(vazio.statusCode).toBe(400);
  });
});
