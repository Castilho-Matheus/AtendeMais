import { z } from "zod";

/**
 * Segredo usado SOMENTE fora de produção, quando JWT_SECRET não está
 * definido (desenvolvimento local e testes). Em produção a API se
 * recusa a subir sem um JWT_SECRET real — ver parseEnv.
 */
export const JWT_SECRET_DEV =
  "segredo-apenas-para-dev-e-testes-nao-usar-em-producao";

const JWT_SECRET_MIN_PRODUCAO = 32;

const envSchema = z.object({
  NODE_ENV: z.string().optional(),
  // PORT é a porta injetada pela plataforma (Render/Railway); API_PORT é
  // o nome histórico local/compose. PORT tem precedência: se a
  // plataforma injetou, é nela que ela espera o serviço escutando.
  PORT: z.coerce.number().int().positive().optional(),
  API_PORT: z.coerce.number().int().positive().optional(),
  JWT_SECRET: z.string().optional(),
  // "true"/"1" roda o seed de demonstração na subida do container
  // (idempotente). Qualquer outro valor — ou ausência — não roda.
  SEED_DEMO: z.string().optional(),
  // Diretório do build do front (apps/web/dist) para a API servir o
  // site no mesmo processo/origem. Sem isso, a API serve só JSON.
  WEB_DIST: z.string().optional(),
});

export interface Env {
  nodeEnv: string;
  producao: boolean;
  port: number;
  jwtSecret: string;
  /** true quando caiu no segredo de desenvolvimento (só fora de produção). */
  jwtSecretDev: boolean;
  seedDemo: boolean;
  webDist?: string;
}

/**
 * Lê e valida o ambiente. Em produção (NODE_ENV=production) falha alto
 * — lança erro antes de qualquer listen — se JWT_SECRET estiver
 * ausente, curto demais ou igual ao segredo de desenvolvimento: numa
 * demo pública, subir com segredo conhecido permitiria forjar um JWT
 * de ADMIN.
 */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.parse(source);
  const nodeEnv = parsed.NODE_ENV ?? "development";
  const producao = nodeEnv === "production";

  const jwtSecret = parsed.JWT_SECRET?.trim() ? parsed.JWT_SECRET : undefined;
  if (producao) {
    if (!jwtSecret) {
      throw new Error(
        "JWT_SECRET é obrigatório em produção (NODE_ENV=production). " +
          "Defina um segredo aleatório de pelo menos " +
          `${JWT_SECRET_MIN_PRODUCAO} caracteres no ambiente da plataforma.`,
      );
    }
    if (jwtSecret === JWT_SECRET_DEV) {
      throw new Error(
        "JWT_SECRET em produção não pode ser o segredo de desenvolvimento. " +
          "Gere um segredo aleatório novo e defina-o no ambiente da plataforma.",
      );
    }
    if (jwtSecret.length < JWT_SECRET_MIN_PRODUCAO) {
      throw new Error(
        `JWT_SECRET em produção deve ter pelo menos ${JWT_SECRET_MIN_PRODUCAO} ` +
          `caracteres (recebido: ${jwtSecret.length}).`,
      );
    }
  }

  return {
    nodeEnv,
    producao,
    port: parsed.PORT ?? parsed.API_PORT ?? 3333,
    jwtSecret: jwtSecret ?? JWT_SECRET_DEV,
    jwtSecretDev: !jwtSecret,
    seedDemo: parsed.SEED_DEMO === "true" || parsed.SEED_DEMO === "1",
    webDist: parsed.WEB_DIST?.trim() ? parsed.WEB_DIST : undefined,
  };
}
