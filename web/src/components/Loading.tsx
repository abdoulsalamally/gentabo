/** The three-dot "assistant is thinking" indicator, ChatGPT-style. */
export function TypingDots() {
  return (
    <div className="flex items-center gap-1.5 py-1" aria-label="Generating a response">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="ka-dot h-2 w-2 rounded-full bg-slate-400"
          style={{ animationDelay: `${i * 0.15}s` }}
        />
      ))}
    </div>
  );
}

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="3"
        className="opacity-20"
      />
      <path
        d="M22 12a10 10 0 0 0-10-10"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Shimmering placeholder rows — shown while a list loads, so the layout doesn't
    jump and the page never looks empty-but-broken. */
export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3 py-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="ka-skeleton h-9 w-9 rounded-lg bg-slate-100" />
          <div className="flex-1 space-y-2">
            <div
              className="ka-skeleton h-3 rounded bg-slate-100"
              style={{ width: `${70 - i * 12}%` }}
            />
            <div className="ka-skeleton h-2.5 w-1/4 rounded bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}
