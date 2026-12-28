import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { ApiError } from "../api";
import { useCriarTicket } from "../queries";
import { ROTULOS_PRIORIDADE } from "../rotulos";

// Espelha a validação da API (POST /tickets).
const esquemaNovoChamado = z.object({
  titulo: z.string().trim().min(3, "O título deve ter pelo menos 3 caracteres."),
  descricao: z
    .string()
    .trim()
    .min(10, "A descrição deve ter pelo menos 10 caracteres."),
  categoria: z.string().trim().min(2, "Informe a categoria."),
  prioridade: z.enum(["BAIXA", "MEDIA", "ALTA"]),
});

type DadosNovoChamado = z.infer<typeof esquemaNovoChamado>;

export function NovoChamado() {
  const navigate = useNavigate();
  const criar = useCriarTicket();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<DadosNovoChamado>({
    resolver: zodResolver(esquemaNovoChamado),
    defaultValues: { prioridade: "MEDIA" },
  });

  const aoEnviar = handleSubmit(async (dados) => {
    try {
      const ticket = await criar.mutateAsync(dados);
      navigate(`/chamados/${ticket.id}`);
    } catch {
      // O erro fica em criar.error e é exibido sem perder o preenchido.
    }
  });

  return (
    <section>
      <p>
        <Link to="/">← Voltar para a lista</Link>
      </p>
      <h2>Novo chamado</h2>

      <form onSubmit={aoEnviar} noValidate className="form-chamado">
        <label htmlFor="titulo">Título</label>
        <input
          id="titulo"
          type="text"
          aria-invalid={errors.titulo ? true : undefined}
          {...register("titulo")}
        />
        {errors.titulo && (
          <p className="erro-campo" role="alert">
            {errors.titulo.message}
          </p>
        )}

        <label htmlFor="descricao">Descrição</label>
        <textarea
          id="descricao"
          rows={5}
          aria-invalid={errors.descricao ? true : undefined}
          {...register("descricao")}
        />
        {errors.descricao && (
          <p className="erro-campo" role="alert">
            {errors.descricao.message}
          </p>
        )}

        <label htmlFor="categoria">Categoria</label>
        <input
          id="categoria"
          type="text"
          aria-invalid={errors.categoria ? true : undefined}
          {...register("categoria")}
        />
        {errors.categoria && (
          <p className="erro-campo" role="alert">
            {errors.categoria.message}
          </p>
        )}

        <label htmlFor="prioridade">Prioridade</label>
        <select id="prioridade" {...register("prioridade")}>
          {Object.entries(ROTULOS_PRIORIDADE).map(([valor, rotulo]) => (
            <option key={valor} value={valor}>
              {rotulo}
            </option>
          ))}
        </select>

        {criar.isError && (
          <p className="erro-api" role="alert">
            {criar.error instanceof ApiError
              ? criar.error.message
              : "Não foi possível abrir o chamado. Tente novamente."}
          </p>
        )}

        <button type="submit" disabled={criar.isPending}>
          {criar.isPending ? "Abrindo…" : "Abrir chamado"}
        </button>
      </form>
    </section>
  );
}
