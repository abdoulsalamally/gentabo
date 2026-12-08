import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Api } from "../api";
import { Spinner } from "../components/Loading";
import { AnimatedGentaboMark, BRAND } from "../brand";

const field =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-white/5";

export default function Signup() {
  const [organization, setOrganization] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const result = await Api.signup(organization, email, password);
      setSubmittedEmail(email);
      setMessage(result.message);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create your account.");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError("");
    try {
      const result = await Api.resendVerification(submittedEmail);
      setMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend the verification email.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-full place-items-center bg-white px-4 py-10 dark:bg-slate-950">
      <div className="w-full max-w-sm">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
            <AnimatedGentaboMark className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Create your workspace
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{BRAND.tagline}</p>
        </div>

        <form
          onSubmit={submit}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900"
        >
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Organization
            </span>
            <input
              required
              maxLength={200}
              autoComplete="organization"
              value={organization}
              onChange={(event) => setOrganization(event.target.value)}
              className={field}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Work email
            </span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={field}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Password
            </span>
            <input
              type="password"
              required
              minLength={10}
              maxLength={72}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 10 characters"
              className={field}
            />
          </label>

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}
          {message && (
            <div role="status" className="rounded-lg bg-emerald-50 px-3 py-3 text-xs leading-relaxed text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">
              <p>{message}</p>
              {submittedEmail && (
                <p className="mt-1">Check {submittedEmail} for your verification link.</p>
              )}
              {submittedEmail && (
                <button type="button" disabled={busy} onClick={() => void resend()} className="mt-2 font-medium underline disabled:opacity-50">
                  {busy ? "Sending…" : "Resend verification email"}
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            {busy && <Spinner className="h-4 w-4" />}
            {busy ? "Please wait…" : "Create account"}
          </button>
          <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
            We’ll email a verification link before activating your admin account.
          </p>
        </form>

        <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
          Already have an account?{" "}
          <Link to="/login" className="font-medium underline underline-offset-2">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
