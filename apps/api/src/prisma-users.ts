import { Prisma, PrismaClient } from "@prisma/client";
import {
  EmailDuplicadoError,
  type NovoUsuario,
  type User,
  type UserRepository,
} from "./users.js";

/** Implementação de produção do repositório de usuários, via Prisma. */
export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async criar(dados: NovoUsuario): Promise<User> {
    try {
      return await this.prisma.user.create({ data: dados });
    } catch (error) {
      // P2002 = violação de unique (e-mail duplicado)
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new EmailDuplicadoError(dados.email);
      }
      throw error;
    }
  }

  async buscarPorEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async buscarPorId(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }
}
