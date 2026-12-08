import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Api,
  type Category,
  type Doc,
  type EvalResult,
  type SystemPromptPreview,
  type Tenant,
} from "../api";
import {
  BotIcon,
  EyeIcon,
  FileIcon,
  FolderIcon,
  GaugeIcon,
  ShieldIcon,
  SparkIcon,
  TrashIcon,
} from "../brand";
import DocumentViewer from "../components/DocumentViewer";
import FileBadge, { FormatChip } from "../components/FileBadge";
import { SkeletonRows, Spinner } from "../components/Loading";
import { useAIReadiness } from "../aiReadiness";
import {
  Card,
  Empty,
  ErrorNote,
  Page,
  StatTile,
  Tabs,
  btnCls,
  inputCls,
} from "../components/ui";

type Tab = "documents" | "categories" | "voice" | "evaluation";

export default function AIConfig() {
  const [tab, setTab] = useState<Tab>("documents");

  return (
    <Page
      title="AI config"
      subtitle="What the assistant knows, and how it speaks."
      aside={
        <Tabs
          active={tab}
          onChange={setTab}
          tabs={[
            { id: "documents", label: "Documents", icon: <FileIcon className="h-4 w-4" /> },
            {
              id: "categories",
              label: "Categories",
              icon: <FolderIcon className="h-4 w-4" />,
            },
            { id: "voice", label: "Voice", icon: <BotIcon className="h-4 w-4" /> },
            {
              id: "evaluation",
              label: "Evaluation",
              icon: <GaugeIcon className="h-4 w-4" />,
            },
          ]}
        />
      }
    >
      {tab === "documents" && <Documents />}
      {tab === "categories" && <Categories />}
      {tab === "voice" && <Voice />}
      {tab === "evaluation" && <Evaluation />}
    </Page>
  );
}

/* ---------------------------------------------------------------- documents */

