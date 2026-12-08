import { useState } from "react";
import { Outlet } from "react-router-dom";
import Header from "./Header";
import Sidebar from "./Sidebar";
import { ConversationsProvider } from "../store/conversations";
import { AIReadinessProvider } from "../aiReadiness";

/**
 * The app shell: sidebar + header, with the page rendered into it.
 *
 * Chat, AI config and Settings all live inside this -- so the sidebar never
 * disappears, and moving between them feels like changing rooms rather than leaving
 * the building.
 */
export default function Shell() {
  const [open, setOpen] = useState(false);

  return (
    <AIReadinessProvider>
      <ConversationsProvider>
        <div className="flex h-full bg-slate-50 dark:bg-slate-950">
          <div
            className={`fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm transition-opacity lg:hidden ${
              open ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
            onClick={() => setOpen(false)}
          />
          <aside
            className={`fixed inset-y-0 left-0 z-40 w-72 transition-transform duration-200 lg:static lg:translate-x-0 ${
              open ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>

          {/* min-h-0 + overflow-hidden: without them a flex child cannot scroll -- it
              just grows, and the page scrolls instead of the thread. */}
          <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <Header
              left={
                <button
                  onClick={() => setOpen(true)}
                  className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
                  aria-label="Open menu"
                >
                  ☰
                </button>
              }
            />
            <Outlet />
          </main>
        </div>
      </ConversationsProvider>
    </AIReadinessProvider>
  );
}
