import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { Api, ApiError } from "../api";
import { useAuth } from "../auth";
import { Spinner } from "../components/Loading";
import { AnimatedGentaboMark, BRAND } from "../brand";

const field =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-white/5";

export default function Login() {
  const { me, login, refreshMe } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [unverified, setUnverified] = useState(false);
  const [resendMessage, setResendMessage] = useState("");
  const [busy, setBusy] = useState(false);

  // Accounts are created by an admin with a one-time password. The first sign-in
  // forces a change -- otherwise the temp password, which was read aloud or pasted
  // into a message, stays valid forever.
  const mustChange = me?.must_change_password ?? false;

  if (me && !mustChange) return <Navigate to="/chat" replace />;

  async function submitLogin(e: FormEvent) {
    e.preventDefault();
    setError("");
    setUnverified(false);
    setResendMessage("");
    setBusy(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Incorrect email or password.");
      setUnverified(err instanceof ApiError && err.status === 403);
    } finally {
      setBusy(false);
    }
  }

  async function resendVerification() {
    setBusy(true);
    setError("");
    try {
      const result = await Api.resendVerification(email);
      setResendMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend the verification email.");
    } finally {
      setBusy(false);
    }
  }

  async function submitChange(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (newPassword.length < 10) {
      setError("Choose at least 10 characters.");
      return;
    }
    setBusy(true);
    try {
      await Api.changePassword(password, newPassword);
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative grid h-full place-items-center overflow-hidden bg-white px-4 dark:bg-slate-950">
      {/* Same atmosphere as the landing hero, so signing in feels like walking
          through the same door rather than arriving somewhere else. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 text-slate-300 opacity-60 dark:text-slate-700 dark:opacity-40"
        style={{
          backgroundImage:
            "radial-gradient(circle at center, currentColor 1px, transparent 1px)",
          backgroundSize: "22px 22px",
          maskImage: "radial-gradient(ellipse 55% 45% at 50% 40%, black, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 55% 45% at 50% 40%, black, transparent 100%)",
        }}
      />
      <div
        aria-hidden
        className="ka-aurora pointer-events-none absolute -top-24 left-1/2 h-112 w-md -translate-x-1/2 rounded-full bg-slate-300/40 blur-3xl dark:bg-slate-700/30"
      />
      <div
        aria-hidden
        className="ka-aurora pointer-events-none absolute right-[18%] bottom-0 h-64 w-64 rounded-full bg-emerald-200/25 blur-3xl dark:bg-emerald-900/20"
        style={{ animationDelay: "-7s", animationDuration: "22s" }}
      />

      <div className="relative w-full max-w-sm">
        <div className="mb-8 text-center">
          {/* The cairn stacks itself here too. */}
          <div className="ka-float mx-auto mb-5 w-fit">
            <div className="ka-rise grid h-16 w-16 place-items-center rounded-2xl bg-slate-900 text-white shadow-2xl shadow-slate-900/15 dark:bg-white dark:text-slate-900 dark:shadow-black/40">
              <AnimatedGentaboMark className="h-9 w-9" />
            </div>
          </div>

          <h1
            className="ka-rise text-2xl font-semibold tracking-tight text-slate-900 dark:text-white"
            style={{ animationDelay: "0.55s" }}
          >
            {BRAND.name}
          </h1>
          <p
            className="ka-rise mt-1 text-sm text-slate-500 dark:text-slate-400"
            style={{ animationDelay: "0.65s" }}
          >
            {mustChange ? "Choose a new password to continue" : BRAND.tagline}
          </p>
        </div>

        <form
          onSubmit={mustChange ? submitChange : submitLogin}
          className="ka-rise space-y-3 rounded-2xl border border-slate-200 bg-white/90 p-6 shadow-xl shadow-slate-900/5 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/90"
          style={{ animationDelay: "0.78s" }}
        >
          {!mustChange ? (
            <>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Email
                </span>
                <input
                  type="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={field}
                />
              </label>
            </>
          ) : (
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                New password
              </span>
              <input
                type="password"
                required
                autoFocus
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 10 characters"
                className={field}
              />
            </label>
          )}

          {error && (
            <p className="ka-enter rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}
          {unverified && (
            <button type="button" disabled={busy || !email} onClick={() => void resendVerification()} className="w-full text-left text-xs font-medium text-slate-700 underline dark:text-slate-300 disabled:opacity-50">
              Resend verification email
            </button>
          )}
          {resendMessage && (
            <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">
              {resendMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="ka-sheen relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-lg bg-slate-900 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            {busy && <Spinner className="h-4 w-4" />}
            {busy ? "Please wait…" : mustChange ? "Set password" : "Sign in"}
          </button>
        </form>

        <p
          className="ka-rise mt-5 text-center text-xs text-slate-400 dark:text-slate-600"
          style={{ animationDelay: "0.9s" }}
        >
          New to Gentabo?{" "}
          <Link to="/signup" className="font-medium underline underline-offset-2 hover:text-slate-600">
            Create an organization
          </Link>
          <span className="mx-1.5">·</span>
          <Link to="/" className="underline underline-offset-2 hover:text-slate-600">
            Back to home
          </Link>
        </p>
      </div>
    </div>
  );
}
