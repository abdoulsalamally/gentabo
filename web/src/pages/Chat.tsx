import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import {
  Api,
  askStream,
  type Category,
  type Citation,
  type Conversation,
  type Message,
} from "../api";
import { Link } from "react-router-dom";
import SourcePanel from "../components/SourcePanel";
import Header from "../components/Header";
import { SkeletonRows, Spinner, TypingDots } from "../components/Loading";
import { useAuth } from "../auth";
import { BRAND, BotIcon, GentaboMark, SlidersIcon } from "../brand";

interface Draft {
  text: string;
  citations: Citation[];
  abstained: boolean;
}

const EMPTY_DRAFT: Draft = { text: "", citations: [], abstained: false };

export default function Chat() {
  const { me } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [scope, setScope] = useState("");

  const [question, setQuestion] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [verified, setVerified] = useState(false);
  const [source, setSource] = useState<Citation | null>(null);
  const [sidebar, setSidebar] = useState(false);
  const [error, setError] = useState("");
  const [loadingThread, setLoadingThread] = useState(false);
  const [loadingList, setLoadingList] = useState(true);

  // The draft also lives in a ref.
  //
  // The bug this fixes: onDone used to append the finished answer to `messages` from
  // INSIDE a setDraft() updater. React StrictMode deliberately double-invokes state
  // updaters to surface impure ones -- so the side effect ran twice and every answer
  // appeared twice. Updaters must be pure; the finished text is read from this ref.
  const draftRef = useRef<Draft>(EMPTY_DRAFT);

  const bottom = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    void (async () => {
      const [convos, cats] = await Promise.all([Api.conversations(), Api.categories()]);
      setConversations(convos);
      setCategories(cats);
      setLoadingList(false);
    })();
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, draft]);

  const open = useCallback(async (id: string) => {
    setActiveId(id);
    setSidebar(false);
    setDraft(null);
    setError("");
    setLoadingThread(true);
    try {
      const detail = await Api.conversation(id);
      setMessages(detail.messages);
    } finally {
      setLoadingThread(false);
    }
  }, []);

  function startNew() {
    setActiveId(null);
    setMessages([]);
    setDraft(null);
    setSidebar(false);
    setError("");
    composer.current?.focus();
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const text = question.trim();
    if (!text || streaming) return;

    setError("");
    setQuestion("");
    setStreaming(true);
    draftRef.current = EMPTY_DRAFT;

    let convoId = activeId;
    try {
      if (!convoId) {
        const convo = await Api.createConversation(scope || null);
        convoId = convo.id;
        setActiveId(convo.id);
        setConversations((prev) => [convo, ...prev]);
      }
    } catch {
      setError("Could not start a conversation.");
      setStreaming(false);
      return;
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: "user",
        content: text,
        abstained: false,
        created_at: new Date().toISOString(),
        citations: [],
      },
    ]);
    setDraft(EMPTY_DRAFT);

    const update = (patch: Partial<Draft>) => {
      draftRef.current = { ...draftRef.current, ...patch };
      setDraft(draftRef.current);
    };

    await askStream(convoId, text, {
      onMeta: (meta) => setVerified(meta.verified_citations),
      onToken: (t) => update({ text: draftRef.current.text + t }),
      onCitation: (c) => update({ citations: [...draftRef.current.citations, c] }),
      onAbstained: () => update({ abstained: true }),
      onError: (m) => setError(m),
      onDone: () => {
        const finished = draftRef.current;
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: finished.text,
            abstained: finished.abstained,
            created_at: new Date().toISOString(),
            citations: finished.citations,
          },
        ]);
        setDraft(null);
        draftRef.current = EMPTY_DRAFT;
        setStreaming(false);
        void Api.conversations().then(setConversations);
      },
    });
  }

  const empty = messages.length === 0 && !draft && !loadingThread;

  return (
    <div className="flex h-full bg-slate-50 dark:bg-slate-950">
      {/* ---------------------------------------------------------- sidebar */}
      <div
        className={`fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm transition-opacity lg:hidden ${
          sidebar ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setSidebar(false)}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-800 bg-slate-950 text-slate-300 transition-transform duration-200 lg:static lg:translate-x-0 dark:border-slate-800 ${
          sidebar ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-2.5 px-4 pt-5 pb-4">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-white text-slate-900">
            <GentaboMark className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-white">{BRAND.name}</div>
            {/* The tagline sits here -- the organisation is account context and lives
                in the profile menu, next to the identity it qualifies. */}
            <div className="truncate text-[11px] text-slate-500">{BRAND.tagline}</div>
          </div>
        </div>

        <div className="px-3 pb-3">
          <button
            onClick={startNew}
            className="flex w-full items-center gap-2 rounded-xl bg-white/5 px-3 py-2.5 text-sm font-medium text-white ring-1 ring-white/10 transition hover:bg-white/10"
          >
            <span className="text-base leading-none">+</span> New chat
          </button>
        </div>

        <div className="px-3 pb-3">
          <label className="mb-1.5 block text-[11px] font-medium tracking-wide text-slate-500 uppercase">
            Scope
          </label>
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            disabled={activeId !== null}
            title={
              activeId
                ? "Scope is fixed for an existing conversation. Start a new chat to change it."
                : undefined
            }
            className="w-full rounded-lg bg-white/5 px-2.5 py-2 text-sm text-slate-200 ring-1 ring-white/10 outline-none transition focus:ring-white/25 disabled:opacity-40"
          >
            <option value="">All documents</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
          {loadingList ? (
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
              <button
                key={c.id}
                onClick={() => void open(c.id)}
                className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-sm transition ${
                  c.id === activeId
                    ? "bg-white/10 text-white"
                    : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
                }`}
                title={c.title}
              >
                <span className="truncate">{c.title}</span>
              </button>
            ))
          )}
        </nav>

        {/* Admin lives at the foot of the sidebar: it is a destination you go to
            deliberately and leave again, not an account action. Keeping it out of the
            profile menu also stops that menu becoming a junk drawer. */}
        {me?.role === "admin" && (
          <div className="border-t border-white/5 p-3">
            <Link
              to="/admin"
              className="group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white"
            >
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/5 text-slate-400 ring-1 ring-white/10 transition group-hover:bg-white/10 group-hover:text-white">
                <SlidersIcon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-slate-200 group-hover:text-white">
                  Admin
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  Documents, users, voice
                </span>
              </span>
              <span className="text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-slate-400">
                →
              </span>
            </Link>
          </div>
        )}
      </aside>

      {/* ----------------------------------------------------------- thread */}
      <main className="flex min-w-0 flex-1 flex-col">
        <Header
          left={
            <button
              onClick={() => setSidebar(true)}
              className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              ☰
            </button>
          }
        />

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
            {loadingThread && <SkeletonRows rows={3} />}

            {empty && (
              <div className="mt-20 text-center">
                <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-slate-900 text-white shadow-lg shadow-slate-900/10 dark:bg-white dark:text-slate-900">
                  <GentaboMark className="h-8 w-8" />
                </div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  {BRAND.longTagline}
                </h1>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                  Answers come only from the material uploaded here — with the source
                  attached. If it isn't in there, I'll tell you so rather than guess.
                </p>
              </div>
            )}

            <div className="space-y-7">
              {messages.map((m) => (
                <Bubble key={m.id} message={m} verified={verified} onCite={setSource} />
              ))}

              {draft && (
                <Bubble
                  message={{
                    id: "draft",
                    role: "assistant",
                    content: draft.text,
                    abstained: draft.abstained,
                    created_at: "",
                    citations: draft.citations,
                  }}
                  verified={verified}
                  onCite={setSource}
                  streaming={streaming}
                />
              )}
            </div>

            {error && (
              <div className="ka-enter mt-6 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            )}

            <div ref={bottom} className="h-4" />
          </div>
        </div>

        <div className="border-t border-slate-200 bg-white px-4 py-4 sm:px-6 dark:border-slate-800 dark:bg-slate-950">
          <form onSubmit={send} className="mx-auto flex max-w-3xl items-end gap-2">
            <textarea
              ref={composer}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={1}
              disabled={streaming}
              placeholder="Ask a question…"
              className="max-h-40 min-h-12 flex-1 resize-y rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-900/5 disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-white/5 dark:disabled:bg-slate-900/60"
            />
            <button
              type="submit"
              disabled={streaming || !question.trim()}
              className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-900 text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-30 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
              aria-label="Send"
            >
              {streaming ? <Spinner /> : <span className="text-lg leading-none">↑</span>}
            </button>
          </form>
          <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-slate-400 dark:text-slate-600">
            Answers are drawn only from your uploaded documents.
          </p>
        </div>
      </main>

      {source && (
        <SourcePanel citation={source} verified={verified} onClose={() => setSource(null)} />
      )}
    </div>
  );
}

