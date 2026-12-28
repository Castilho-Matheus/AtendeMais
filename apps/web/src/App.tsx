import type { ReactNode } from "react";
import {
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import type { Usuario } from "./api";
import { Chamados } from "./pages/Chamados";
import { Dashboard } from "./pages/Dashboard";
import { DetalheChamado } from "./pages/DetalheChamado";
import { NovoChamado } from "./pages/NovoChamado";
import { Login } from "./pages/Login";
import { useLogout, useMe } from "./queries";
import { ROTULOS_PAPEL } from "./rotulos";


function Layout({ usuario }: { usuario: Usuario }) {
  const navigate = useNavigate();
  const sair = useLogout();

  async function aoSair() {
    try {
      await sair.mutateAsync();
    } catch {
      // Mesmo se a API falhar, volta ao login; uma nova tentativa de acesso
      // revalida a sessão via /auth/me.
    } finally {
      navigate("/login", { replace: true });
    }
  }

  return (
    <div className="layout">
      <header className="topo">
        <span className="marca">Atende+</span>
        <nav className="navegacao" aria-label="Principal">
          <NavLink to="/" end>
            Chamados
          </NavLink>
          <NavLink to="/dashboard">Dashboard</NavLink>
        </nav>
        <div className="usuario-topo">
          <span>
            {usuario.nome} · {ROTULOS_PAPEL[usuario.papel]}
          </span>
          <button type="button" onClick={() => void aoSair()} disabled={sair.isPending}>
            {sair.isPending ? "Saindo…" : "Sair"}
          </button>
        </div>
      </header>
      <main className="conteudo">
        <Outlet />
      </main>
    </div>
  );
}

/** Guarda de rota: sem sessão vai para /login; enquanto /auth/me carrega, espera. */
function RotaProtegida({ children }: { children?: ReactNode }) {
  const { data: usuario, isPending } = useMe();

  if (isPending) {
    return (
      <main className="pagina-centralizada">
        <p>Carregando…</p>
      </main>
    );
  }

  if (!usuario) {
    return <Navigate to="/login" replace />;
  }

  return children ?? <Layout usuario={usuario} />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RotaProtegida />}>
        <Route index element={<Chamados />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="chamados/novo" element={<NovoChamado />} />
        <Route path="chamados/:id" element={<DetalheChamado />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
