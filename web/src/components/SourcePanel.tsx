import { useState } from "react";
import type { Citation } from "../api";
import { CheckIcon, CopyIcon, FileIcon, QuoteIcon, ShieldIcon } from "../brand";

/**
 * The evidence panel.
 *
 * This is where the product's central claim is either honoured or exposed, so it is
 * designed to read as EVIDENCE rather than as a tooltip: the passage is presented as
 * a pulled quote, and the trust level is stated plainly at the top rather than
 * implied. A model-attributed citation is NOT the same as a verified one, and the
 * panel says so instead of letting the green tick imply a guarantee we don't have.
 */
export default function SourcePanel({
  citation,
  verified,
  onClose,
}: {
  citation: Citation;
  verified: boolean;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const filename = citation.filename ?? citation.source_filename ?? "Source";
  const ext = filename.includes(".") ? filename.split(".").pop()!.toUpperCase() : "DOC";

  async function copy() {
    await navigator.clipboard.writeText(citation.cited_text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-slate-900/30 backdrop-blur-[2px] lg:hidden"
        onClick={onClose}
        aria-hidden
      />

      <aside className="ka-enter fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl lg:static lg:z-auto lg:w-[26rem] lg:shadow-none dark:border-slate-800 dark:bg-slate-900">
        {/* ---------------- header ---------------- */}
        <header className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-900 text-white dark:bg-slate-800">
              <FileIcon className="h-5 w-5" />
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-600">
                Source
              </p>
              <h2
                className="truncate text-sm font-semibold text-slate-900 dark:text-white"
                title={filename}
              >
                {filename}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Pill>{ext}</Pill>
                {citation.page_no != null && <Pill>Page {citation.page_no}</Pill>}
              </div>
            </div>

            <button
              onClick={onClose}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Close source"
            >
              ✕
            </button>
          </div>
        </header>

        {/* ---------------- trust ---------------- */}
        <div className="px-5 pt-4">
          <div
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 ${
              verified
                ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900/50 dark:bg-emerald-950/30"
                : "border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/25"
            }`}
          >
            <ShieldIcon
              className={`mt-px h-4 w-4 shrink-0 ${
                verified
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            />
            <div className="min-w-0">
              <p
                className={`text-xs font-semibold ${
                  verified
                    ? "text-emerald-900 dark:text-emerald-200"
                    : "text-amber-900 dark:text-amber-200"
                }`}
              >
                {verified ? "Verified quote" : "Model-attributed"}
              </p>
              <p
                className={`mt-0.5 text-xs leading-relaxed ${
                  verified
                    ? "text-emerald-800/90 dark:text-emerald-300/80"
                    : "text-amber-800/90 dark:text-amber-300/80"
                }`}
              >
                {verified
                  ? "Returned by the API directly from the source text, so it cannot point at words that aren't there."
                  : "The assistant says it used this source. The passage below is what it was given — we can confirm the source is real, but not that it supports the claim."}
              </p>
            </div>
          </div>
        </div>

        {/* ---------------- the passage ---------------- */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-600">
              <QuoteIcon className="h-3.5 w-3.5" />
              Passage
            </span>
            <button
              onClick={copy}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              {copied ? (
                <>
                  <CheckIcon className="h-3.5 w-3.5 text-emerald-600" /> Copied
                </>
              ) : (
                <>
                  <CopyIcon className="h-3.5 w-3.5" /> Copy
                </>
              )}
            </button>
          </div>

          {/* Presented as a pulled quote: an accent rail on the left, generous
              leading. It should feel like the document speaking, not like debug output. */}
          <blockquote className="rounded-r-xl border-l-[3px] border-slate-900 bg-slate-50 py-3.5 pr-4 pl-4 dark:border-slate-500 dark:bg-slate-950/60">
            <p className="text-[13.5px] leading-[1.75] whitespace-pre-wrap text-slate-700 dark:text-slate-300">
              {citation.cited_text}
            </p>
          </blockquote>

          <p className="mt-4 text-xs leading-relaxed text-slate-400 dark:text-slate-600">
            This is the exact text the assistant was given for this answer. Nothing else
            from this document was in scope.
          </p>
        </div>
      </aside>
    </>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-400">
      {children}
    </span>
  );
}
