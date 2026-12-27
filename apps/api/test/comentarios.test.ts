import { hash } from "@node-rs/argon2";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { InMemoryHistoricoRepository } from "../src/comentarios.js";
import { InMemoryTicketRepository } from "../src/tickets.js";
import { InMemoryUserRepository, type Papel, type User } from "../src/users.js";

const SENHA = "senha-forte-123";

let app: ReturnType<typeof buildApp>;
let users: InMemoryUserRepository;
let tickets: InMemoryTicketRepository;
let historico: InMemoryHistoricoRepository;

beforeEach(() => {
  users = new InMemoryUserRepository();
  tickets = new InMemoryTicketRepository();
  historico = new InMemoryHistoricoRepository();
  app = buildApp({
    users,
    tickets,
    historico,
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

async function abrirChamado(cookie: string): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/tickets",
    headers: { cookie },
    payload: {
      titulo: "Computador não liga",
      descricao: "O computador da sala não liga desde hoje cedo.",
      categoria: "hardware",
      prioridade: "ALTA",
    },
  });
  return response.json().ticket.id;
}

function comentar(cookie: string, ticketId: string, texto: string) {
  return app.inject({
    method: "POST",
    url: `/tickets/${ticketId}/comments`,
    headers: { cookie },
    payload: { texto },
  });
}

describe("comentários", () => {
  it("comentar no próprio chamado devolve 201 com autor = logado", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const id = await abrirChamado(ana.cookie);
    const response = await comentar(ana.cookie, id, "  Alguma novidade?  ");
    expect(response.statusCode).toBe(201);
    const { comentario } = response.json();
    expect(comentario.ticketId).toBe(id);
    expect(comentario.autorId).toBe(ana.usuario.id);
    expect(comentario.autor).toEqual({
      nome: ana.usuario.nome,
      papel: "SOLICITANTE",
    });
    // Texto gravado já sem os espaços das pontas (trim do zod).
    expect(comentario.texto).toBe("Alguma novidade?");
  });

  it("técnico comenta em chamado de qualquer solicitante", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const id = await abrirChamado(ana.cookie);
    const response = await comentar(tecnico.cookie, id, "Estou verificando.");
    expect(response.statusCode).toBe(201);
    expect(response.json().comentario.autor.papel).toBe("TECNICO");
  });

  it("solicitante comentando/listando chamado alheio devolve 404", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const bia = await logarComo("bia@exemplo.local", "SOLICITANTE");
    const id = await abrirChamado(ana.cookie);

    const post = await comentar(bia.cookie, id, "Posso ajudar?");
    expect(post.statusCode).toBe(404);

    const lista = await app.inject({
      method: "GET",
      url: `/tickets/${id}/comments`,
      headers: { cookie: bia.cookie },
    });
    expect(lista.statusCode).toBe(404);

    const inexistente = await comentar(ana.cookie, "nao-existe", "Oi?");
    expect(inexistente.statusCode).toBe(404);
  });

  it("sem cookie devolve 401 em comentários e histórico", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const id = await abrirChamado(ana.cookie);
    for (const [method, url] of [
      ["POST", `/tickets/${id}/comments`],
      ["GET", `/tickets/${id}/comments`],
      ["GET", `/tickets/${id}/events`],
    ] as const) {
      const response = await app.inject({
        method,
        url,
        payload: { texto: "Oi" },
      });
      expect(response.statusCode).toBe(401);
    }
  });

  it("texto vazio, só espaços ou longo demais devolve 400 com detalhes", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const id = await abrirChamado(ana.cookie);
    for (const texto of ["", "   ", "x".repeat(2001)]) {
      const response = await comentar(ana.cookie, id, texto);
      expect(response.statusCode).toBe(400);
      expect(response.json().detalhes[0].campo).toBe("texto");
    }
  });

  it("lista comentários do mais antigo para o mais novo", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const id = await abrirChamado(ana.cookie);
    await comentar(ana.cookie, id, "Primeiro");
    await comentar(tecnico.cookie, id, "Segundo");
    await comentar(ana.cookie, id, "Terceiro");

    const lista = await app.inject({
      method: "GET",
      url: `/tickets/${id}/comments`,
      headers: { cookie: ana.cookie },
    });
    expect(lista.statusCode).toBe(200);
    const { comentarios } = lista.json();
    expect(comentarios.map((c: { texto: string }) => c.texto)).toEqual([
      "Primeiro",
      "Segundo",
      "Terceiro",
    ]);
    expect(comentarios[1].autorId).toBe(tecnico.usuario.id);
    expect(comentarios[1].autor.papel).toBe("TECNICO");
  });
});

