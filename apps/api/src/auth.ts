import cookie from "@fastify/cookie";
import { hash, verify } from "@node-rs/argon2";
import type { FastifyInstance, FastifyReply } from "fastify";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { EmailDuplicadoError, type User, type UserRepository } from "./users.js";

export const COOKIE_NOME = "atende_token";
const TOKEN_TTL_SEGUNDOS = 7 * 24 * 60 * 60; // 7 dias

const registerBody = z.object({
  nome: z.string().trim().min(2, "nome deve ter pelo menos 2 caracteres"),
  email: z.string().trim().toLowerCase().email("e-mail inválido"),
  senha: z.string().min(8, "senha deve ter pelo menos 8 caracteres"),
});

const loginBody = z.object({
  email: z.string().trim().toLowerCase().email("e-mail inválido"),
  senha: z.string().min(1, "senha é obrigatória"),
});

function usuarioPublico(usuario: User) {
  return {
    id: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    papel: usuario.papel,
    criadoEm: usuario.criadoEm.toISOString(),
  };
}


/**
 * Resolve o usuário logado a partir do cookie JWT, ou null se o cookie
 * estiver ausente/inválido ou o usuário não existir mais. Usado pelo
 * /auth/me e pelas rotas autenticadas (ex.: /tickets).
 */
export async function usuarioAutenticado(
  cookies: Record<string, string | undefined>,
  users: UserRepository,
  jwtSecret: string,
): Promise<User | null> {
  const token = cookies[COOKIE_NOME];
  if (!token) return null;
  let userId: string | undefined;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(jwtSecret));
    userId = payload.sub;
  } catch {
    return null;
  }
  return userId ? users.buscarPorId(userId) : null;
}

export interface AuthOptions {
  users: UserRepository;
  jwtSecret: string;
}

export function registerAuthRoutes(
  app: FastifyInstance,
  { users, jwtSecret }: AuthOptions,
) {
  // Registro síncrono das rotas: nada de await antes de defini-las,
  // senão elas entram depois do app ficar pronto e respondem 404.
  void app.register(cookie);
  const chave = new TextEncoder().encode(jwtSecret);

  // Hash descartável para verificar senha mesmo quando o e-mail não existe,
  // para o tempo de resposta não revelar se a conta existe.
  const hashDescartavel = hash("senha-descartavel-para-timing");

  async function emitirCookie(reply: FastifyReply, usuario: User) {
    const token = await new SignJWT({ papel: usuario.papel })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(usuario.id)
      .setIssuedAt()
      .setExpirationTime(`${TOKEN_TTL_SEGUNDOS}s`)
      .sign(chave);
    reply.setCookie(COOKIE_NOME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: TOKEN_TTL_SEGUNDOS,
      secure: process.env.NODE_ENV === "production",
    });
  }

  app.post("/auth/register", async (request, reply) => {
    const parsed = registerBody.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        erro: "Dados inválidos",
        detalhes: parsed.error.issues.map((i) => ({
          campo: i.path.join("."),
          mensagem: i.message,
        })),
      });
    }
    const { nome, email, senha } = parsed.data;
    try {
      // Cadastro público sempre entra como SOLICITANTE; TECNICO/ADMIN
      // só via seed/administração — ninguém se auto-promove no register.
      const usuario = await users.criar({
        nome,
        email,
        senhaHash: await hash(senha),
        papel: "SOLICITANTE",
      });
      await emitirCookie(reply, usuario);
      return reply.status(201).send({ usuario: usuarioPublico(usuario) });
    } catch (error) {
      if (error instanceof EmailDuplicadoError) {
        return reply.status(409).send({ erro: "E-mail já cadastrado" });
      }
      throw error;
    }
  });

  app.post("/auth/login", async (request, reply) => {
    const parsed = loginBody.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        erro: "Dados inválidos",
        detalhes: parsed.error.issues.map((i) => ({
          campo: i.path.join("."),
          mensagem: i.message,
        })),
      });
    }
    const { email, senha } = parsed.data;
    const usuario = await users.buscarPorEmail(email);
    const senhaConfere = await verify(
      usuario?.senhaHash ?? (await hashDescartavel),
      senha,
    );
    if (!usuario || !senhaConfere) {
      // Mensagem genérica: não revela se o e-mail existe ou se a senha errou.
      return reply.status(401).send({ erro: "Credenciais inválidas" });
    }
    await emitirCookie(reply, usuario);
    return reply.send({ usuario: usuarioPublico(usuario) });
  });

  app.get("/auth/me", async (request, reply) => {
    const usuario = await usuarioAutenticado(request.cookies, users, jwtSecret);
    if (!usuario) {
      return reply.status(401).send({ erro: "Não autenticado" });
    }
    return reply.send({ usuario: usuarioPublico(usuario) });
  });

  app.post("/auth/logout", async (_request, reply) => {
    reply.clearCookie(COOKIE_NOME, { path: "/" });
    return reply.status(204).send();
  });
}
