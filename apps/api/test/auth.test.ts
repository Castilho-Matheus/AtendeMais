import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { COOKIE_NOME } from "../src/auth.js";
import { InMemoryUserRepository } from "../src/users.js";

const dados = {
  nome: "Maria Solicitante",
  email: "maria@exemplo.local",
  senha: "senha-forte-123",
};

function novoApp() {
  return buildApp({
    users: new InMemoryUserRepository(),
    jwtSecret: "segredo-de-teste-com-mais-de-16-chars",
  });
}

function cookieDaResposta(headers: Record<string, unknown>): string {
  const setCookie = headers["set-cookie"];
  const bruto = Array.isArray(setCookie) ? setCookie[0] : String(setCookie);
  return bruto.split(";")[0];
}

describe("auth", () => {
  let app: ReturnType<typeof novoApp>;

  afterEach(async () => {
    await app.close();
  });

  it("register cria solicitante, devolve 201 e cookie httpOnly", async () => {
    app = novoApp();
    const response = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: dados,
    });
    expect(response.statusCode).toBe(201);
    const corpo = response.json();
    expect(corpo.usuario.email).toBe(dados.email);
    expect(corpo.usuario.papel).toBe("SOLICITANTE");
    expect(corpo.usuario.senhaHash).toBeUndefined();
    expect(String(response.headers["set-cookie"])).toContain("HttpOnly");
    expect(String(response.headers["set-cookie"])).toContain(`${COOKIE_NOME}=`);
  });

  it("register com e-mail duplicado devolve 409", async () => {
    app = novoApp();
    await app.inject({ method: "POST", url: "/auth/register", payload: dados });
    const response = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: dados,
    });
    expect(response.statusCode).toBe(409);
  });

  it("register com dados inválidos devolve 400", async () => {
    app = novoApp();
    const response = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: { nome: "M", email: "nao-e-email", senha: "curta" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().detalhes.length).toBeGreaterThan(0);
  });

  it("login ok devolve usuário e cookie", async () => {
    app = novoApp();
    await app.inject({ method: "POST", url: "/auth/register", payload: dados });
    const response = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: dados.email, senha: dados.senha },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().usuario.email).toBe(dados.email);
    expect(String(response.headers["set-cookie"])).toContain(`${COOKIE_NOME}=`);
  });

  it("login com senha errada devolve 401 genérico", async () => {
    app = novoApp();
    await app.inject({ method: "POST", url: "/auth/register", payload: dados });
    const response = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: dados.email, senha: "senha-errada-123" },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json().erro).toBe("Credenciais inválidas");
  });

  it("login com e-mail inexistente devolve o mesmo 401 genérico", async () => {
    app = novoApp();
    const response = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: "ninguem@exemplo.local", senha: "qualquer-senha" },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json().erro).toBe("Credenciais inválidas");
  });

  it("/auth/me com cookie devolve o usuário logado", async () => {
    app = novoApp();
    const registro = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: dados,
    });
    const response = await app.inject({
      method: "GET",
      url: "/auth/me",
      headers: { cookie: cookieDaResposta(registro.headers) },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().usuario.email).toBe(dados.email);
  });

  it("/auth/me sem cookie devolve 401", async () => {
    app = novoApp();
    const response = await app.inject({ method: "GET", url: "/auth/me" });
    expect(response.statusCode).toBe(401);
  });

  it("logout limpa o cookie e devolve 204", async () => {
    app = novoApp();
    const registro = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: dados,
    });
    const response = await app.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { cookie: cookieDaResposta(registro.headers) },
    });
    expect(response.statusCode).toBe(204);
    expect(String(response.headers["set-cookie"])).toContain(`${COOKIE_NOME}=;`);
  });
});
