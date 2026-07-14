import { useEffect, useState } from "react";
import { Api, type Role, type Tenant, type User } from "../api";
import { useAuth } from "../auth";
import { CogIcon, TrashIcon, UsersIcon } from "../brand";
import { SkeletonRows, Spinner } from "../components/Loading";
import { Card, Empty, ErrorNote, Page, btnCls, inputCls } from "../components/ui";

export default function Settings() {
  return (
    <Page title="Settings" subtitle="Who can use the assistant, and who they belong to.">
      <Users />
      <Organisation />
    </Page>
  );
}

/* -------------------------------------------------------------------- users */

function initials(email: string): string {
  const name = email.split("@")[0] ?? "";
  const parts = name.split(/[._-]+/).filter(Boolean);
  return (
    parts.length >= 2 ? parts[0][0] + parts[1][0] : name.slice(0, 2) || "?"
  ).toUpperCase();
}

function Users() {
  const { me } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [issued, setIssued] = useState<{ email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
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
    <>
      <Card
        title="Invite a user"
        subtitle="There is no self-signup. You create the account and hand over a one-time password."
        icon={<UsersIcon className="h-4 w-4" />}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            setAdding(true);
            try {
              const res = await Api.createUser(email, role);
              setIssued({ email: res.user.email, password: res.temporary_password });
              setCopied(false);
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
            className={`min-w-56 flex-1 ${inputCls}`}
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className={inputCls}
          >
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
          <button disabled={adding} className={`min-w-28 ${btnCls}`}>
            {adding ? <Spinner className="h-4 w-4" /> : "Create account"}
          </button>
        </form>

        <p className="mt-2.5 text-xs text-slate-400 dark:text-slate-600">
          Members can ask questions. Admins can also manage documents, users and the
          assistant's voice.
        </p>

        {error && <ErrorNote>{error}</ErrorNote>}

        {/* The password is generated server-side and never stored in readable form, so
            this is the only moment it can ever be shown. */}
        {issued && (
          <div className="ka-enter mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/30">
            <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
              One-time password for {issued.email}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="flex-1 rounded-lg bg-white px-3 py-2 font-mono text-sm text-slate-900 ring-1 ring-amber-200 dark:bg-slate-900 dark:text-slate-100 dark:ring-amber-900/50">
                {issued.password}
              </code>
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(issued.password);
                  setCopied(true);
                }}
                className="rounded-lg bg-amber-900 px-3 py-2 text-xs font-medium text-white transition hover:bg-amber-800 dark:bg-amber-200 dark:text-amber-950"
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="mt-2.5 text-xs text-amber-800 dark:text-amber-300/80">
              Shown once — it is not stored and cannot be shown again. They must change it
              at first sign-in.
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

      <Card title={`Users (${users.length})`} icon={<UsersIcon className="h-4 w-4" />} padded={false}>
        {loading ? (
          <div className="p-5">
            <SkeletonRows rows={2} />
          </div>
        ) : users.length === 0 ? (
          <Empty>No users.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {users.map((u) => (
              <li
                key={u.id}
                className="group flex items-center gap-3 px-5 py-3.5 transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-900 text-[11px] font-semibold text-white dark:bg-slate-700">
                  {initials(u.email)}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                    {u.email}
                    {u.id === me?.id && (
                      <span className="ml-2 text-xs font-normal text-slate-400">you</span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-600">
                    {u.must_change_password
                      ? "Has not signed in yet"
                      : `Joined ${new Date(u.created_at).toLocaleDateString()}`}
                  </p>
                </div>

                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs ${
                    u.role === "admin"
                      ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {u.role}
                </span>

                {u.id !== me?.id &&
                  (removingId === u.id ? (
                    <Spinner className="h-4 w-4 text-slate-400" />
                  ) : (
                    <button
                      onClick={async () => {
                        if (!confirm(`Remove ${u.email}? They lose access immediately.`))
                          return;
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
                      aria-label={`Remove ${u.email}`}
                      className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-red-50 hover:text-red-600 focus-visible:opacity-100 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/* ------------------------------------------------------------- organisation */

function Organisation() {
  const { refreshMe } = useAuth();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void Api.tenant().then((t) => {
      setTenant(t);
      setName(t.name);
    });
  }, []);

  if (!tenant) {
    return (
      <Card>
        <SkeletonRows rows={1} />
      </Card>
    );
  }

  return (
    <Card
      title="Organisation"
      subtitle="Shown in your profile menu. Documents and conversations are isolated to it."
      icon={<CogIcon className="h-4 w-4" />}
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSaved(false);
          }}
          className={`min-w-56 flex-1 ${inputCls}`}
        />
        <button
          disabled={saving || !name.trim() || name === tenant.name}
          onClick={async () => {
            setSaving(true);
            try {
              const t = await Api.updateTenant({ name });
              setTenant(t);
              await refreshMe(); // the header shows the name; keep it in step
              setSaved(true);
            } finally {
              setSaving(false);
            }
          }}
          className={`min-w-20 ${btnCls}`}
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
  );
}
