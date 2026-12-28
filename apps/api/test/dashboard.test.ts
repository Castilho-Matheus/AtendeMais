import { hash } from "@node-rs/argon2";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import {
  InMemoryTicketRepository,
  type Prioridade,
  type StatusTicket,
} from "../src/tickets.js";
import { InMemoryUserRepository, type Papel, type User } from "../src/users.js";

const SENHA = "senha-forte-123";
const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;

let app: ReturnType<typeof buildApp>;
let users: InMemoryUserRepository;
let tickets: InMemoryTicketRepository;

beforeEach(() => {
  users = new InMemoryUserRepository();
  tickets = new InMemoryTicketRepository();
  app = buildApp({
    users,
    tickets,
    jwtSecret: "segredo-de-teste-com-mais-de-16-chars",
  });
});

afterEach(async () => {
  await app.close();
});

/** Cria usuário direto no repositório e devolve o cookie de login dele. */
async function logarComo(
  email: string,
  papel: Papel,
): Promise<{ usuario: User; cookie: string }> {
  const usuario = await users.criar({
    nome: email,
    email,
    senhaHash: await hash(SENHA),
    papel,
  });
  const login = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { email, senha: SENHA },
  });
  const setCookie = login.headers["set-cookie"];
  const bruto = Array.isArray(setCookie) ? setCookie[0] : String(setCookie);
  return { usuario, cookie: bruto.split(";")[0] };
}

let sequencia = 0;

/** Semeia chamado com datas/status controlados (só o fake permite). */
function semear(dados: {
  solicitanteId: string;
  tecnicoId?: string | null;
  status?: StatusTicket;
  prioridade?: Prioridade;
  criadoEm: Date;
  resolvidoEm?: Date | null;
  titulo?: string;
}) {
  sequencia += 1;
  tickets.inserir({
    id: `seed-${sequencia}`,
    titulo: dados.titulo ?? `Chamado ${sequencia}`,
    descricao: "Descrição do chamado semeado para o dashboard.",
    categoria: "teste",
    prioridade: dados.prioridade ?? "MEDIA",
    status: dados.status ?? "ABERTO",
    solicitanteId: dados.solicitanteId,
    tecnicoId: dados.tecnicoId ?? null,
    criadoEm: dados.criadoEm,
    atualizadoEm: dados.criadoEm,
    resolvidoEm: dados.resolvidoEm ?? null,
  });
}

async function dashboard(cookie: string) {
  const response = await app.inject({
    method: "GET",
    url: "/dashboard",
    headers: { cookie },
  });
  expect(response.statusCode).toBe(200);
  return response.json().dashboard;
}