describe("histórico de alterações", () => {
  it("PATCH registra evento por campo alterado, com antigo e novo", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const id = await abrirChamado(ana.cookie);

    const patch = await app.inject({
      method: "PATCH",
      url: `/tickets/${id}`,
      headers: { cookie: tecnico.cookie },
      payload: { status: "EM_ATENDIMENTO", tecnicoId: tecnico.usuario.id },
    });
    expect(patch.statusCode).toBe(200);

    const historicoRes = await app.inject({
      method: "GET",
      url: `/tickets/${id}/events`,
      headers: { cookie: ana.cookie },
    });
    expect(historicoRes.statusCode).toBe(200);
    const { eventos } = historicoRes.json();
    expect(eventos).toHaveLength(2);
    const porCampo = Object.fromEntries(
      eventos.map((e: { campo: string }) => [e.campo, e]),
    );
    expect(porCampo.status.valorAntigo).toBe("ABERTO");
    expect(porCampo.status.valorNovo).toBe("EM_ATENDIMENTO");
    expect(porCampo.tecnicoId.valorAntigo).toBeNull();
    expect(porCampo.tecnicoId.valorNovo).toBe(tecnico.usuario.id);
    for (const evento of eventos) {
      expect(evento.ticketId).toBe(id);
      expect(evento.atorId).toBe(tecnico.usuario.id);
      expect(evento.ator.papel).toBe("TECNICO");
    }
  });

  it("campo enviado com o mesmo valor não gera evento", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const id = await abrirChamado(ana.cookie); // nasce ABERTO, prioridade ALTA

    await app.inject({
      method: "PATCH",
      url: `/tickets/${id}`,
      headers: { cookie: tecnico.cookie },
      // status igual ao atual; só a prioridade muda de verdade.
      payload: { status: "ABERTO", prioridade: "BAIXA" },
    });
    // PATCH sem nenhuma mudança efetiva também não gera evento.
    await app.inject({
      method: "PATCH",
      url: `/tickets/${id}`,
      headers: { cookie: tecnico.cookie },
      payload: { prioridade: "BAIXA", tecnicoId: null },
    });

    const { eventos } = (
      await app.inject({
        method: "GET",
        url: `/tickets/${id}/events`,
        headers: { cookie: tecnico.cookie },
      })
    ).json();
    expect(eventos).toHaveLength(1);
    expect(eventos[0].campo).toBe("prioridade");
    expect(eventos[0].valorAntigo).toBe("ALTA");
    expect(eventos[0].valorNovo).toBe("BAIXA");
  });

  it("desatribuir técnico registra tecnicoId de id para null", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const id = await abrirChamado(ana.cookie);
    await app.inject({
      method: "PATCH",
      url: `/tickets/${id}`,
      headers: { cookie: tecnico.cookie },
      payload: { tecnicoId: tecnico.usuario.id },
    });
    await app.inject({
      method: "PATCH",
      url: `/tickets/${id}`,
      headers: { cookie: tecnico.cookie },
      payload: { tecnicoId: null },
    });

    const { eventos } = (
      await app.inject({
        method: "GET",
        url: `/tickets/${id}/events`,
        headers: { cookie: ana.cookie },
      })
    ).json();
    expect(eventos).toHaveLength(2);
    expect(eventos[1].campo).toBe("tecnicoId");
    expect(eventos[1].valorAntigo).toBe(tecnico.usuario.id);
    expect(eventos[1].valorNovo).toBeNull();
  });

  it("histórico de chamado alheio devolve 404 para solicitante", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const bia = await logarComo("bia@exemplo.local", "SOLICITANTE");
    const id = await abrirChamado(ana.cookie);
    const response = await app.inject({
      method: "GET",
      url: `/tickets/${id}/events`,
      headers: { cookie: bia.cookie },
    });
    expect(response.statusCode).toBe(404);
  });
});
