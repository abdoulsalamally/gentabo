import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Api } from "../api";
import { Spinner } from "../components/Loading";

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(token));

  useEffect(() => {
    if (!token) {
      setError("This verification link is missing its token.");
      return;
    }
    let active = true;
    void Api.verifyEmail(token)
      .then((result) => {
        if (active) setMessage(result.message);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not verify this email.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="grid min-h-full place-items-center bg-white px-4 dark:bg-slate-950">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">Email verification</h1>
        {loading ? (
          <div className="mt-5 flex justify-center"><Spinner className="h-5 w-5" /></div>
        ) : (
          <>
            <p role={error ? "alert" : "status"} className={`mt-3 text-sm ${error ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-300"}`}>
              {error || message}
            </p>
            <Link
              to="/login"
              className="mt-5 inline-flex rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white dark:bg-white dark:text-slate-900"
            >
              Go to sign in
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