describe("dashboard", () => {
  it("sem cookie devolve 401", async () => {
    const response = await app.inject({ method: "GET", url: "/dashboard" });
    expect(response.statusCode).toBe(401);
  });

  it("sem chamados devolve zeros, tempo médio null e últimos vazios", async () => {
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const resumo = await dashboard(tecnico.cookie);
    expect(resumo.total).toBe(0);
    expect(resumo.porStatus).toEqual({
      ABERTO: 0,
      EM_ATENDIMENTO: 0,
      AGUARDANDO: 0,
      RESOLVIDO: 0,
    });
    expect(resumo.porPrioridade).toEqual({ BAIXA: 0, MEDIA: 0, ALTA: 0 });
    expect(resumo.abertosSemTecnico).toBe(0);
    expect(resumo.resolvidosUltimos7Dias).toBe(0);
    expect(resumo.tempoMedioResolucaoHoras).toBeNull();
    expect(resumo.ultimosChamados).toEqual([]);
  });

  it("agrega status, prioridade, sem técnico, janela de 7 dias e tempo médio", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const agora = Date.now();

    // Aberto sem técnico, alta.
    semear({
      solicitanteId: ana.usuario.id,
      prioridade: "ALTA",
      criadoEm: new Date(agora - 1 * HORA),
      titulo: "Mais recente",
    });
    // Em atendimento com técnico, média.
    semear({
      solicitanteId: ana.usuario.id,
      tecnicoId: tecnico.usuario.id,
      status: "EM_ATENDIMENTO",
      prioridade: "MEDIA",
      criadoEm: new Date(agora - 2 * DIA),
    });
    // Aguardando sem técnico (conta em abertosSemTecnico), baixa.
    semear({
      solicitanteId: ana.usuario.id,
      status: "AGUARDANDO",
      prioridade: "BAIXA",
      criadoEm: new Date(agora - 3 * DIA),
    });
    // Resolvido há 1 dia, levou 24h (dentro da janela de 7 dias).
    semear({
      solicitanteId: ana.usuario.id,
      tecnicoId: tecnico.usuario.id,
      status: "RESOLVIDO",
      prioridade: "ALTA",
      criadoEm: new Date(agora - 2 * DIA),
      resolvidoEm: new Date(agora - 1 * DIA),
    });
    // Resolvido há 10 dias, levou 48h (fora da janela).
    semear({
      solicitanteId: ana.usuario.id,
      tecnicoId: tecnico.usuario.id,
      status: "RESOLVIDO",
      prioridade: "MEDIA",
      criadoEm: new Date(agora - 12 * DIA),
      resolvidoEm: new Date(agora - 10 * DIA),
    });

    const resumo = await dashboard(tecnico.cookie);
    expect(resumo.total).toBe(5);
    expect(resumo.porStatus).toEqual({
      ABERTO: 1,
      EM_ATENDIMENTO: 1,
      AGUARDANDO: 1,
      RESOLVIDO: 2,
    });
    expect(resumo.porPrioridade).toEqual({ BAIXA: 1, MEDIA: 2, ALTA: 2 });
    // ABERTO + AGUARDANDO sem técnico; resolvido sem técnico não entraria.
    expect(resumo.abertosSemTecnico).toBe(2);
    expect(resumo.resolvidosUltimos7Dias).toBe(1);
    // Média de 24h e 48h.
    expect(resumo.tempoMedioResolucaoHoras).toBe(36);
    // Últimos: os 5, mais recente primeiro, com nomes (nunca só ids).
    expect(resumo.ultimosChamados).toHaveLength(5);
    expect(resumo.ultimosChamados[0].titulo).toBe("Mais recente");
    expect(resumo.ultimosChamados[0].solicitante.nome).toBe(ana.usuario.nome);
    expect(resumo.ultimosChamados[0].tecnico).toBeNull();
    const datas = resumo.ultimosChamados.map((t: { criadoEm: string }) =>
      Date.parse(t.criadoEm),
    );
    expect(datas).toEqual([...datas].sort((a, b) => b - a));
  });

  it("solicitante só agrega os próprios; técnico e admin agregam todos", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const bia = await logarComo("bia@exemplo.local", "SOLICITANTE");
    const tecnico = await logarComo("tec@exemplo.local", "TECNICO");
    const admin = await logarComo("adm@exemplo.local", "ADMIN");
    const agora = Date.now();

    semear({
      solicitanteId: ana.usuario.id,
      criadoEm: new Date(agora - 1 * HORA),
      titulo: "Da Ana",
    });
    semear({
      solicitanteId: bia.usuario.id,
      status: "RESOLVIDO",
      criadoEm: new Date(agora - 2 * DIA),
      resolvidoEm: new Date(agora - 1 * DIA),
      titulo: "Da Bia",
    });

    const daAna = await dashboard(ana.cookie);
    expect(daAna.total).toBe(1);
    expect(daAna.porStatus.RESOLVIDO).toBe(0);
    // Sem resolvidos próprios, tempo médio é null mesmo havendo o da Bia.
    expect(daAna.tempoMedioResolucaoHoras).toBeNull();
    expect(daAna.ultimosChamados.map((t: { titulo: string }) => t.titulo)).toEqual([
      "Da Ana",
    ]);

    for (const { cookie } of [tecnico, admin]) {
      const resumo = await dashboard(cookie);
      expect(resumo.total).toBe(2);
      expect(resumo.porStatus.RESOLVIDO).toBe(1);
      expect(resumo.resolvidosUltimos7Dias).toBe(1);
      expect(resumo.tempoMedioResolucaoHoras).toBe(24);
    }
  });

  it("últimos chamados limita a 5", async () => {
    const ana = await logarComo("ana@exemplo.local", "SOLICITANTE");
    const agora = Date.now();
    for (let i = 0; i < 7; i += 1) {
      semear({
        solicitanteId: ana.usuario.id,
        criadoEm: new Date(agora - i * HORA),
        titulo: `Chamado ${i}`,
      });
    }
    const resumo = await dashboard(ana.cookie);
    expect(resumo.total).toBe(7);
    expect(resumo.ultimosChamados).toHaveLength(5);
    expect(resumo.ultimosChamados[0].titulo).toBe("Chamado 0");
    expect(resumo.ultimosChamados[4].titulo).toBe("Chamado 4");
  });
});