function Bubble({
  message,
  verified,
  onCite,
  streaming,
}: {
  message: Message;
  verified: boolean;
  onCite: (c: Citation) => void;
  streaming?: boolean;
}) {
  if (message.role === "user") {
    return (
      <div className="ka-enter flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-slate-900 px-4 py-2.5 text-sm leading-relaxed text-white shadow-sm dark:bg-slate-800">
          {message.content}
        </div>
      </div>
    );
  }

  const waiting = streaming && !message.content;

  return (
    <div className="ka-enter flex gap-3">
      {/* The speaker's face, not the company's monogram: in a thread the avatar says
          WHO is talking. A lettermark there reads as branding, not a participant. */}
      <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-900 text-white dark:bg-slate-800">
        <BotIcon className="h-4.5 w-4.5" />
      </div>

      <div className="min-w-0 flex-1">
        {waiting ? (
          <TypingDots />
        ) : (
          /* A refusal is styled as information, not an error. Saying "I don't know"
             is the assistant working correctly and must not look like a failure. */
          <div
            className={`prose-answer max-w-none text-[15px] leading-relaxed ${
              message.abstained
                ? "rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200"
                : "text-slate-800 dark:text-slate-200"
            } ${streaming ? "ka-caret" : ""}`}
          >
            <ReactMarkdown>{message.content}</ReactMarkdown>

            {/* The "what now" lives in the UI, not in the model's sentence. It keeps
                the refusal itself short and certain, while still giving the user a
                next step -- and it costs no tokens, because no model ran. */}
            {message.abstained && (
              <p className="mt-2 text-xs text-amber-800/70 dark:text-amber-300/60">
                Try rephrasing, or ask an administrator to add the source document.
              </p>
            )}
          </div>
        )}

        {message.citations.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-400 dark:text-slate-600">Sources</span>
            {message.citations.map((c, i) => {
              const name = c.filename ?? c.source_filename ?? "source";
              return (
                <button
                  key={c.id ?? `${name}-${i}`}
                  onClick={() => onCite(c)}
                  className={`max-w-64 truncate rounded-full border px-2.5 py-1 text-xs transition ${
                    verified
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                      : "border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                  title={
                    verified
                      ? "Verified quote from the source"
                      : "The assistant says it used this source"
                  }
                >
                  {name}
                  {c.page_no != null && ` · p${c.page_no}`}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
