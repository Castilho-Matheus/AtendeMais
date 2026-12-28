import { Link } from "react-router-dom";
import { useDashboard } from "../queries";
import {
  ROTULOS_PRIORIDADE,
  ROTULOS_STATUS,
  formatarData,
  formatarDuracaoHoras,
} from "../rotulos";

/** Barra proporcional simples em CSS (sem lib de gráficos). */
function Barra({ valor, maximo }: { valor: number; maximo: number }) {
  const percentual = maximo > 0 ? Math.round((valor / maximo) * 100) : 0;
  return (
    <span className="barra-fundo" aria-hidden="true">
      <span className="barra-preenchimento" style={{ width: `${percentual}%` }} />
    </span>
  );
}

function Distribuicao({
  titulo,
  itens,
}: {
  titulo: string;
  itens: { rotulo: string; valor: number }[];
}) {
  const maximo = Math.max(0, ...itens.map((item) => item.valor));
  return (
    <section className="cartao-dashboard">
      <h3>{titulo}</h3>
      <ul className="lista-distribuicao">
        {itens.map((item) => (
          <li key={item.rotulo}>
            <span className="rotulo-distribuicao">{item.rotulo}</span>
            <Barra valor={item.valor} maximo={maximo} />
            <strong>{item.valor}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Dashboard() {
  const { data, isPending, isError, error, refetch, isFetching } = useDashboard();

  return (
    <section>
      <h2>Dashboard</h2>

      {isPending && <p>Carregando dashboard…</p>}

      {isError && (
        <div className="estado-erro" role="alert">
          <p>Não foi possível carregar o dashboard: {error.message}</p>
          <button type="button" onClick={() => void refetch()} disabled={isFetching}>
            Tentar de novo
          </button>
        </div>
      )}

      {data && (
        <>
          <div className="grade-cards">
            <section className="cartao-dashboard card-numero">
              <h3>Total de chamados</h3>
              <p className="numero-card">{data.total}</p>
            </section>
            <section className="cartao-dashboard card-numero">
              <h3>Sem técnico</h3>
              <p className="numero-card">{data.abertosSemTecnico}</p>
              <p className="nota-card">não resolvidos aguardando atribuição</p>
            </section>
            <section className="cartao-dashboard card-numero">
              <h3>Resolvidos (7 dias)</h3>
              <p className="numero-card">{data.resolvidosUltimos7Dias}</p>
            </section>
            <section className="cartao-dashboard card-numero">
              <h3>Tempo médio de resolução</h3>
              <p className="numero-card">
                {formatarDuracaoHoras(data.tempoMedioResolucaoHoras)}
              </p>
              {data.tempoMedioResolucaoHoras === null && (
                <p className="nota-card">nenhum chamado resolvido ainda</p>
              )}
            </section>
          </div>

          <div className="grade-distribuicoes">
            <Distribuicao
              titulo="Por status"
              itens={Object.entries(ROTULOS_STATUS).map(([status, rotulo]) => ({
                rotulo,
                valor: data.porStatus[status as keyof typeof data.porStatus],
              }))}
            />
            <Distribuicao
              titulo="Por prioridade"
              itens={Object.entries(ROTULOS_PRIORIDADE).map(
                ([prioridade, rotulo]) => ({
                  rotulo,
                  valor:
                    data.porPrioridade[prioridade as keyof typeof data.porPrioridade],
                }),
              )}
            />
          </div>

          <section className="cartao-dashboard ultimos-chamados">
            <h3>Últimos chamados</h3>
            {data.ultimosChamados.length === 0 ? (
              <p className="estado-vazio">Nenhum chamado por aqui ainda.</p>
            ) : (
              <ul className="lista-ultimos">
                {data.ultimosChamados.map((ticket) => (
                  <li key={ticket.id}>
                    <Link to={`/chamados/${ticket.id}`}>{ticket.titulo}</Link>
                    <span
                      className={`selo-status selo-${ticket.status.toLowerCase()}`}
                    >
                      {ROTULOS_STATUS[ticket.status]}
                    </span>
                    <span className="meta-ultimo">
                      {ROTULOS_PRIORIDADE[ticket.prioridade]} ·{" "}
                      {ticket.solicitante.nome} →{" "}
                      {ticket.tecnico?.nome ?? "Não atribuído"} ·{" "}
                      {formatarData(ticket.criadoEm)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  );
}
