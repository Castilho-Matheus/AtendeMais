import { useState } from "react";
import { Link } from "react-router-dom";
import type { StatusTicket } from "../api";
import { useTickets } from "../queries";

import { ROTULOS_STATUS, formatarData } from "../rotulos";

export function Chamados() {
  const [status, setStatus] = useState<StatusTicket | "">("");
  const { data, isPending, isError, error, refetch, isFetching } = useTickets(status);

  return (
    <section>
      <div className="cabecalho-lista">
        <h2>Chamados</h2>
        <Link className="botao-novo" to="/chamados/novo">
          Novo chamado
        </Link>
        <label className="filtro-status">
          Status
          <select
            value={status}
            onChange={(evento) => setStatus(evento.target.value as StatusTicket | "")}
          >
            <option value="">Todos</option>
            {Object.entries(ROTULOS_STATUS).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </label>
      </div>

      {isPending && <p>Carregando chamados…</p>}

      {isError && (
        <div className="estado-erro" role="alert">
          <p>Não foi possível carregar os chamados: {error.message}</p>
          <button type="button" onClick={() => void refetch()} disabled={isFetching}>
            Tentar de novo
          </button>
        </div>
      )}

      {data && data.tickets.length === 0 && (
        <p className="estado-vazio">
          {status
            ? `Nenhum chamado com status "${ROTULOS_STATUS[status]}".`
            : "Nenhum chamado por aqui ainda."}
        </p>
      )}

      {data && data.tickets.length > 0 && (
        <>
          <table className="tabela-chamados">
            <thead>
              <tr>
                <th scope="col">Título</th>
                <th scope="col">Categoria</th>
                <th scope="col">Prioridade</th>
                <th scope="col">Status</th>
                <th scope="col">Solicitante</th>
                <th scope="col">Técnico</th>
                <th scope="col">Criado em</th>
              </tr>
            </thead>
            <tbody>
              {data.tickets.map((ticket) => (
                <tr key={ticket.id}>
                  <td>
                    <Link to={`/chamados/${ticket.id}`}>{ticket.titulo}</Link>
                  </td>
                  <td>{ticket.categoria}</td>
                  <td>{ticket.prioridade}</td>
                  <td>
                    <span className={`selo-status selo-${ticket.status.toLowerCase()}`}>
                      {ROTULOS_STATUS[ticket.status]}
                    </span>
                  </td>
                  <td>{ticket.solicitante.nome}</td>
                  <td>{ticket.tecnico?.nome ?? "Não atribuído"}</td>
                  <td>{formatarData(ticket.criadoEm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="total-chamados">
            {data.total} {data.total === 1 ? "chamado" : "chamados"}
            {data.total > data.tickets.length &&
              ` (mostrando os ${data.tickets.length} primeiros)`}
          </p>
        </>
      )}
    </section>
  );
}
