import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

/**
 * Serve o build do front (Vite) a partir da própria API, para o deploy
 * público ser um serviço só: mesma origem, cookie httpOnly sameSite=lax
 * sem CORS e sem um segundo cold start.
 *
 * Registra um handler de fallback (not-found) que:
 * - serve o arquivo estático quando ele existe dentro de `webDist`
 *   (com guarda contra path traversal);
 * - para navegação do navegador (GET com Accept: text/html) em rota
 *   desconhecida, devolve o index.html — é o fallback de SPA que faz
 *   deep links como /chamados/:id e /dashboard funcionarem;
 * - para o resto (chamadas de API), devolve 404 em JSON no formato
 *   { erro } usado pelo restante da API.
 */
export function registerStatic(app: FastifyInstance, webDist: string) {
  const raiz = path.resolve(webDist);
  const indexHtml = path.join(raiz, "index.html");

  const servirIndex = async (reply: {
    header: (nome: string, valor: string) => typeof reply;
    send: (corpo: Buffer) => unknown;
  }) =>
    reply
      .header("content-type", MIME[".html"] as string)
      .header("cache-control", "no-cache")
      .send(await readFile(indexHtml));

  // Colisão real: /dashboard é página do front E rota da API
  // (GET /dashboard agrega). O front chama a API como /api/dashboard,
  // então navegação de navegador (Accept: text/html) em /dashboard é
  // sempre a página; a chamada de API nunca pede text/html.
  app.addHook("onRequest", async (request, reply) => {
    const caminho = request.url.split("?")[0];
    const accept = request.headers.accept ?? "";
    if (
      request.method === "GET" &&
      caminho === "/dashboard" &&
      accept.includes("text/html")
    ) {
      await servirIndex(reply);
    }
  });

  app.setNotFoundHandler(async (request, reply) => {
    const naoEncontrado = () =>
      reply.status(404).send({ erro: "Rota não encontrada" });

    if (request.method !== "GET" && request.method !== "HEAD") {
      return naoEncontrado();
    }

    const caminho = decodeURIComponent(request.url.split("?")[0] ?? "/");
    // A raiz é sempre o index.html, mesmo sem Accept de navegador
    // (healthcheck de plataforma, curl, preview de link).
    if (caminho === "/") return servirIndex(reply);
    const arquivo = path.resolve(raiz, `.${caminho}`);

    // Fora da raiz do build (../) nunca é servido.
    if (arquivo !== raiz && !arquivo.startsWith(raiz + path.sep)) {
      return naoEncontrado();
    }

    const info = await stat(arquivo).catch(() => null);
    if (info?.isFile()) {
      const tipo = MIME[path.extname(arquivo).toLowerCase()];
      if (!tipo) return naoEncontrado();
      // Assets do Vite têm hash no nome: cache longo e imutável. O
      // index.html nunca é cacheado, para deploy novo aparecer na hora.
      const cache =
        arquivo === indexHtml
          ? "no-cache"
          : "public, max-age=31536000, immutable";
      return reply
        .header("content-type", tipo)
        .header("cache-control", cache)
        .send(await readFile(arquivo));
    }

    // Fallback de SPA só para navegação de verdade; fetch da API
    // (Accept: */* ou application/json) em rota errada continua 404.
    const accept = request.headers.accept ?? "";
    if (accept.includes("text/html")) {
      return servirIndex(reply);
    }

    return naoEncontrado();
  });
}
