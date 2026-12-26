import { randomUUID } from "node:crypto";

export type Papel = "SOLICITANTE" | "TECNICO" | "ADMIN";

export interface User {
  id: string;
  nome: string;
  email: string;
  senhaHash: string;
  papel: Papel;
  criadoEm: Date;
}

export interface NovoUsuario {
  nome: string;
  email: string;
  senhaHash: string;
  papel: Papel;
}

/** Erro lançado quando o e-mail já está cadastrado (unique no banco). */
export class EmailDuplicadoError extends Error {
  constructor(email: string) {
    super(`E-mail já cadastrado: ${email}`);
    this.name = "EmailDuplicadoError";
  }
}

/**
 * Interface do repositório de usuários. As rotas dependem só dela:
 * em produção entra a implementação Prisma, nos testes um fake em memória.
 */
export interface UserRepository {
  criar(dados: NovoUsuario): Promise<User>;
  buscarPorEmail(email: string): Promise<User | null>;
  buscarPorId(id: string): Promise<User | null>;
}

/** Fake em memória para testes (sem banco). */
export class InMemoryUserRepository implements UserRepository {
  private usuarios: User[] = [];

  async criar(dados: NovoUsuario): Promise<User> {
    if (this.usuarios.some((u) => u.email === dados.email)) {
      throw new EmailDuplicadoError(dados.email);
    }
    const usuario: User = {
      id: randomUUID(),
      criadoEm: new Date(),
      ...dados,
    };
    this.usuarios.push(usuario);
    return usuario;
  }

  async buscarPorEmail(email: string): Promise<User | null> {
    return this.usuarios.find((u) => u.email === email) ?? null;
  }

  async buscarPorId(id: string): Promise<User | null> {
    return this.usuarios.find((u) => u.id === id) ?? null;
  }
}
