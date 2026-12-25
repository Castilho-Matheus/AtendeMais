import { useEffect, useState } from "react";

type EstadoApi =
  | { tipo: "carregando" }
  | { tipo: "ok"; service: string }
  | { tipo: "erro"; mensagem: string };

export function App() {
  const [estado, setEstado] = useState<EstadoApi>({ tipo: "carregando" });

  useEffect(() => {
    let ativo = true;
    fetch("/api/health")
      .then(async (resposta) => {
        if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
        return resposta.json() as Promise<{ status: string; service: string }>;
      })
      .then((dados) => {
        if (ativo) setEstado({ tipo: "ok", service: dados.service });
      })
      .catch((erro: unknown) => {
        if (ativo) {
          setEstado({
            tipo: "erro",
            mensagem: erro instanceof Error ? erro.message : "erro desconhecido",
          });
        }
      });
    return () => {
      ativo = false;
    };
  }, []);

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
      <h1>Atende+</h1>
      <p>Sistema de chamados de suporte de TI — em construção.</p>
      {estado.tipo === "carregando" && <p>Verificando a API…</p>}
      {estado.tipo === "ok" && <p>API no ar: {estado.service} ✅</p>}
      {estado.tipo === "erro" && (
        <p>API indisponível ({estado.mensagem}). Ela está rodando na porta 3333?</p>
      )}
    </main>
  );
}
