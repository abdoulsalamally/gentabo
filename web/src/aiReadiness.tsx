import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Api, type TenantAIReadiness } from "./api";

interface AIReadinessState {
  readiness: TenantAIReadiness | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AIReadinessState | null>(null);

export function AIReadinessProvider({ children }: { children: ReactNode }) {
  const [readiness, setReadiness] = useState<TenantAIReadiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setReadiness(await Api.aiReadiness());
    } catch (err) {
      setReadiness(null);
      setError(err instanceof Error ? err.message : "Could not check AI setup.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <Ctx.Provider value={{ readiness, loading, error, refresh }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAIReadiness(): AIReadinessState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAIReadiness must be used inside AIReadinessProvider");
  return ctx;
}
