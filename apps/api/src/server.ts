import { buildApp } from "./app.js";
import { z } from "zod";

const env = z
  .object({ API_PORT: z.coerce.number().int().positive().default(3333) })
  .parse(process.env);

const app = buildApp();

try {
  await app.listen({ port: env.API_PORT, host: "0.0.0.0" });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
