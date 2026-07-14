import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type Theme = "light" | "dark" | "system";

const KEY = "gentabo.theme";

interface ThemeState {
  theme: Theme; // what the user chose
  resolved: "light" | "dark"; // what is actually on screen
  setTheme: (t: Theme) => void;
  toggle: () => void;
}

const Ctx = createContext<ThemeState | null>(null);

function systemPrefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function resolve(theme: Theme): "light" | "dark" {
  return theme === "system" ? (systemPrefersDark() ? "dark" : "light") : theme;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Light by default -- NOT "system". A first-time visitor on a dark-mode laptop
  // would otherwise land on a dark marketing page they never asked for, and dark is
  // the wrong first impression for a product whose whole pitch is clarity and trust.
  // "System" remains one click away in the profile menu for anyone who wants it.
  const [theme, setThemeState] = useState<Theme>(
    () => (localStorage.getItem(KEY) as Theme | null) ?? "light",
  );
  const [resolved, setResolved] = useState<"light" | "dark">(() => resolve(theme));

  // Tailwind v4 is configured (in index.css) to key the `dark:` variant off a
  // `.dark` class, so the toggle is just a class on <html>.
  useEffect(() => {
    const applied = resolve(theme);
    setResolved(applied);
    document.documentElement.classList.toggle("dark", applied === "dark");
    document.documentElement.style.colorScheme = applied;
    localStorage.setItem(KEY, theme);
  }, [theme]);

  // Only follow the OS while the user is actually on "system" -- otherwise an OS
  // change at night would silently override an explicit choice.
  useEffect(() => {
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const applied = systemPrefersDark() ? "dark" : "light";
      setResolved(applied);
      document.documentElement.classList.toggle("dark", applied === "dark");
      document.documentElement.style.colorScheme = applied;
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);

  const setTheme = useCallback((t: Theme) => setThemeState(t), []);
  const toggle = useCallback(
    () => setThemeState(resolve(theme) === "dark" ? "light" : "dark"),
    [theme],
  );

  return (
    <Ctx.Provider value={{ theme, resolved, setTheme, toggle }}>{children}</Ctx.Provider>
  );
}

export function useTheme(): ThemeState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
