import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { JWT_SECRET_DEV, parseEnv } from "../src/env.js";

describe("parseEnv — porta", () => {
  it("PORT da plataforma tem precedência sobre API_PORT", () => {
    expect(parseEnv({ PORT: "10000", API_PORT: "3333" }).port).toBe(10000);
  });

  it("sem PORT usa API_PORT; sem nenhuma, 3333", () => {
    expect(parseEnv({ API_PORT: "4444" }).port).toBe(4444);
    expect(parseEnv({}).port).toBe(3333);
  });
});

describe("parseEnv — JWT_SECRET em produção", () => {
  const prod = { NODE_ENV: "production" };

  it("sem JWT_SECRET, falha alto", () => {
    expect(() => parseEnv({ ...prod })).toThrow(/JWT_SECRET é obrigatório/);
  });

  it("com o segredo de desenvolvimento, falha alto", () => {
    expect(() =>
      parseEnv({ ...prod, JWT_SECRET: JWT_SECRET_DEV }),
    ).toThrow(/não pode ser o segredo de desenvolvimento/);
  });

  it("com segredo curto, falha alto", () => {
    expect(() => parseEnv({ ...prod, JWT_SECRET: "curto" })).toThrow(
      /pelo menos 32 caracteres/,
    );
  });

  it("com segredo real, aceita e marca produção", () => {
    const env = parseEnv({ ...prod, JWT_SECRET: "x".repeat(48) });
    expect(env.producao).toBe(true);
    expect(env.jwtSecretDev).toBe(false);
  });

  it("fora de produção, sem JWT_SECRET cai no segredo de dev sinalizado", () => {
    const env = parseEnv({});
    expect(env.producao).toBe(false);
    expect(env.jwtSecret).toBe(JWT_SECRET_DEV);
    expect(env.jwtSecretDev).toBe(true);
  });
});

describe("parseEnv — SEED_DEMO", () => {
  it("só liga com true/1", () => {
    expect(parseEnv({ SEED_DEMO: "true" }).seedDemo).toBe(true);
    expect(parseEnv({ SEED_DEMO: "1" }).seedDemo).toBe(true);
    expect(parseEnv({ SEED_DEMO: "false" }).seedDemo).toBe(false);
    expect(parseEnv({}).seedDemo).toBe(false);
  });
});

describe("deploy de um serviço só — estático + /api", () => {
  let webDist: string;
  let app: ReturnType<typeof buildApp>;

  beforeEach(async () => {
    webDist = await mkdtemp(path.join(tmpdir(), "atende-web-"));
    await mkdir(path.join(webDist, "assets"));
    await writeFile(
      path.join(webDist, "index.html"),
      "<!doctype html><title>Atende+</title>",
    );
    await writeFile(path.join(webDist, "assets", "app-abc123.js"), "console.log(1)");
    app = buildApp({ webDist });
  });

  afterEach(async () => {
    await app.close();
    await rm(webDist, { recursive: true, force: true });
  });

  it("GET / serve o index.html sem cache", async () => {
    const res = await app.inject({ method: "GET", url: "/" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.headers["cache-control"]).toBe("no-cache");
    expect(res.body).toContain("Atende+");
  });

  it("asset com hash é servido com cache imutável", async () => {
    const res = await app.inject({ method: "GET", url: "/assets/app-abc123.js" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/javascript");
    expect(res.headers["cache-control"]).toContain("immutable");
  });

  it("deep link da SPA (/dashboard, /chamados/:id) cai no index.html", async () => {
    for (const url of ["/dashboard", "/chamados/seed-ticket-impressora", "/login"]) {
      const res = await app.inject({
        method: "GET",
        url,
        headers: { accept: "text/html,application/xhtml+xml" },
      });
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain("Atende+");
    }
  });

  it("/api/dashboard continua sendo a API (401 sem cookie), não a SPA", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dashboard",
      headers: { accept: "application/json" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("/api/health e /health respondem o healthcheck", async () => {
    for (const url of ["/health", "/api/health"]) {
      const res = await app.inject({ method: "GET", url });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ status: "ok", service: "atende-mais-api" });
    }
  });

  it("rota de API desconhecida continua 404 JSON, sem cair na SPA", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/nao-existe",
      headers: { accept: "application/json" },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ erro: "Rota não encontrada" });
  });

  it("path traversal não escapa do diretório do build", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/assets/../../package.json",
      headers: { accept: "application/json" },
    });
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain("atende-mais");
  });
});

describe("cookie de sessão em produção", () => {
  const nodeEnvOriginal = process.env.NODE_ENV;

  afterEach(() => {
    if (nodeEnvOriginal === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = nodeEnvOriginal;
  });

  it("sai Secure + HttpOnly + SameSite=Lax com NODE_ENV=production", async () => {
    process.env.NODE_ENV = "production";
    const app = buildApp({ jwtSecret: "x".repeat(48) });
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: {
        nome: "Pessoa Demo",
        email: "pessoa@atende.local",
        senha: "senha-demo-123",
      },
    });
    expect(res.statusCode).toBe(201);
    const cookie = String(res.headers["set-cookie"]);
    expect(cookie).toContain("atende_token=");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    await app.close();
  });
});
