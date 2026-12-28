import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useParams } from "react-router-dom";
import { z } from "zod";
import {
  ApiError,
  type PrioridadeTicket,
  type StatusTicket,
  type Ticket,
} from "../api";
import {
  useAtualizarTicket,
  useComentar,
  useComentarios,
  useEventos,
  useMe,
  useTicket,
} from "../queries";
import {
  ROTULOS_PAPEL,
  ROTULOS_PRIORIDADE,
  ROTULOS_STATUS,
  formatarData,
} from "../rotulos";

const esquemaComentario = z.object({
  texto: z
    .string()
    .trim()
    .min(1, "Escreva um comentário.")
    .max(2000, "O comentário deve ter no máximo 2000 caracteres."),
});

type DadosComentario = z.infer<typeof esquemaComentario>;

const ROTULOS_CAMPO: Record<string, string> = {
  status: "Status",
  prioridade: "Prioridade",
  tecnicoId: "Técnico",
};

function rotuloValor(campo: string, valor: string | null): string {
  if (valor === null) return "—";
  if (campo === "status") return ROTULOS_STATUS[valor as StatusTicket] ?? valor;
  if (campo === "prioridade")
    return ROTULOS_PRIORIDADE[valor as PrioridadeTicket] ?? valor;
  return valor;
}

function Controles({ ticket }: { ticket: Ticket }) {
  const atualizar = useAtualizarTicket(ticket.id);

  return (
    <div className="controles-ticket">
      <label>
        Status
        <select
          value={ticket.status}
          disabled={atualizar.isPending}
          onChange={(evento) =>
            atualizar.mutate({ status: evento.target.value as StatusTicket })
          }
        >
          {Object.entries(ROTULOS_STATUS).map(([valor, rotulo]) => (
            <option key={valor} value={valor}>
              {rotulo}
            </option>
          ))}
        </select>
      </label>
      <label>
        Prioridade
        <select
          value={ticket.prioridade}
          disabled={atualizar.isPending}
          onChange={(evento) =>
            atualizar.mutate({
              prioridade: evento.target.value as PrioridadeTicket,
            })
          }
        >
          {Object.entries(ROTULOS_PRIORIDADE).map(([valor, rotulo]) => (
            <option key={valor} value={valor}>
              {rotulo}
            </option>
          ))}
        </select>
      </label>
      {atualizar.isError && (
        <p className="erro-api" role="alert">
          {atualizar.error instanceof ApiError
            ? atualizar.error.message
            : "Não foi possível atualizar o chamado."}
        </p>
      )}
    </div>
  );
}

