import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import {
  Api,
  askStream,
  type Citation,
  type Doc,
  type Faithfulness,
  type Message,
  type Rating,
  type RetrievalTrace,
} from "../api";
import SourcePanel from "../components/SourcePanel";
import WhyPanel from "../components/WhyPanel";
import { SkeletonRows, Spinner, TypingDots } from "../components/Loading";
import {
  BRAND,
  BotIcon,
  CheckIcon,
  CopyIcon,
  GentaboMark,
  ThumbDownIcon,
  ThumbUpIcon,
} from "../brand";
import { useAuth } from "../auth";
import { useAIReadiness } from "../aiReadiness";
import { useConversations } from "../store/conversations";

interface Draft {
  text: string;
  citations: Citation[];
  abstained: boolean;
  trace: RetrievalTrace | null;
  faithfulness: Faithfulness | null;
  status: string | null; // current pipeline stage label, live
}

const EMPTY_DRAFT: Draft = {
  text: "",
  citations: [],
  abstained: false,
  trace: null,
  faithfulness: null,
  status: null,
};

export default function Chat() {
  const { id: routeId } = useParams();
  const navigate = useNavigate();
  const { scope, add, refresh } = useConversations();
  const {
    readiness,
    loading: checkingAI,
    error: readinessError,
    refresh: refreshAIReadiness,
  } = useAIReadiness();
  const { me } = useAuth();

  const [messages, setMessages] = useState<Message[]>([]);
  const [documents, setDocuments] = useState<Doc[] | null>(null);
  const [checkingDocuments, setCheckingDocuments] = useState(false);
  const [documentsError, setDocumentsError] = useState("");
  const [documentRetry, setDocumentRetry] = useState(0);
  const [question, setQuestion] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [verified, setVerified] = useState(false);
  const [source, setSource] = useState<Citation | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Retrieval traces are live-only -- they belong to the current turn's answers, keyed
  // by the local message id. Reloading a conversation from the DB shows the answers and
  // citations, but not the trace (which we do not persist).
  const [traces, setTraces] = useState<Record<string, RetrievalTrace>>({});
  const [faith, setFaith] = useState<Record<string, Faithfulness>>({});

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
    if (routeId || !readiness?.openai_api_key_configured) {
      setCheckingDocuments(false);
      return;
    }

    let active = true;
    setCheckingDocuments(true);
    setDocumentsError("");
    void Api.documents()
      .then((result) => {
        if (active) setDocuments(result);
      })
      .catch((err) => {
        if (active) {
          setDocumentsError(
            err instanceof Error ? err.message : "Could not check your documents.",
          );
        }
      })
      .finally(() => {
        if (active) setCheckingDocuments(false);
      });

    return () => {
      active = false;
    };
  }, [routeId, readiness?.openai_api_key_configured, documentRetry]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, draft]);

  const hasReadyDocument = documents?.some((document) => document.status === "ready") ?? false;
  const canAsk = readiness?.ready === true && (Boolean(routeId) || hasReadyDocument);
  const documentsProcessing =
    documents?.some(
      (document) => document.status === "pending" || document.status === "processing",
    ) ?? false;

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const text = question.trim();
    if (!text || streaming) return;
    if (checkingAI || !readiness?.ready) {
      setError(
        readinessError
          ? "AI setup could not be checked. Try again before asking a question."
          : "Configure the AI provider and required API keys in Settings before asking a question.",
      );
      return;
    }
    if (!routeId && !hasReadyDocument) {
      setError(
        documentsError
          ? "Could not check your documents. Try again before asking a question."
          : documentsProcessing
            ? "Your documents are still being prepared. Try again when indexing is complete."
            : "Upload and index a document before asking a question.",
      );
      return;
    }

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
      onStatus: (_stage, label) => {
        console.log("[onStatus]", label);
        update({ status: label });
      },
      onRetrieval: (trace) => update({ trace }),
      onToken: (t) => {
        // The first token means the answer is arriving -- drop the pre-answer status so
        // the dots give way to text. A later "verifying" status will set it again.
        const first = draftRef.current.text === "";
        update(first ? { text: t, status: null } : { text: draftRef.current.text + t });
      },
      onCitation: (c) => update({ citations: [...draftRef.current.citations, c] }),
      onFaithfulness: (f) => update({ faithfulness: f, status: null }),
      onAbstained: () => update({ abstained: true, status: null }),
      onError: (m) => setError(m),
      onDone: (info) => {
        const finished = draftRef.current;
        // Use the REAL server message id, so the thumbs buttons can target it and the
        // trace/faithfulness maps key off the same id a reload would produce.
        const aid = info.message_id;
        setMessages((prev) => [
          ...prev,
          {
            id: aid,
            role: "assistant",
            content: finished.text,
            abstained: finished.abstained,
            created_at: new Date().toISOString(),
            citations: finished.citations,
          },
        ]);
        if (finished.trace) {
          setTraces((prev) => ({ ...prev, [aid]: finished.trace! }));
        }
        if (finished.faithfulness) {
          setFaith((prev) => ({ ...prev, [aid]: finished.faithfulness! }));
        }
        setDraft(null);
        draftRef.current = EMPTY_DRAFT;
        setStreaming(false);
        void refresh(); // the backend titles a conversation from its first question
      },
    });
  }

  async function rate(id: string, next: Rating) {
    const current = messages.find((m) => m.id === id)?.rating ?? null;
    // Toggling the active rating clears it.
    const value: Rating = current === next ? null : next;
    // Optimistic: reflect the click immediately, revert if the server rejects it.
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, rating: value } : m)));
    try {
      await Api.rateMessage(id, value);
    } catch {
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, rating: current } : m)));
    }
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
              {!checkingAI && !readiness?.ready && (
                <div className="mx-auto mt-6 max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-5 text-left dark:border-amber-900/50 dark:bg-amber-950/30">
                  <h2 className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                    {readinessError ? "We couldn’t verify your AI setup" : "One quick setup before your first answer"}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-amber-900/80 dark:text-amber-200/90">
                    {readinessError
                      ? "Try checking again. AI features remain unavailable until the provider setup can be confirmed."
                      : me?.role === "admin"
                        ? "Add an OpenAI API key in Settings to get started. You can optionally add an Anthropic key to use Claude for answers."
                        : "Your organization administrator needs to add an OpenAI API key before you can start chatting. They can optionally add an Anthropic key to use Claude for answers."}
                  </p>
                  {me?.role === "admin" ? (
                    readinessError ? (
                      <button
                        type="button"
                        onClick={() => void refreshAIReadiness()}
                        className="mt-3 text-sm font-semibold text-amber-950 underline underline-offset-2 dark:text-amber-100"
                      >
                        Retry
                      </button>
                    ) : (
                      <Link
                        to="/settings"
                        className="mt-3 inline-flex rounded-lg bg-amber-900 px-3 py-2 text-sm font-semibold text-white transition hover:bg-amber-800 dark:bg-amber-200 dark:text-amber-950 dark:hover:bg-amber-100"
                      >
                        Set up AI provider
                      </Link>
                    )
                  ) : null}
                </div>
              )}
              {readiness?.openai_api_key_configured &&
                !checkingAI &&
                !checkingDocuments &&
                documentsError && (
                  <div
                    role="status"
                    className="mx-auto mt-6 max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-5 text-left dark:border-amber-900/50 dark:bg-amber-950/30"
                  >
                    <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                      Couldn’t check your documents
                    </p>
                    <p className="mt-1.5 text-sm text-amber-900/80 dark:text-amber-200/90">
                      {documentsError}
                    </p>
                    <button
                      type="button"
                      onClick={() => setDocumentRetry((count) => count + 1)}
                      className="mt-3 text-sm font-semibold text-amber-950 underline underline-offset-2 dark:text-amber-100"
                    >
                      Try again
                    </button>
                  </div>
                )}
              {readiness?.openai_api_key_configured &&
                !checkingAI &&
                !checkingDocuments &&
                !documentsError &&
                documents &&
                !hasReadyDocument && (
                  <div className="mx-auto mt-6 max-w-lg rounded-2xl border border-sky-200 bg-sky-50 p-5 text-left dark:border-sky-900/50 dark:bg-sky-950/30">
                    <h2 className="text-sm font-semibold text-sky-950 dark:text-sky-100">
                      {documentsProcessing
                        ? "Your documents are being prepared"
                        : documents.length === 0
                          ? "Your AI is ready for its first document"
                          : "Add a document to start chatting"}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-sky-900/80 dark:text-sky-200/90">
                      {me?.role === "admin"
                        ? documentsProcessing
                          ? "We’re indexing your files now. You can start chatting as soon as at least one document is ready."
                          : "Upload a document so Gentabo can answer questions using your organization’s information."
                        : "Ask your organization administrator to upload and index a document before you start chatting."}
                    </p>
                    {me?.role === "admin" && (
                      <Link
                        to="/ai-config"
                        className="mt-3 inline-flex rounded-lg bg-sky-900 px-3 py-2 text-sm font-semibold text-white transition hover:bg-sky-800 dark:bg-sky-200 dark:text-sky-950 dark:hover:bg-sky-100"
                      >
                        {documentsProcessing ? "View documents" : "Upload a document"}
                      </Link>
                    )}
                  </div>
                )}
            </div>
          )}

          <div className="space-y-7">
            {messages.map((m) => (
              <Bubble
                key={m.id}
                message={m}
                verified={verified}
                onCite={setSource}
                trace={traces[m.id]}
                faithfulness={faith[m.id]}
                onRate={rate}
              />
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
                trace={draft.trace ?? undefined}
                faithfulness={draft.faithfulness ?? undefined}
                status={draft.status}
              />
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="ka-enter mt-6 flex items-start gap-3 rounded-2xl border border-rose-200/80 bg-gradient-to-br from-rose-50 to-white p-4 shadow-sm dark:border-rose-900/50 dark:from-rose-950/50 dark:to-slate-950"
            >
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-200">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path strokeLinecap="round" d="M12 8v4m0 4h.01" />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-rose-950 dark:text-rose-100">
                  We couldn’t complete that request
                </p>
                <p className="mt-1 text-sm leading-6 text-rose-800/90 dark:text-rose-200/90">
                  {error}
                </p>
                {me?.role === "member" &&
                  (error.includes("API key") || error.includes("Settings")) && (
                    <p className="mt-1.5 text-xs text-rose-700/80 dark:text-rose-200/80">
                      Please ask your organization administrator to review the AI
                      provider settings.
                    </p>
                  )}
                {me?.role === "admin" &&
                  (error.includes("API key") || error.includes("Settings")) && (
                    <Link
                      to="/settings"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-rose-800 dark:bg-rose-200 dark:text-rose-950 dark:hover:bg-rose-100"
                    >
                      Review API key settings
                      <span aria-hidden="true">→</span>
                    </Link>
                  )}
              </div>
              <button
                type="button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
                className="rounded-lg p-1 text-rose-500 transition hover:bg-rose-100 hover:text-rose-800 dark:text-rose-300 dark:hover:bg-rose-900/60 dark:hover:text-rose-100"
              >
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-4 w-4"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" d="m5 5 10 10M15 5 5 15" />
                </svg>
              </button>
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
            disabled={
              streaming ||
              checkingAI ||
              (!routeId && checkingDocuments) ||
              !canAsk
            }
            placeholder={
              checkingAI
                ? "Checking AI setup…"
                : readiness?.ready
                  ? !routeId && checkingDocuments
                    ? "Checking your documents…"
                    : !routeId && !hasReadyDocument
                      ? "Upload a document to start chatting"
                      : "Ask a question…"
                  : "Set up your AI provider to start chatting"
            }
            className="max-h-40 min-h-12 flex-1 resize-y rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-900/5 disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-white/5"
          />
          <button
            type="submit"
            disabled={
              streaming ||
              checkingAI ||
              (!routeId && checkingDocuments) ||
              !canAsk ||
              !question.trim()
            }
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
  trace,
  faithfulness,
  onRate,
}: {
  message: Message;
  verified: boolean;
  onCite: (c: Citation) => void;
  streaming?: boolean;
  trace?: RetrievalTrace;
  faithfulness?: Faithfulness;
  onRate?: (id: string, rating: Rating) => void;
  status?: string | null;
}) {
  const [copied, setCopied] = useState(false);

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
          <div className="flex items-center gap-2.5">
            <TypingDots />
            {/* The live pipeline stage, so the wait reads as work in progress rather
                than a hang. Cross-fades (via key) as the backend moves between stages;
                falls back to "Working" before the first stage arrives, so there is
                always a label beside the dots. */}
            <span
              key={status || "working"}
              className="ka-enter text-sm font-medium text-slate-500 dark:text-slate-400"
            >
              {/* `||` not `??`: an empty string should still fall back to a word, so a
                  bare "…" can never render. */}
              {status || "Working"}…
            </span>
          </div>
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

        {/* Post-answer stage (e.g. "Verifying the sources"): the answer is already on
            screen, so this shows as a quiet line beneath it until the verdict lands. */}
        {status && !waiting && message.content && (
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
            <Spinner className="h-3 w-3" />
            {status}…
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

        {faithfulness && !message.abstained && !waiting && (
          <GroundingBadge faithfulness={faithfulness} />
        )}

        {trace && !waiting && <WhyPanel trace={trace} />}

        {/* Action row on a finished answer: copy always; thumbs only on a real answer
            (never a refusal -- its correctness is captured by the content-gap report --
            or a still-streaming draft). */}
        {!waiting && message.content && message.id !== "draft" && (
          <div className="mt-2.5 flex items-center gap-1">
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(message.content);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1600);
              }}
              aria-label="Copy answer"
              title={copied ? "Copied" : "Copy"}
              className={`grid h-7 w-7 place-items-center rounded-lg transition ${
                copied
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
              }`}
            >
              {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
            </button>

            {onRate && !message.abstained && (
              <>
                <button
                  onClick={() => onRate(message.id, "up")}
                  aria-label="Helpful"
                  title="Helpful"
                  className={`grid h-7 w-7 place-items-center rounded-lg transition ${
                    message.rating === "up"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
                  }`}
                >
                  <ThumbUpIcon className="h-4 w-4" filled={message.rating === "up"} />
                </button>
                <button
                  onClick={() => onRate(message.id, "down")}
                  aria-label="Not helpful"
                  title="Not helpful"
                  className={`grid h-7 w-7 place-items-center rounded-lg transition ${
                    message.rating === "down"
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
                  }`}
                >
                  <ThumbDownIcon className="h-4 w-4" filled={message.rating === "down"} />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The grounding verdict, from the post-answer faithfulness check.
 *
 * "Grounded" is a quiet reassurance; "Review" is the one that earns trust -- it admits
 * when the model may have stated something the sources don't back, rather than
 * presenting every answer as equally certain.
 */
function GroundingBadge({ faithfulness }: { faithfulness: Faithfulness }) {
  const [open, setOpen] = useState(false);

  if (faithfulness.grounded) {
    return (
      <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m5 12.5 4.5 4.5L19 7" />
        </svg>
        Every claim is backed by the sources
      </div>
    );
  }

  return (
    <div className="mt-2.5">
      <button
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-100 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-950/50"
      >
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 9v4M12 17h.01M10.3 4.3 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z" />
        </svg>
        {faithfulness.unsupported.length} claim
        {faithfulness.unsupported.length === 1 ? "" : "s"} may not be fully supported
      </button>
      {open && (
        <ul className="ka-enter mt-2 space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/40 dark:bg-amber-950/20">
          {faithfulness.unsupported.map((claim, i) => (
            <li
              key={i}
              className="flex gap-2 text-xs leading-relaxed text-amber-900 dark:text-amber-200/90"
            >
              <span className="text-amber-400">•</span>
              <span>{claim}</span>
            </li>
          ))}
          <li className="pt-1 text-[11px] text-amber-700/70 dark:text-amber-300/50">
            These statements couldn't be matched to the retrieved passages. Treat them
            with extra care, or check the sources above.
          </li>
        </ul>
      )}
    </div>
  );
}
