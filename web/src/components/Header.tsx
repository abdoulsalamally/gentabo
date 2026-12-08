import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { BRAND, GentaboMark } from "../brand";
import { useAuth } from "../auth";
import { useTheme, type Theme } from "../theme";
import { useAIReadiness } from "../aiReadiness";

/** Sun / moon / laptop, for the three theme choices. */
function ThemeIcon({ theme, className = "h-4 w-4" }: { theme: Theme; className?: string }) {
  const common = {
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (theme === "light") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    );
  }
  if (theme === "dark") {
    return (
      <svg {...common}>
        <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M2 20h20" />
    </svg>
  );
}

function initials(email: string): string {
  const name = email.split("@")[0] ?? "";
  const parts = name.split(/[._-]+/).filter(Boolean);
  const letters =
    parts.length >= 2 ? parts[0][0] + parts[1][0] : name.slice(0, 2) || "?";
  return letters.toUpperCase();
}

export default function Header({ left }: { left?: ReactNode }) {
  const { me, logout } = useAuth();
  const { readiness, loading: checkingAI, error: readinessError, refresh } = useAIReadiness();
  const { theme, resolved, setTheme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  // Close on outside click and on Escape. Without the Escape handler a keyboard
  // user can open the menu and have no way to dismiss it.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (menu.current && !menu.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!me) return null;

  const configured = readiness?.ready === true;
  const missingKeys = readiness
    ? [
        !readiness.openai_api_key_configured && "OpenAI API key (needed for document indexing)",
        readiness.provider === "anthropic" &&
          !readiness.anthropic_api_key_configured &&
          "Anthropic API key (needed for Claude answers)",
      ].filter((item): item is string => Boolean(item))
    : [];

  return (
    <>
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white/80 px-3 backdrop-blur-md sm:px-5 dark:border-slate-800 dark:bg-slate-950/80">
      {left}

      {/* Only on small screens. On desktop the sidebar already shows the brand, and
          repeating it in the header was just noise sitting on top of itself. When the
          sidebar collapses on mobile, this becomes the only place it appears. */}
      <Link to="/chat" className="flex items-center gap-2 lg:hidden">
        <GentaboMark className="h-5 w-5 text-slate-900 dark:text-white" />
        <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
          {BRAND.name}
        </span>
      </Link>

      <div className="ml-auto flex items-center gap-1">
        <button
          onClick={toggle}
          title={`Switch to ${resolved === "dark" ? "light" : "dark"} mode`}
          aria-label="Toggle theme"
          className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <ThemeIcon theme={resolved} className="h-4.5 w-4.5" />
        </button>

        <div className="relative" ref={menu}>
          <button
            onClick={() => setOpen((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={open}
            className="flex items-center gap-1.5 rounded-full p-0.5 transition hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-900 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-900">
              {initials(me.email)}
            </span>
            <svg
              className={`h-3.5 w-3.5 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {open && (
            <div
              role="menu"
              className="ka-enter absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                  {me.email}
                </p>
                {/* The organisation is account context, not branding -- it belongs
                    here, next to the identity it qualifies. */}
                <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  {me.tenant_name}
                  <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {me.role}
                  </span>
                </p>
              </div>

              <div className="border-b border-slate-100 p-2 dark:border-slate-800">
                <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                  Appearance
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {(["light", "dark", "system"] as Theme[]).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTheme(t)}
                      className={`flex flex-col items-center gap-1 rounded-lg py-2 text-[11px] capitalize transition ${
                        theme === t
                          ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                          : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      }`}
                    >
                      <ThemeIcon theme={t} />
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Admin is NOT here -- it lives at the foot of the sidebar. A profile
                  menu should hold account actions, not navigation, or it slowly
                  becomes the place everything gets dumped. */}
              <div className="p-1.5">
                <button
                  onClick={logout}
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                >
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
    {!checkingAI && (readinessError || !configured) && (
      <div
        role={readinessError ? "status" : "alert"}
        className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100 sm:px-6"
      >
        <div>
          <p className="font-semibold">
            {readinessError ? "Couldn’t check your AI setup" : "Finish setting up your AI provider"}
          </p>
          <p className="mt-0.5 text-amber-800 dark:text-amber-200">
            {readinessError
              ? "AI features stay unavailable until the setup status can be confirmed."
              : me.role === "admin"
                ? `Add ${missingKeys.join(" and ")} in Settings to use chat and document tools.`
                : "Ask your organization administrator to configure an AI provider and API key before using AI features."}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {readinessError ? (
            <button type="button" onClick={() => void refresh()} className="font-semibold underline underline-offset-2">
              Retry
            </button>
          ) : me.role === "admin" ? (
            <Link to="/settings" className="rounded-lg bg-amber-900 px-3 py-1.5 font-semibold text-white transition hover:bg-amber-800 dark:bg-amber-200 dark:text-amber-950 dark:hover:bg-amber-100">
              Configure now
            </Link>
          ) : null}
        </div>
      </div>
    )}
    </>
  );
}
