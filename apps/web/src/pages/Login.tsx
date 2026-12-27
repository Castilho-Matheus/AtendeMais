import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Navigate, useNavigate } from "react-router-dom";
import { z } from "zod";
import { ApiError } from "../api";
import { useLogin, useMe } from "../queries";

const esquemaLogin = z.object({
  email: z.email("Informe um e-mail válido."),
  senha: z.string().min(1, "Informe a senha."),
});

type DadosLogin = z.infer<typeof esquemaLogin>;

export function Login() {
  const navigate = useNavigate();
  const { data: usuario, isPending: verificandoSessao } = useMe();
  const entrar = useLogin();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<DadosLogin>({ resolver: zodResolver(esquemaLogin) });

  if (verificandoSessao) {
    return (
      <main className="pagina-centralizada">
        <p>Carregando…</p>
      </main>
    );
  }

  if (usuario) {
    return <Navigate to="/" replace />;
  }

  const aoEnviar = handleSubmit(async (dados) => {
    try {
      await entrar.mutateAsync(dados);
      navigate("/", { replace: true });
    } catch {
      // O erro fica em entrar.error e é exibido abaixo do formulário.
    }
  });

  return (
    <main className="pagina-centralizada">
      <section className="cartao-login">
        <h1>Atende+</h1>
        <p className="subtitulo">Entre para ver seus chamados.</p>

        <form onSubmit={aoEnviar} noValidate>
          <label htmlFor="email">E-mail</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            aria-invalid={errors.email ? true : undefined}
            {...register("email")}
          />
          {errors.email && (
            <p className="erro-campo" role="alert">
              {errors.email.message}
            </p>
          )}

          <label htmlFor="senha">Senha</label>
          <input
            id="senha"
            type="password"
            autoComplete="current-password"
            aria-invalid={errors.senha ? true : undefined}
            {...register("senha")}
          />
          {errors.senha && (
            <p className="erro-campo" role="alert">
              {errors.senha.message}
            </p>
          )}

          {entrar.isError && (
            <p className="erro-api" role="alert">
              {entrar.error instanceof ApiError
                ? entrar.error.message
                : "Não foi possível entrar. Tente novamente."}
            </p>
          )}

          <button type="submit" disabled={entrar.isPending}>
            {entrar.isPending ? "Entrando…" : "Entrar"}
          </button>
        </form>
      </section>
    </main>
  );
}
