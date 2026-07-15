import { useState } from "react";
import type { RetrievalTrace } from "../api";
import { specFor } from "./FileBadge";

/**
 * "Why this answer" — the retrieval trace, made visible.
 *
 * This is the brand claim ("answers you can trace") turned into something you can
 * actually see. Most RAG products are a black box: an answer appears and you take it on
 * faith. Here you can open the box -- what was retrieved, how relevant each passage was,
 * whether the reranker ran, and the exact reason it did or didn't refuse.
 *
 * Collapsed by default: it is reassurance for the curious and the auditor, not clutter
 * for everyone else.
 */
export default function WhyPanel({ trace }: { trace: RetrievalTrace }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="mt-3">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 text-xs text-slate-400 transition hover:text-slate-600 dark:text-slate-600 dark:hover:text-slate-400"
      >
        <svg
          viewBox="0 0 24 24"
          className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-90" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
        Why this answer
        {trace.hops && trace.hops.length > 1 && (
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            {trace.hops.length} searches
          </span>
        )}
        {trace.reranked && (
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            reranked
          </span>
        )}
      </button>

      {open && (
        <div className="ka-enter mt-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
          {/* A compound question that was split into several searches. Showing the hops
              explains how a two-part question got a two-part answer -- the visible form
              of "multi-hop retrieval". */}
          {trace.hops && trace.hops.length > 1 && (
            <div className="mb-3">
              <p className="mb-1.5 text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-600">
                Searched in {trace.hops.length} steps
              </p>
              <ol className="space-y-1">
                {trace.hops.map((hop, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-xs dark:bg-slate-900"
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        hop.abstain ? "bg-slate-300 dark:bg-slate-700" : "bg-emerald-500"
                      }`}
                    />
                    <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-300">
                      {hop.query}
                    </span>
                    <span className="shrink-0 text-slate-400 dark:text-slate-600">
                      {hop.abstain ? "nothing found" : `${hop.passages} found`}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* When a follow-up was rewritten, show what we actually searched for. It is
              honest about the machinery and explains why a vague follow-up still worked. */}
          {trace.search_query && (
            <div className="mb-3 rounded-lg bg-white px-3 py-2 text-xs dark:bg-slate-900">
              <span className="text-slate-400 dark:text-slate-600">Searched for </span>
              <span className="text-slate-700 dark:text-slate-300">
                “{trace.search_query}”
              </span>
            </div>
          )}

          {/* The decision, in one line. */}
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                trace.abstain
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-700 dark:text-emerald-400"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  trace.abstain ? "bg-amber-500" : "bg-emerald-500"
                }`}
              />
              {trace.abstain ? "Refused" : "Answered"}
            </span>
            <Metric
              label="best match"
              value={trace.best_dense.toFixed(2)}
              floor={trace.dense_floor}
              cleared={trace.best_dense >= trace.dense_floor}
            />
            <Metric
              label="keyword"
              value={trace.best_lexical.toFixed(2)}
              floor={trace.lexical_floor}
              cleared={trace.best_lexical >= trace.lexical_floor}
            />
          </div>

          <p className="mb-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {trace.abstain
              ? "Nothing in your documents cleared the relevance bar, so no answer was generated."
              : trace.reranked
                ? "These passages were retrieved, then reordered by a reranker that scored how well each answers the question. The top ones were used."
                : "These passages were retrieved and used to write the answer."}
          </p>

          {trace.passages.length > 0 && (
            <ol className="space-y-1.5">
              {trace.passages.map((p, i) => {
                const spec = specFor(p.filename);
                const rel = p.rerank_score;
                return (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900"
                  >
                    {/* A relevance bar, when the reranker scored it. */}
                    {rel != null && (
                      <span className="mt-0.5 flex w-8 shrink-0 flex-col items-center gap-0.5">
                        <span className="text-[10px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                          {Math.round(rel * 100)}
                        </span>
                        <span className="h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <span
                            className="block h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.round(rel * 100)}%` }}
                          />
                        </span>
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded px-1 text-[9px] font-semibold ${spec.tone}`}
                        >
                          {spec.label}
                        </span>
                        <span className="truncate text-xs font-medium text-slate-700 dark:text-slate-300">
                          {p.filename}
                          {p.page_no != null && (
                            <span className="text-slate-400"> · p{p.page_no}</span>
                          )}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-500">
                        {p.snippet}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  floor,
  cleared,
}: {
  label: string;
  value: string;
  floor: number;
  cleared: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
      {label}
      <span
        className={`font-semibold tabular-nums ${
          cleared ? "text-slate-700 dark:text-slate-200" : "text-slate-400 dark:text-slate-600"
        }`}
      >
        {value}
      </span>
      <span className="text-slate-300 dark:text-slate-700">/ {floor}</span>
    </span>
  );
}
