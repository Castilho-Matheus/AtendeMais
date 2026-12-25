import Fastify from "fastify";
import { z } from "zod";

const healthResponse = z.object({
  status: z.literal("ok"),
  service: z.literal("atende-mais-api"),
});

export function buildApp() {
  const app = Fastify({ logger: true });

  app.get("/health", async () => {
    return healthResponse.parse({ status: "ok", service: "atende-mais-api" });
  });

  return app;
}
