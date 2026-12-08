import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth";
import { Spinner } from "./components/Loading";
import { GentaboMark } from "./brand";
import Shell from "./components/Shell";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Chat from "./pages/Chat";
import AIConfig from "./pages/AIConfig";
import Settings from "./pages/Settings";
import Insights from "./pages/Insights";
import Signup from "./pages/Signup";
import VerifyEmail from "./pages/VerifyEmail";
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
      <Route path="/signup" element={<Signup />} />
      <Route path="/verify-email" element={<VerifyEmail />} />

      {/* Everything inside the app shares one shell, so the sidebar stays on screen
          while you move between chat, AI config and settings. */}
      <Route
        element={
          <Protected>
            <Shell />
          </Protected>
        }
      >
        <Route path="/chat" element={<Chat />} />
        <Route path="/chat/:id" element={<Chat />} />
        <Route
          path="/ai-config"
          element={
            <Protected adminOnly>
              <AIConfig />
            </Protected>
          }
        />
        <Route
          path="/insights"
          element={
            <Protected adminOnly>
              <Insights />
            </Protected>
          }
        />
        <Route
          path="/settings"
          element={
            <Protected adminOnly>
              <Settings />
            </Protected>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
