// Seed de demonstração: cria (ou atualiza) usuários fictícios de cada papel.
// Senha de todos: "demo1234" — apenas para demonstração local, documentada
// no README. Nunca use estas contas fora de ambiente de desenvolvimento.
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";

const prisma = new PrismaClient();

const usuarios = [
  { nome: "Admin Demo", email: "admin@atende.local", papel: "ADMIN" },
  { nome: "Técnico Demo", email: "tecnico@atende.local", papel: "TECNICO" },
  { nome: "Solicitante Demo", email: "solicitante@atende.local", papel: "SOLICITANTE" },
];

try {
  const senhaHash = await hash("demo1234");
  for (const usuario of usuarios) {
    await prisma.user.upsert({
      where: { email: usuario.email },
      update: { nome: usuario.nome, papel: usuario.papel, senhaHash },
      create: { ...usuario, senhaHash },
    });
    console.log(`seed: ${usuario.email} (${usuario.papel})`);
  }
} finally {
  await prisma.$disconnect();
}
