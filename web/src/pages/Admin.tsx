import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Api,
  type Category,
  type Doc,
  type Role,
  type SystemPromptPreview,
  type Tenant,
  type User,
} from "../api";
import { useAuth } from "../auth";
import Header from "../components/Header";
import { SkeletonRows, Spinner } from "../components/Loading";

type Tab = "documents" | "categories" | "users" | "voice";

const TABS: Tab[] = ["documents", "categories", "users", "voice"];

const input =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-slate-900 disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400 dark:disabled:bg-slate-900/60";
const primaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-40 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200";

export default function Admin() {
  const [tab, setTab] = useState<Tab>("documents");

  return (
    <div className="min-h-full bg-slate-50 dark:bg-slate-950">
      <Header
        left={
          <Link
            to="/chat"
            className="rounded-lg px-2 py-1 text-sm text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            ← Chat
          </Link>
        }
      />

      <div className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
        <nav className="mx-auto flex max-w-5xl gap-1 px-4 sm:px-6">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`-mb-px border-b-2 px-3 py-2.5 text-sm capitalize transition ${
                tab === t
                  ? "border-slate-900 font-medium text-slate-900 dark:border-white dark:text-white"
                  : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              {t}
            </button>
          ))}
        </nav>
      </div>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {tab === "documents" && <Documents />}
        {tab === "categories" && <Categories />}
        {tab === "users" && <Users />}
        {tab === "voice" && <Voice />}
      </main>
    </div>
  );
}

/* ---------------------------------------------------------------- documents */

function Documents() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState("");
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

  async function setCategory(docId: string, value: string) {
    setSavingId(docId);
    try {
      await Api.setDocumentCategory(docId, value || null);
      await load();
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-56 flex-1">
            <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Add documents
            </span>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept=".pdf,.docx,.pptx,.xlsx,.xlsm,.csv,.txt,.md,.png,.jpg,.jpeg,.webp,.tif,.tiff"
              disabled={uploading !== null}
              onChange={(e) => void upload(e.target.files)}
              className="block w-full cursor-pointer rounded-lg border border-slate-200 text-sm text-slate-600 file:mr-3 file:cursor-pointer file:rounded-l-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-white hover:file:bg-slate-800 disabled:opacity-50 dark:border-slate-700 dark:text-slate-400 dark:file:bg-white dark:file:text-slate-900"
            />
          </label>
          <label>
            <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Category
            </span>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={`${input} py-2.5`}
            >
              <option value="">Uncategorized</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-slate-400 dark:text-slate-600">
          PDF, Word, PowerPoint, Excel, CSV, text and images. Scanned PDFs and photos
          are read automatically with OCR — no need to convert them first.
        </p>

        {uploading && (
          <div className="ka-enter mt-3 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <Spinner className="h-3.5 w-3.5" />
            Uploading <span className="font-medium">{uploading}</span>…
          </div>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
      </Card>

      <Card>
        {loading ? (
          <SkeletonRows rows={3} />
        ) : docs.length === 0 ? (
          <Empty>No documents yet — the assistant has nothing to answer from.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs tracking-wide text-slate-400 uppercase dark:text-slate-600">
                <tr>
                  <th className="pb-2.5 font-medium">File</th>
                  <th className="pb-2.5 font-medium">Category</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 text-right font-medium">Chunks</th>
                  <th className="pb-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td className="max-w-xs py-3 pr-3">
                      <div
                        className="truncate font-medium text-slate-800 dark:text-slate-100"
                        title={d.filename}
                      >
                        {d.filename}
                      </div>
                      {d.error && (
                        <div className="mt-0.5 text-xs text-red-600 dark:text-red-400">
                          {d.error}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      {/* Editable inline: a document uploaded before its category
                          existed would otherwise be stranded as uncategorized, and
                          scoping a chat to that category would find nothing. */}
                      <div className="flex items-center gap-1.5">
                        <select
                          value={d.category_id ?? ""}
                          disabled={savingId === d.id}
                          onChange={(e) => void setCategory(d.id, e.target.value)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 outline-none transition hover:border-slate-300 focus:border-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        >
                          <option value="">Uncategorized</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        {savingId === d.id && (
                          <Spinner className="h-3.5 w-3.5 text-slate-400" />
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <Status status={d.status} />
                    </td>
                    <td className="py-3 pr-3 text-right text-slate-500 dark:text-slate-400">
                      {d.status === "ready" ? d.chunk_count : "—"}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      {d.status === "failed" && (
                        <button
                          onClick={async () => {
                            await Api.reingestDocument(d.id);
                            await load();
                          }}
                          className="mr-3 text-xs text-slate-600 hover:underline dark:text-slate-300"
                        >
                          Retry
                        </button>
                      )}
                      <button
                        onClick={async () => {
                          if (
                            !confirm(
                              `Delete ${d.filename}? The assistant will no longer use it.`,
                            )
                          )
                            return;
                          await Api.deleteDocument(d.id);
                          await load();
                        }}
                        className="text-xs text-red-600 hover:underline dark:text-red-400"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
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
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function load() {
    setCategories(await Api.categories());
  }

  useEffect(() => {
    void load().finally(() => setLoading(false));
  }, []);

  return (
    <Card>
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
        className="mb-4 flex gap-2"
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New category"
          required
          disabled={adding}
          className={`flex-1 ${input}`}
        />
        <button disabled={adding || !name.trim()} className={`min-w-20 ${primaryBtn}`}>
          {adding ? <Spinner className="h-4 w-4" /> : "Add"}
        </button>
      </form>
      {error && <ErrorNote>{error}</ErrorNote>}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : categories.length === 0 ? (
        <Empty>No categories. Documents can still be uploaded without one.</Empty>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2.5">
              <span className="text-slate-800 dark:text-slate-100">{c.name}</span>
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
                  className="text-xs text-red-600 hover:underline dark:text-red-400"
                >
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* -------------------------------------------------------------------- users */

function Users() {
  const { me } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [issued, setIssued] = useState<{ email: string; password: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function load() {
    setUsers(await Api.users());
  }

  useEffect(() => {
    void load().finally(() => setLoading(false));
  }, []);

  return (
    <section className="space-y-4">
      <Card>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            setAdding(true);
            try {
              const res = await Api.createUser(email, role);
              setIssued({ email: res.user.email, password: res.temporary_password });
              setEmail("");
              await load();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not add user.");
            } finally {
              setAdding(false);
            }
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            type="email"
            required
            value={email}
            disabled={adding}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            className={`min-w-56 flex-1 ${input}`}
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className={input}
          >
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
          <button disabled={adding} className={`min-w-24 ${primaryBtn}`}>
            {adding ? <Spinner className="h-4 w-4" /> : "Add user"}
          </button>
        </form>
        {error && <ErrorNote>{error}</ErrorNote>}

        {/* The password is generated server-side and never stored in readable form,
            so this is the only moment it can be shown. */}
        {issued && (
          <div className="ka-enter mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900/50 dark:bg-amber-950/30">
            <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
              Temporary password for {issued.email}
            </p>
            <code className="mt-1.5 block rounded-lg bg-white px-3 py-2 font-mono text-sm text-slate-900 ring-1 ring-amber-200 dark:bg-slate-900 dark:text-slate-100 dark:ring-amber-900/50">
              {issued.password}
            </code>
            <p className="mt-2 text-xs text-amber-800 dark:text-amber-300/80">
              Shown once — it is not stored and cannot be shown again. They must change
              it at first sign-in.
            </p>
            <button
              onClick={() => setIssued(null)}
              className="mt-2 text-xs font-medium text-amber-900 underline dark:text-amber-200"
            >
              I've saved it
            </button>
          </div>
        )}
      </Card>

      <Card>
        {loading ? (
          <SkeletonRows rows={2} />
        ) : (
          <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {users.map((u) => (
              <li key={u.id} className="flex items-center justify-between py-3">
                <div className="min-w-0">
                  <span className="text-slate-800 dark:text-slate-100">{u.email}</span>
                  <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {u.role}
                  </span>
                  {u.must_change_password && (
                    <span className="ml-2 text-xs text-amber-600 dark:text-amber-400">
                      password not yet set
                    </span>
                  )}
                </div>
                {u.id !== me?.id &&
                  (removingId === u.id ? (
                    <Spinner className="h-4 w-4 text-slate-400" />
                  ) : (
                    <button
                      onClick={async () => {
                        if (!confirm(`Remove ${u.email}?`)) return;
                        setRemovingId(u.id);
                        try {
                          await Api.deleteUser(u.id);
                          await load();
                        } catch (err) {
                          alert(
                            err instanceof Error ? err.message : "Could not remove user.",
                          );
                        } finally {
                          setRemovingId(null);
                        }
                      }}
                      className="text-xs text-red-600 hover:underline dark:text-red-400"
                    >
                      Remove
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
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

  const area = `mt-3 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-white/5`;

  return (
    <section className="space-y-4">
      <Card>
        <H2>Voice &amp; persona</H2>
        <Sub>
          How the assistant should sound — tone, character, house style, phrases to
          prefer or avoid.
        </Sub>
        <textarea
          value={voice}
          onChange={(e) => {
            setVoice(e.target.value);
            setSaved(false);
          }}
          rows={8}
          placeholder="e.g. Warm and direct. Speak like a senior colleague, not a manual. Short paragraphs. No corporate filler."
          className={`${area} font-mono`}
        />

        <div className="mt-6">
          <H2>When the answer isn't in the documents</H2>
          <Sub>
            Sent verbatim when nothing relevant is found. No model is called, so this is
            exactly what the user sees.
          </Sub>
          <textarea
            value={abstention}
            onChange={(e) => {
              setAbstention(e.target.value);
              setSaved(false);
            }}
            rows={3}
            className={area}
          />
        </div>

        <div className="mt-4 flex items-center gap-3">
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
            className={`min-w-24 ${primaryBtn}`}
          >
            {saving ? <Spinner className="h-4 w-4" /> : "Save"}
          </button>
          {saved && (
            <span className="ka-enter text-xs text-emerald-600 dark:text-emerald-400">
              Saved.
            </span>
          )}
        </div>
      </Card>

      {/*
        The grounding rules are shown but not editable. An admin who could edit them
        could delete the honesty behavior without realising it -- and nothing would
        fail loudly. Showing them builds trust; locking them protects the guarantee.
      */}
      <Card>
        <H2>
          Grounding rules
          <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            read-only
          </span>
        </H2>
        <Sub>
          Always sent, ahead of your voice. These keep the assistant answering only from
          your documents — they cannot be edited away.
        </Sub>
        <pre className="mt-3 max-h-56 overflow-y-auto rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed whitespace-pre-wrap text-slate-600 ring-1 ring-slate-100 dark:bg-slate-950 dark:text-slate-400 dark:ring-slate-800">
          {preview.grounding_rules}
        </pre>
      </Card>

      <Card>
        <H2>Model</H2>
        <dl className="mt-3 grid grid-cols-2 gap-y-2.5 text-sm sm:grid-cols-4">
          <dt className="text-slate-500 dark:text-slate-400">Provider</dt>
          <dd className="text-slate-800 dark:text-slate-100">{preview.provider}</dd>
          <dt className="text-slate-500 dark:text-slate-400">Model</dt>
          <dd className="text-slate-800 dark:text-slate-100">{preview.model}</dd>
          <dt className="text-slate-500 dark:text-slate-400">Citations</dt>
          <dd
            className={
              preview.verified_citations
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-amber-700 dark:text-amber-400"
            }
          >
            {preview.verified_citations ? "Verified spans" : "Model-attributed"}
          </dd>
          <dt className="text-slate-500 dark:text-slate-400">Relevance floor</dt>
          <dd className="text-slate-800 dark:text-slate-100">{preview.dense_floor}</dd>
        </dl>
        {!preview.verified_citations && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            This provider has no citation API, so the assistant names the source it
            believes it used. Switching <code>LLM_PROVIDER</code> to Anthropic returns
            verified quotes with exact offsets in the source.
          </p>
        )}
      </Card>
    </section>
  );
}

/* --------------------------------------------------------------------- misc */

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      {children}
    </div>
  );
}

function H2({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{children}</h2>
  );
}

function Sub({ children }: { children: ReactNode }) {
  return (
    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
      {children}
    </p>
  );
}

function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p className="ka-enter mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
      {children}
    </p>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="py-8 text-center text-sm text-slate-400 dark:text-slate-600">
      {children}
    </p>
  );
}