function Documents() {
  const { readiness, loading: checkingAI } = useAIReadiness();
  const embeddingReady = readiness?.openai_api_key_configured === true;
  const [docs, setDocs] = useState<Doc[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState(""); // "" = All
  const [viewing, setViewing] = useState<Doc | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function load() {
    setDocs(await Api.documents());
  }

  useEffect(() => {
    void (async () => {
      await Promise.all([load(), Api.categories().then(setCategories)]);
      setLoading(false);
    })();
  }, []);

  // Ingestion runs in the background, so poll while anything is still working.
  const working = docs.some((d) => d.status === "pending" || d.status === "processing");
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => void load(), 2000);
    return () => clearInterval(timer);
  }, [working]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    if (!embeddingReady) {
      setError("Configure an OpenAI API key in Settings before uploading documents.");
      return;
    }
    setError("");
    try {
      for (const file of Array.from(files)) {
        setUploading(file.name);
        await Api.uploadDocument(file, categoryId || null);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const ready = docs.filter((d) => d.status === "ready");
  const failed = docs.filter((d) => d.status === "failed");
  const chunks = ready.reduce((n, d) => n + d.chunk_count, 0);

  // "" = All, "none" = uncategorized, otherwise a category id.
  const shown =
    filter === ""
      ? docs
      : filter === "none"
        ? docs.filter((d) => !d.category_id)
        : docs.filter((d) => d.category_id === filter);

  const uncategorized = docs.filter((d) => !d.category_id).length;

  const chips: { id: string; label: string; count: number }[] = [
    { id: "", label: "All", count: docs.length },
    ...categories.map((c) => ({
      id: c.id,
      label: c.name,
      count: docs.filter((d) => d.category_id === c.id).length,
    })),
    // Only offered when it would actually contain something -- otherwise it is a tab
    // that exists to be empty.
    ...(uncategorized > 0
      ? [{ id: "none", label: "Uncategorized", count: uncategorized }]
      : []),
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Documents" value={docs.length} />
        <StatTile label="Ready" value={ready.length} tone="good" />
        <StatTile
          label="Processing"
          value={docs.length - ready.length - failed.length}
          tone="busy"
        />
        <StatTile label="Passages indexed" value={chunks} />
      </div>

      <Card
        title="Add documents"
        subtitle="Scanned pages and photos are read automatically with OCR — no need to convert them first."
        icon={<FileIcon className="h-4 w-4" />}
      >
        {!embeddingReady && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
            <p className="font-semibold">
              {checkingAI ? "Checking AI setup…" : "OpenAI is needed to index documents"}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-amber-900/80 dark:text-amber-200/90">
              Add an OpenAI API key in Settings before uploading or reprocessing files.
            </p>
            {!checkingAI && (
              <Link to="/settings" className="mt-2 inline-flex text-xs font-semibold underline underline-offset-2">
                Configure API key
              </Link>
            )}
          </div>
        )}
        {/* Category first, file second -- deliberately.
            The picker used to sit beside the file input, and the browser's file dialog
            opens the instant you click Choose file. So the natural left-to-right reading
            order had you choosing the file before you'd chosen where it goes, and the
            upload started immediately. Putting the category above makes the decision
            unavoidable BEFORE the point of no return. */}
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Category
          </span>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={`w-full py-2.5 sm:max-w-xs ${inputCls}`}
          >
            <option value="">Uncategorized</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-slate-400 dark:text-slate-600">
            Applied to everything you upload next. You can change it later.
          </span>
        </label>

        <label className="mt-4 block">
          <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Files
          </span>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept=".pdf,.docx,.pptx,.xlsx,.xlsm,.csv,.txt,.md,.png,.jpg,.jpeg,.webp,.tif,.tiff"
            disabled={uploading !== null || !embeddingReady}
            onChange={(e) => void upload(e.target.files)}
            className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 py-3 text-sm text-slate-500 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:border-slate-400 hover:file:bg-slate-800 disabled:opacity-50 dark:border-slate-700 dark:text-slate-400 dark:file:bg-white dark:file:text-slate-900"
          />
        </label>

        {/* The accepted formats, shown rather than described. A row of colour-coded
            chips is read in a glance; a comma-separated sentence has to be parsed. */}
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          <FormatChip ext="pdf" />
          <FormatChip ext="docx" note="Word" />
          <FormatChip ext="xlsx" note="Excel" />
          <FormatChip ext="pptx" note="Slides" />
          <FormatChip ext="csv" />
          <FormatChip ext="png" note="Images" />
          <FormatChip ext="txt" note="Text" />
        </div>

        {uploading && (
          <div className="ka-enter mt-3 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <Spinner className="h-3.5 w-3.5" />
            Uploading <span className="font-medium">{uploading}</span>…
          </div>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
      </Card>

      {/* Category tabs. Horizontally scrollable rather than wrapping, so a tenant with
          fifteen categories doesn't push the document list off the screen. */}
      {!loading && docs.length > 0 && (
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {chips.map((c) => (
            <button
              key={c.id || "all"}
              onClick={() => setFilter(c.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition ${
                filter === c.id
                  ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              {c.label}
              <span
                className={`rounded-full px-1.5 text-xs tabular-nums ${
                  filter === c.id
                    ? "bg-white/20 text-white dark:bg-slate-900/10 dark:text-slate-900"
                    : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                }`}
              >
                {c.count}
              </span>
            </button>
          ))}
        </div>
      )}

      <Card padded={false}>
        {loading ? (
          <div className="p-5">
            <SkeletonRows rows={3} />
          </div>
        ) : docs.length === 0 ? (
          <Empty>No documents yet — the assistant has nothing to answer from.</Empty>
        ) : shown.length === 0 ? (
          <Empty>Nothing in this category yet.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {shown.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center gap-3 px-5 py-3.5 transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <FileBadge filename={d.filename} className="h-10 w-10" />

                <div className="min-w-40 flex-1">
                  <p
                    className="truncate text-sm font-medium text-slate-800 dark:text-slate-100"
                    title={d.filename}
                  >
                    {d.filename}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-600">
                    {d.status === "ready"
                      ? `${d.chunk_count} passages${d.page_count ? ` · ${d.page_count} pages` : ""}`
                      : d.status === "failed"
                        ? d.error
                        : "Reading the file…"}
                  </p>
                </div>

                <Status status={d.status} />

                <div className="flex items-center gap-1.5">
                  <select
                    value={d.category_id ?? ""}
                    disabled={savingId === d.id}
                    onChange={async (e) => {
                      setSavingId(d.id);
                      try {
                        await Api.setDocumentCategory(d.id, e.target.value || null);
                        await load();
                      } finally {
                        setSavingId(null);
                      }
                    }}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 outline-none transition hover:border-slate-300 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {savingId === d.id && <Spinner className="h-3.5 w-3.5 text-slate-400" />}
                </div>

                {d.status === "failed" && (
                  <button
                    disabled={!embeddingReady}
                    onClick={async () => {
                      await Api.reingestDocument(d.id);
                      await load();
                    }}
                    className="rounded-lg px-2 py-1 text-xs text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Retry
                  </button>
                )}

                <button
                  onClick={() => setViewing(d)}
                  aria-label={`View ${d.filename}`}
                  title="View"
                  className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <EyeIcon className="h-4 w-4" />
                </button>

                <button
                  onClick={async () => {
                    if (!confirm(`Delete ${d.filename}? The assistant will stop using it.`))
                      return;
                    await Api.deleteDocument(d.id);
                    await load();
                  }}
                  aria-label={`Delete ${d.filename}`}
                  title="Delete"
                  className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {viewing && (
        <DocumentViewer doc={viewing} onClose={() => setViewing(null)} />
      )}
    </>
  );
}

function Status({ status }: { status: Doc["status"] }) {
  if (status === "processing" || status === "pending") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
        <Spinner className="h-3 w-3" />
        {status === "pending" ? "queued" : "reading"}
      </span>
    );
  }
  const style =
    status === "ready"
      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
      : "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300";
  return <span className={`rounded-full px-2 py-0.5 text-xs ${style}`}>{status}</span>;
}

/* --------------------------------------------------------------- categories */

function Categories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function load() {
    const [cats, documents] = await Promise.all([Api.categories(), Api.documents()]);
    setCategories(cats);
    setDocs(documents);
  }

  useEffect(() => {
    void load().finally(() => setLoading(false));
  }, []);

  return (
    <Card
      title="Categories"
      subtitle="Group documents, then scope a conversation to one of them for narrower answers."
      icon={<FolderIcon className="h-4 w-4" />}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          setAdding(true);
          try {
            await Api.createCategory(name);
            setName("");
            await load();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not add category.");
          } finally {
            setAdding(false);
          }
        }}
        className="mb-5 flex gap-2"
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Export dossier"
          required
          disabled={adding}
          className={`flex-1 ${inputCls}`}
        />
        <button disabled={adding || !name.trim()} className={`min-w-20 ${btnCls}`}>
          {adding ? <Spinner className="h-4 w-4" /> : "Add"}
        </button>
      </form>
      {error && <ErrorNote>{error}</ErrorNote>}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : categories.length === 0 ? (
        <Empty>No categories yet. Documents work fine without one.</Empty>
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {categories.map((c) => {
            const count = docs.filter((d) => d.category_id === c.id).length;
            return (
              <li
                key={c.id}
                className="group flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 transition hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  <FolderIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                    {c.name}
                  </p>
                  <p className="text-xs text-slate-400 dark:text-slate-600">
                    {count} document{count === 1 ? "" : "s"}
                  </p>
                </div>
                {deletingId === c.id ? (
                  <Spinner className="h-4 w-4 text-slate-400" />
                ) : (
                  <button
                    onClick={async () => {
                      if (
                        !confirm(
                          `Delete "${c.name}"? Its documents stay, but become uncategorized.`,
                        )
                      )
                        return;
                      setDeletingId(c.id);
                      try {
                        await Api.deleteCategory(c.id);
                        await load();
                      } finally {
                        setDeletingId(null);
                      }
                    }}
                    aria-label={`Delete ${c.name}`}
                    className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-red-50 hover:text-red-600 focus-visible:opacity-100 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/* -------------------------------------------------------------------- voice */

function Voice() {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [preview, setPreview] = useState<SystemPromptPreview | null>(null);
  const [voice, setVoice] = useState("");
  const [abstention, setAbstention] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void (async () => {
      const [t, p] = await Promise.all([Api.tenant(), Api.systemPrompt()]);
      setTenant(t);
      setVoice(t.voice_prompt);
      setAbstention(t.abstention_message);
      setPreview(p);
    })();
  }, []);

  if (!tenant || !preview) {
    return (
      <Card>
        <SkeletonRows rows={4} />
      </Card>
    );
  }

  const area = `w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-900/5 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-white/5`;

  return (
    <>
      <Card
        title="Voice & persona"
        subtitle="How the assistant should sound — tone, character, house style, phrases to prefer or avoid."
        icon={<BotIcon className="h-4 w-4" />}
        action={
          <div className="flex items-center gap-3">
            {saved && (
              <span className="ka-enter text-xs text-emerald-600 dark:text-emerald-400">
                Saved.
              </span>
            )}
            <button
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  const t = await Api.updateTenant({
                    voice_prompt: voice,
                    abstention_message: abstention,
                  });
                  setTenant(t);
                  setPreview(await Api.systemPrompt());
                  setSaved(true);
                } finally {
                  setSaving(false);
                }
              }}
              className={`min-w-20 ${btnCls}`}
            >
              {saving ? <Spinner className="h-4 w-4" /> : "Save"}
            </button>
          </div>
        }
      >
        <textarea
          value={voice}
          onChange={(e) => {
            setVoice(e.target.value);
            setSaved(false);
          }}
          rows={7}
          placeholder="e.g. Warm and direct. Speak like a senior colleague, not a manual. Short paragraphs. No corporate filler."
          className={`${area} font-mono`}
        />

        <label className="mt-6 block">
          <span className="text-sm font-medium text-slate-900 dark:text-white">
            When the answer isn't in the documents
          </span>
          <span className="mt-0.5 mb-3 block text-xs text-slate-500 dark:text-slate-400">
            Sent word for word. No model is called, so this is exactly what the user sees.
          </span>
          <textarea
            value={abstention}
            onChange={(e) => {
              setAbstention(e.target.value);
              setSaved(false);
            }}
            rows={2}
            className={area}
          />
        </label>
      </Card>

      {/*
        The grounding rules are shown but not editable. An admin who could edit them
        could delete the honesty behaviour without realising it -- and nothing would
        fail loudly. Showing them builds trust; locking them protects the guarantee.
      */}
      <Card
        title="Grounding rules"
        subtitle="Always sent, ahead of your voice. They keep the assistant answering only from your documents — and cannot be edited away."
        icon={<ShieldIcon className="h-4 w-4" />}
        action={
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            read-only
          </span>
        }
      >
        <pre className="max-h-56 overflow-y-auto rounded-xl bg-slate-50 p-4 text-xs leading-relaxed whitespace-pre-wrap text-slate-600 ring-1 ring-slate-100 dark:bg-slate-950 dark:text-slate-400 dark:ring-slate-800">
          {preview.grounding_rules}
        </pre>
      </Card>

      <Card title="Model" icon={<SparkIcon className="h-4 w-4" />}>
        <div className="grid gap-3 sm:grid-cols-4">
          <StatTile label="Provider" value={preview.provider} />
          <StatTile label="Model" value={preview.model} />
          <StatTile
            label="Citations"
            value={preview.verified_citations ? "Verified" : "Attributed"}
            tone={preview.verified_citations ? "good" : "bad"}
          />
          <StatTile label="Relevance floor" value={preview.dense_floor} />
        </div>

        {!preview.verified_citations && (
          <p className="mt-4 rounded-lg bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            This provider has no citation API, so the assistant names the source it
            believes it used. Set <code>LLM_PROVIDER=anthropic</code> to get verified
            quotes with exact offsets in the source text.
          </p>
        )}
      </Card>
    </>
  );
}

/* --------------------------------------------------------------- evaluation */

const EVAL_PLACEHOLDER = `Paste one test per line, as JSON.
"expect" is the filename that should be retrieved, or null if the answer isn't in your documents:

{"question": "What is the FOB price per kg?", "expect": "Export dossier.pdf"}
{"question": "What is our parental leave policy?", "expect": null}`;

function Evaluation() {
  const { readiness, loading: checkingAI } = useAIReadiness();
  const embeddingReady = readiness?.openai_api_key_configured === true;
  const [text, setText] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<EvalResult | null>(null);
  const [error, setError] = useState("");

  async function run() {
    setError("");
    const cases: { question: string; expect: string | null }[] = [];
    for (const [n, line] of text.split("\n").entries()) {
      const s = line.trim();
      if (!s) continue;
      try {
        const o = JSON.parse(s);
        if (!o.question) throw new Error();
        cases.push({ question: String(o.question), expect: o.expect ?? null });
      } catch {
        setError(`Line ${n + 1} isn't valid: ${s.slice(0, 60)}`);
        return;
      }
    }
    if (cases.length === 0) {
      setError("Add at least one test.");
      return;
    }
    setRunning(true);
    try {
      setResult(await Api.evaluate(cases));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <Card
        title="Measure accuracy on your documents"
        subtitle="Ask real questions with the file that should answer each one. The harness reports how often the right source is retrieved, how often it wrongly refuses, and how often it correctly refuses — then recommends a relevance floor."
        icon={<GaugeIcon className="h-4 w-4" />}
        action={
          <button disabled={running || checkingAI || !embeddingReady} onClick={run} className={`min-w-24 ${btnCls}`}>
            {running ? <Spinner className="h-4 w-4" /> : "Run"}
          </button>
        }
      >
        {!embeddingReady && (
          <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            Retrieval evaluation uses OpenAI embeddings. Configure an OpenAI API key in{" "}
            <Link to="/settings" className="font-semibold underline underline-offset-2">
              Settings
            </Link>{" "}
            to run it.
          </p>
        )}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={7}
          placeholder={EVAL_PLACEHOLDER}
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 font-mono text-[13px] outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-900/5 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-white/5"
        />
        {error && <ErrorNote>{error}</ErrorNote>}
      </Card>

      {result && <EvalReport result={result} />}
    </>
  );
}

function EvalReport({ result }: { result: EvalResult }) {
  const m = result.metrics;
  const overlap = result.recommended_floor === null;

  return (
    <>
      <Card title="Results" icon={<GaugeIcon className="h-4 w-4" />}>
        <div className="grid gap-3 sm:grid-cols-3">
          <StatTile
            label={`Recall — right source retrieved (of ${result.counts.answerable})`}
            value={`${Math.round(m.recall * 100)}%`}
            tone={m.recall >= 0.9 ? "good" : m.recall >= 0.7 ? "neutral" : "bad"}
          />
          <StatTile
            label={`Wrongly refused (of ${result.counts.answerable})`}
            value={m.wrongly_refused_n}
            tone={m.wrongly_refused_n === 0 ? "good" : "bad"}
          />
          <StatTile
            label={`Correctly refused (of ${result.counts.unanswerable})`}
            value={m.correctly_refused_n}
            tone={
              m.correctly_refused_n === result.counts.unanswerable ? "good" : "neutral"
            }
          />
        </div>

        <div
          className={`mt-4 rounded-xl px-4 py-3 text-sm ${
            overlap
              ? "bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
              : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
          }`}
        >
          {overlap ? (
            <>
              <strong>No clean threshold exists for this set.</strong> Some answerable
              and unanswerable questions score in the same range, so any floor either
              leaks or over-refuses. That points at retrieval quality — chunking or the
              documents themselves — not the threshold.
            </>
          ) : (
            <>
              <strong>Recommended relevance floor: {result.recommended_floor}</strong>{" "}
              {result.recommended_floor === result.current_floor
                ? "— which is what you're already using."
                : `— you're currently on ${result.current_floor}. Set RETRIEVAL_DENSE_FLOOR to change it.`}
            </>
          )}
        </div>
      </Card>

      <Card
        title="Threshold sweep"
        subtitle="How each candidate floor would score this set. The best floor refuses everything unanswerable while wrongly refusing nothing."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs tracking-wide text-slate-400 uppercase dark:text-slate-600">
              <tr>
                <th className="pb-2 font-medium">Floor</th>
                <th className="pb-2 font-medium">Answered ✓</th>
                <th className="pb-2 font-medium">Wrongly refused</th>
                <th className="pb-2 font-medium">Correctly refused</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {result.sweep.map((s) => (
                <tr
                  key={s.floor}
                  className={
                    s.floor === result.recommended_floor
                      ? "bg-emerald-50/60 dark:bg-emerald-950/20"
                      : ""
                  }
                >
                  <td className="py-2 font-medium tabular-nums text-slate-800 dark:text-slate-100">
                    {s.floor.toFixed(2)}
                    {s.is_current && (
                      <span className="ml-1.5 text-xs font-normal text-slate-400">
                        current
                      </span>
                    )}
                    {s.floor === result.recommended_floor && (
                      <span className="ml-1.5 text-xs font-normal text-emerald-600 dark:text-emerald-400">
                        recommended
                      </span>
                    )}
                  </td>
                  <td className="py-2 tabular-nums text-slate-600 dark:text-slate-400">
                    {s.answered_ok}/{result.counts.answerable}
                  </td>
                  <td
                    className={`py-2 tabular-nums ${
                      s.wrongly_refused > 0
                        ? "text-red-600 dark:text-red-400"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {s.wrongly_refused}/{result.counts.answerable}
                  </td>
                  <td className="py-2 tabular-nums text-slate-600 dark:text-slate-400">
                    {s.correctly_refused}/{result.counts.unanswerable}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Per-question" padded={false}>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {result.cases.map((c, i) => (
            <li key={i} className="flex items-start gap-3 px-5 py-3">
              <Verdict verdict={c.verdict} />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-slate-800 dark:text-slate-100">{c.question}</p>
                <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-600">
                  {c.expect ? `expected ${c.expect}` : "expected a refusal"} · best match{" "}
                  {c.best_dense.toFixed(2)} · keyword {c.best_lexical.toFixed(2)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function Verdict({ verdict }: { verdict: EvalResult["cases"][number]["verdict"] }) {
  const map = {
    ok: { label: "OK", cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" },
    miss: { label: "Miss", cls: "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300" },
    wrongly_refused: {
      label: "Wrongly refused",
      cls: "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300",
    },
    leaked: {
      label: "Leaked",
      cls: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
    },
  } as const;
  const v = map[verdict];
  return (
    <span
      className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${v.cls}`}
    >
      {v.label}
    </span>
  );
}
