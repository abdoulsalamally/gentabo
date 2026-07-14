import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth";
import { Spinner } from "./components/Loading";
import { GentaboMark } from "./brand";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Chat from "./pages/Chat";
import Admin from "./pages/Admin";
import type { ReactNode } from "react";

function Booting() {
  return (
    <div className="grid h-full place-items-center bg-slate-50 dark:bg-slate-950">
      <div className="flex flex-col items-center gap-3">
        <div className="grid h-12 w-12 animate-pulse place-items-center rounded-2xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
          <GentaboMark className="h-7 w-7" />
        </div>
        <Spinner className="h-4 w-4 text-slate-400" />
      </div>
    </div>
  );
}

function Protected({ children, adminOnly }: { children: ReactNode; adminOnly?: boolean }) {
  const { me, loading } = useAuth();

  if (loading) return <Booting />;
  if (!me) return <Navigate to="/login" replace />;
  if (adminOnly && me.role !== "admin") return <Navigate to="/chat" replace />;
  return <>{children}</>;
}

/** The landing page is the public front door; a signed-in user goes straight in. */
function Front() {
  const { me, loading } = useAuth();
  if (loading) return <Booting />;
  if (me) return <Navigate to="/chat" replace />;
  return <Landing />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Front />} />
      <Route path="/login" element={<Login />} />
      <Route
        path="/chat"
        element={
          <Protected>
            <Chat />
          </Protected>
        }
      />
      <Route
        path="/admin"
        element={
          <Protected adminOnly>
            <Admin />
          </Protected>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
