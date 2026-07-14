import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { Api, askStream, type Citation, type Message } from "../api";
import SourcePanel from "../components/SourcePanel";
import { SkeletonRows, Spinner, TypingDots } from "../components/Loading";
import { BRAND, BotIcon, GentaboMark } from "../brand";
import { useConversations } from "../store/conversations";

interface Draft {
  text: string;
  citations: Citation[];
  abstained: boolean;
}

const EMPTY_DRAFT: Draft = { text: "", citations: [], abstained: false };

export default function Chat() {
  const { id: routeId } = useParams();
  const navigate = useNavigate();
  const { scope, add, refresh } = useConversations();

  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [verified, setVerified] = useState(false);
  const [source, setSource] = useState<Citation | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // The draft also lives in a ref.
  //
  // The bug this fixes: onDone used to append the finished answer to `messages` from
  // INSIDE a setDraft() updater. React StrictMode deliberately double-invokes state
  // updaters to surface impure ones -- so the side effect ran twice and every answer
  // appeared twice. Updaters must be pure; the finished text is read from this ref.
  const draftRef = useRef<Draft>(EMPTY_DRAFT);
  const bottom = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  // Set to the id of a conversation THIS component just created, so the load effect
  // below can tell that case apart from "the user clicked an existing conversation".
  const selfCreatedRef = useRef<string | null>(null);

  useEffect(() => {
    // Sending the first message creates the conversation and navigates to /chat/:id.
    // That id change fires this effect -- which used to reset the messages, clear the
    // draft, and re-fetch from the server. The fetch returned before the answer had
    // been persisted, so it wiped the question the user had just asked: the bubble
    // appeared, vanished, and only the reply came back.
    //
    // When we created the conversation ourselves, local state is already correct and
    // a stream is in flight. Do not touch either.
    if (routeId && selfCreatedRef.current === routeId) {
      selfCreatedRef.current = null;
      return;
    }

    setDraft(null);
    setError("");
    if (!routeId) {
      setMessages([]);
      return;
    }
    setLoading(true);
    void (async () => {
      try {
        const detail = await Api.conversation(routeId);
        setMessages(detail.messages);
      } catch {
        navigate("/chat", { replace: true }); // deleted, or not yours
      } finally {
        setLoading(false);
      }
    })();
  }, [routeId, navigate]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, draft]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const text = question.trim();
    if (!text || streaming) return;

    setError("");
    setQuestion("");
    setStreaming(true);
    draftRef.current = EMPTY_DRAFT;

    // Show the question immediately, BEFORE the round trip that creates the
    // conversation. Otherwise it only appears once the server has replied, and typing
    // into a new chat feels like shouting into a void.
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

    let convoId = routeId;
    try {
      if (!convoId) {
        const convo = await Api.createConversation(scope || null);
        convoId = convo.id;
        add(convo);
        // Tell the load effect this one is ours, so it leaves our state alone.
        selfCreatedRef.current = convo.id;
        // replace, not push: "back" should leave the chat, not return to a blank one
        navigate(`/chat/${convo.id}`, { replace: true });
      }
    } catch {
      setError("Could not start a conversation.");
      setStreaming(false);
      setDraft(null);
      return;
    }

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
        void refresh(); // the backend titles a conversation from its first question
      },
    });
  }

  const empty = messages.length === 0 && !draft && !loading;

  return (
    // A row: the thread column, then the source panel docked beside it.
    //
    // This wrapper is load-bearing. When the sidebar moved into the shell, Chat became
    // a plain vertical column -- so the panel, which is `lg:static` on desktop, flowed
    // in below the composer and appeared as a footer. It needs a horizontal axis to
    // dock into. min-h-0 lets the thread scroll instead of stretching the page.
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
          {loading && <SkeletonRows rows={3} />}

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
            className="max-h-40 min-h-12 flex-1 resize-y rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-900/5 disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-white/5"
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
      </div>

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
      <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-900 text-white dark:bg-slate-800">
        <BotIcon className="h-4.5 w-4.5" />
      </div>

      <div className="min-w-0 flex-1">
        {waiting ? (
          <TypingDots />
        ) : (
          /* A refusal is styled as information, not an error. Saying "I don't know" is
             the assistant working correctly and must not look like a failure. */
          <div
            className={`prose-answer max-w-none text-[15px] leading-relaxed ${
              message.abstained
                ? "rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200"
                : "text-slate-800 dark:text-slate-200"
            } ${streaming ? "ka-caret" : ""}`}
          >
            <ReactMarkdown>{message.content}</ReactMarkdown>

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
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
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
