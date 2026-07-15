import { NavLink, useLocation, useNavigate, useParams } from "react-router-dom";
import { BRAND, BotIcon, ChartIcon, CogIcon, GentaboMark, TrashIcon } from "../brand";
import { useAuth } from "../auth";
import { useConversations } from "../store/conversations";

export default function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { me } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { id: activeId } = useParams();
  const { conversations, categories, loading, scope, setScope, remove } =
    useConversations();

  const onChat = location.pathname.startsWith("/chat");

  async function del(e: React.MouseEvent, id: string, title: string) {
    // The row is a link; without this the click would also open the conversation
    // we are about to delete.
    e.preventDefault();
    e.stopPropagation();
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
    await remove(id);
    if (id === activeId) navigate("/chat");
  }

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-300">
      <div className="flex items-center gap-2.5 px-4 pt-5 pb-4">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-white text-slate-900">
          <GentaboMark className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{BRAND.name}</div>
          <div className="truncate text-[11px] text-slate-500">{BRAND.tagline}</div>
        </div>
      </div>

      <div className="px-3 pb-3">
        <button
          onClick={() => {
            navigate("/chat");
            onNavigate?.();
          }}
          className="flex w-full items-center gap-2 rounded-xl bg-white/5 px-3 py-2.5 text-sm font-medium text-white ring-1 ring-white/10 transition hover:bg-white/10"
        >
          <span className="text-base leading-none">+</span> New chat
        </button>
      </div>

      <div className="px-3 pb-3">
        <label className="mb-1.5 block text-[11px] font-medium tracking-wide text-slate-500 uppercase">
          Scope
        </label>
        {/* colorScheme: "dark" is load-bearing: a native select's popup is painted by
            the OS using the PAGE's colour scheme, so in light mode the options came out
            as near-white text on a white list. No Tailwind class reaches inside it. */}
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          disabled={Boolean(activeId) || !onChat}
          style={{ colorScheme: "dark" }}
          title={
            activeId
              ? "Scope is fixed for an existing conversation. Start a new chat to change it."
              : undefined
          }
          className="w-full rounded-lg bg-slate-900 px-2.5 py-2 text-sm text-slate-200 ring-1 ring-white/10 outline-none transition focus:ring-white/25 disabled:opacity-40"
        >
          <option value="" className="bg-slate-900 text-slate-200">
            All documents
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id} className="bg-slate-900 text-slate-200">
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <nav className="sidebar-scroll flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {loading ? (
          <div className="space-y-2 px-1 py-2">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="ka-skeleton h-8 rounded-lg bg-white/5"
                style={{ width: `${90 - i * 8}%` }}
              />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <p className="px-3 py-4 text-xs text-slate-600">No conversations yet.</p>
        ) : (
          conversations.map((c) => (
            <NavLink
              key={c.id}
              to={`/chat/${c.id}`}
              onClick={onNavigate}
              className={({ isActive }) =>
                `group flex items-center gap-1 rounded-lg pr-1 pl-3 text-sm transition ${
                  isActive
                    ? "bg-white/10 text-white"
                    : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
                }`
              }
            >
              <span className="flex-1 truncate py-2" title={c.title}>
                {c.title}
              </span>
              {/* Revealed on hover, and always reachable by keyboard. Hiding it behind
                  a hover state keeps the list calm; focus-visible keeps it accessible. */}
              <button
                onClick={(e) => void del(e, c.id, c.title)}
                aria-label={`Delete ${c.title}`}
                title="Delete conversation"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-500 opacity-0 transition group-hover:opacity-100 hover:bg-red-500/15 hover:text-red-400 focus-visible:opacity-100"
              >
                <TrashIcon className="h-3.5 w-3.5" />
              </button>
            </NavLink>
          ))
        )}
      </nav>

      {me?.role === "admin" && (
        <div className="space-y-1 border-t border-white/5 p-3">
          <SectionLink
            to="/insights"
            icon={<ChartIcon className="h-4 w-4" />}
            title="Insights"
            subtitle="Usage and content gaps"
            onNavigate={onNavigate}
          />
          <SectionLink
            to="/ai-config"
            icon={<BotIcon className="h-4 w-4" />}
            title="AI config"
            subtitle="Documents, categories, voice"
            onNavigate={onNavigate}
          />
          <SectionLink
            to="/settings"
            icon={<CogIcon className="h-4 w-4" />}
            title="Settings"
            subtitle="Users and organisation"
            onNavigate={onNavigate}
          />
        </div>
      )}
    </div>
  );
}

function SectionLink({
  to,
  icon,
  title,
  subtitle,
  onNavigate,
}: {
  to: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onNavigate?: () => void;
}) {
  return (
    <NavLink
      to={to}
      onClick={onNavigate}
      className={({ isActive }) =>
        `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
          isActive ? "bg-white/10" : "hover:bg-white/5"
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 ring-white/10 transition ${
              isActive
                ? "bg-white text-slate-900"
                : "bg-white/5 text-slate-400 group-hover:text-white"
            }`}
          >
            {icon}
          </span>
          <span className="min-w-0 flex-1">
            <span
              className={`block font-medium ${isActive ? "text-white" : "text-slate-200"}`}
            >
              {title}
            </span>
            <span className="block truncate text-[11px] text-slate-500">{subtitle}</span>
          </span>
        </>
      )}
    </NavLink>
  );
}