function Comentarios({ ticketId }: { ticketId: string }) {
  const { data, isPending, isError, error } = useComentarios(ticketId);
  const enviar = useComentar(ticketId);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<DadosComentario>({ resolver: zodResolver(esquemaComentario) });

  const aoEnviar = handleSubmit(async (dados) => {
    try {
      await enviar.mutateAsync(dados.texto);
      reset();
    } catch {
      // O erro fica em enviar.error e é exibido abaixo do formulário.
    }
  });

  return (
    <section className="bloco-detalhe">
      <h3>Comentários</h3>
      {isPending && <p>Carregando comentários…</p>}
      {isError && (
        <p className="erro-api" role="alert">
          Não foi possível carregar os comentários: {error.message}
        </p>
      )}
      {data && data.length === 0 && (
        <p className="estado-vazio">Nenhum comentário ainda.</p>
      )}
      {data && data.length > 0 && (
        <ul className="lista-comentarios">
          {data.map((comentario) => (
            <li key={comentario.id}>
              <p className="meta-comentario">
                {comentario.autor
                  ? `${comentario.autor.nome} · ${ROTULOS_PAPEL[comentario.autor.papel]}`
                  : comentario.autorId}{" "}
                · {formatarData(comentario.criadoEm)}
              </p>
              <p>{comentario.texto}</p>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={aoEnviar} noValidate className="form-comentario">
        <label htmlFor="texto-comentario">Novo comentário</label>
        <textarea
          id="texto-comentario"
          rows={3}
          aria-invalid={errors.texto ? true : undefined}
          {...register("texto")}
        />
        {errors.texto && (
          <p className="erro-campo" role="alert">
            {errors.texto.message}
          </p>
        )}
        {enviar.isError && (
          <p className="erro-api" role="alert">
            {enviar.error instanceof ApiError
              ? enviar.error.message
              : "Não foi possível comentar. Tente novamente."}
          </p>
        )}
        <button type="submit" disabled={enviar.isPending}>
          {enviar.isPending ? "Enviando…" : "Comentar"}
        </button>
      </form>
    </section>
  );
}

function Historico({ ticketId }: { ticketId: string }) {
  const { data, isPending, isError, error } = useEventos(ticketId);

  return (
    <section className="bloco-detalhe">
      <h3>Histórico</h3>
      {isPending && <p>Carregando histórico…</p>}
      {isError && (
        <p className="erro-api" role="alert">
          Não foi possível carregar o histórico: {error.message}
        </p>
      )}
      {data && data.length === 0 && (
        <p className="estado-vazio">Nenhuma alteração registrada.</p>
      )}
      {data && data.length > 0 && (
        <ul className="lista-eventos">
          {data.map((evento) => (
            <li key={evento.id}>
              {ROTULOS_CAMPO[evento.campo] ?? evento.campo}:{" "}
              {rotuloValor(evento.campo, evento.valorAntigo)} →{" "}
              {rotuloValor(evento.campo, evento.valorNovo)} ·{" "}
              {evento.ator
                ? `${evento.ator.nome} · ${ROTULOS_PAPEL[evento.ator.papel]}`
                : evento.atorId}{" "}
              · {formatarData(evento.criadoEm)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DetalheChamado() {
  const { id = "" } = useParams();
  const { data: usuario } = useMe();
  const { data: ticket, isPending, isError, error, refetch } = useTicket(id);

  if (isPending) {
    return <p>Carregando chamado…</p>;
  }

  if (isError) {
    const naoEncontrado = error instanceof ApiError && error.status === 404;
    return (
      <section>
        <p>
          <Link to="/">← Voltar para a lista</Link>
        </p>
        <div className="estado-erro" role="alert">
          <p>
            {naoEncontrado
              ? "Chamado não encontrado."
              : `Não foi possível carregar o chamado: ${error.message}`}
          </p>
          {!naoEncontrado && (
            <button type="button" onClick={() => void refetch()}>
              Tentar de novo
            </button>
          )}
        </div>
      </section>
    );
  }

  const podeAlterar = usuario !== undefined && usuario.papel !== "SOLICITANTE";
  const solicitante =
    usuario && ticket.solicitante.id === usuario.id
      ? `${ticket.solicitante.nome} (você)`
      : ticket.solicitante.nome;
  const tecnico =
    ticket.tecnico === null
      ? "Não atribuído"
      : usuario && ticket.tecnico.id === usuario.id
        ? `${ticket.tecnico.nome} (você)`
        : ticket.tecnico.nome;

  return (
    <section>
      <p>
        <Link to="/">← Voltar para a lista</Link>
      </p>
      <div className="cabecalho-detalhe">
        <h2>{ticket.titulo}</h2>
        <span className={`selo-status selo-${ticket.status.toLowerCase()}`}>
          {ROTULOS_STATUS[ticket.status]}
        </span>
      </div>
      <p className="descricao-ticket">{ticket.descricao}</p>

      <dl className="meta-ticket">
        <div>
          <dt>Categoria</dt>
          <dd>{ticket.categoria}</dd>
        </div>
        <div>
          <dt>Prioridade</dt>
          <dd>
            {ROTULOS_PRIORIDADE[ticket.prioridade as PrioridadeTicket] ??
              ticket.prioridade}
          </dd>
        </div>
        <div>
          <dt>Solicitante</dt>
          <dd>{solicitante}</dd>
        </div>
        <div>
          <dt>Técnico</dt>
          <dd>{tecnico}</dd>
        </div>
        <div>
          <dt>Criado em</dt>
          <dd>{formatarData(ticket.criadoEm)}</dd>
        </div>
        <div>
          <dt>Atualizado em</dt>
          <dd>{formatarData(ticket.atualizadoEm)}</dd>
        </div>
        {ticket.resolvidoEm && (
          <div>
            <dt>Resolvido em</dt>
            <dd>{formatarData(ticket.resolvidoEm)}</dd>
          </div>
        )}
      </dl>

      {podeAlterar && <Controles ticket={ticket} />}

      <Comentarios ticketId={ticket.id} />
      <Historico ticketId={ticket.id} />
    </section>
  );
}
