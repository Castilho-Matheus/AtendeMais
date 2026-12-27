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

  // Comentários de exemplo, também com IDs fixos (upsert idempotente).
  const comentarios = [
    {
      id: "seed-comentario-impressora-1",
      ticketId: "seed-ticket-impressora",
      autorId: solicitante.id,
      texto: "Acontece com qualquer documento, inclusive a página de teste.",
    },
    {
      id: "seed-comentario-senha-1",
      ticketId: "seed-ticket-senha",
      autorId: tecnico.id,
      texto: "Estou redefinindo sua senha e já te passo a provisória.",
    },
    {
      id: "seed-comentario-projetor-1",
      ticketId: "seed-ticket-projetor",
      autorId: tecnico.id,
      texto: "Era a lâmpada: troquei e a imagem voltou. Pode testar.",
    },
  ];
  for (const comentario of comentarios) {
    await prisma.ticketComment.upsert({
      where: { id: comentario.id },
      update: comentario,
      create: comentario,
    });
    console.log(`seed: comentário ${comentario.id}`);
  }

  // Histórico coerente com o estado dos chamados de exemplo acima.
  const eventos = [
    {
      id: "seed-evento-senha-tecnico",
      ticketId: "seed-ticket-senha",
      atorId: tecnico.id,
      campo: "tecnicoId",
      valorAntigo: null,
      valorNovo: tecnico.id,
    },
    {
      id: "seed-evento-senha-status",
      ticketId: "seed-ticket-senha",
      atorId: tecnico.id,
      campo: "status",
      valorAntigo: "ABERTO",
      valorNovo: "EM_ATENDIMENTO",
    },
    {
      id: "seed-evento-projetor-status",
      ticketId: "seed-ticket-projetor",
      atorId: tecnico.id,
      campo: "status",
      valorAntigo: "EM_ATENDIMENTO",
      valorNovo: "RESOLVIDO",
    },
  ];
  for (const evento of eventos) {
    await prisma.ticketEvent.upsert({
      where: { id: evento.id },
      update: evento,
      create: evento,
    });
    console.log(`seed: evento ${evento.id} (${evento.campo})`);
  }
} finally {
  await prisma.$disconnect();
}
