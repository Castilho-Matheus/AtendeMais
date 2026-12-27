// Seed de demonstração: cria (ou atualiza) usuários fictícios de cada papel
// e chamados de exemplo ligados a eles. Senha de todos: "demo1234" — apenas
// para demonstração local, documentada no README. Nunca use estas contas
// fora de ambiente de desenvolvimento. Idempotente: rodar de novo não duplica.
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
  const porEmail = {};
  for (const usuario of usuarios) {
    porEmail[usuario.email] = await prisma.user.upsert({
      where: { email: usuario.email },
      update: { nome: usuario.nome, papel: usuario.papel, senhaHash },
      create: { ...usuario, senhaHash },
    });
    console.log(`seed: ${usuario.email} (${usuario.papel})`);
  }

  const solicitante = porEmail["solicitante@atende.local"];
  const tecnico = porEmail["tecnico@atende.local"];
  // IDs fixos tornam o upsert idempotente entre execuções do seed.
  const chamados = [
    {
      id: "seed-ticket-impressora",
      titulo: "Impressora da secretaria não imprime",
      descricao:
        "A impressora do balcão acende a luz de erro e não imprime nenhum documento desde ontem.",
      categoria: "hardware",
      prioridade: "ALTA",
      status: "ABERTO",
      solicitanteId: solicitante.id,
      tecnicoId: null,
      resolvidoEm: null,
    },
    {
      id: "seed-ticket-senha",
      titulo: "Troca de senha do e-mail institucional",
      descricao:
        "Preciso redefinir a senha do e-mail institucional, a atual expirou e não consigo acessar.",
      categoria: "acesso",
      prioridade: "MEDIA",
      status: "EM_ATENDIMENTO",
      solicitanteId: solicitante.id,
      tecnicoId: tecnico.id,
      resolvidoEm: null,
    },
    {
      id: "seed-ticket-projetor",
      titulo: "Projetor da sala 3 sem imagem",
      descricao:
        "O projetor liga, mas não projeta imagem mesmo trocando o cabo HDMI por outro testado.",
      categoria: "hardware",
      prioridade: "BAIXA",
      status: "RESOLVIDO",
      solicitanteId: solicitante.id,
      tecnicoId: tecnico.id,
      resolvidoEm: new Date(),
    },
  ];
  for (const chamado of chamados) {
    await prisma.ticket.upsert({
      where: { id: chamado.id },
      update: chamado,
      create: chamado,
    });
    console.log(`seed: chamado ${chamado.id} (${chamado.status})`);
  }
} finally {
  await prisma.$disconnect();
}
