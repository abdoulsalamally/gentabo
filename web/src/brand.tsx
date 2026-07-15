/**
 * Gentabo — the brand, in one place.
 *
 * Renaming should be a one-file change, so nothing below is hardcoded elsewhere.
 */

export const BRAND = {
  name: "Gentabo",
  tagline: "Answers you can trace.",
  longTagline: "Every answer, traced to your documents.",
} as const;

/**
 * The mark: stacked stones — a cairn.
 *
 * A cairn is built only from the stones actually on the mountain, it marks a
 * trustworthy path for whoever comes next, and where there are no stones there is
 * no cairn. That last part is the product: when the documents don't hold the
 * answer, it says so rather than inventing one.
 */
export function GentaboMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      {/* Widest at the base, as a cairn is actually built. */}
      <ellipse cx="12" cy="19" rx="7.5" ry="2.6" fill="currentColor" opacity="0.95" />
      <ellipse cx="12" cy="14.2" rx="5.6" ry="2.2" fill="currentColor" opacity="0.75" />
      <ellipse cx="12" cy="10" rx="3.9" ry="1.8" fill="currentColor" opacity="0.55" />
      <ellipse cx="12" cy="6.4" rx="2.4" ry="1.4" fill="currentColor" opacity="0.4" />
    </svg>
  );
}

/**
 * The mark, assembling itself — base stone first, then up.
 *
 * Used once, in the landing hero. The animation isn't decoration: watching a cairn
 * get built from the stones that are actually there is the product's argument in
 * three seconds. Honours prefers-reduced-motion via the .ka-stone rule in index.css.
 */
export function AnimatedGentaboMark({ className = "h-9 w-9" }: { className?: string }) {
  const stones = [
    { cy: 19, rx: 7.5, ry: 2.6, opacity: 0.95 },
    { cy: 14.2, rx: 5.6, ry: 2.2, opacity: 0.75 },
    { cy: 10, rx: 3.9, ry: 1.8, opacity: 0.55 },
    { cy: 6.4, rx: 2.4, ry: 1.4, opacity: 0.4 },
  ];

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      {stones.map((s, i) => (
        <ellipse
          key={s.cy}
          className="ka-stone"
          cx="12"
          cy={s.cy}
          rx={s.rx}
          ry={s.ry}
          fill="currentColor"
          opacity={s.opacity}
          style={{ animationDelay: `${0.15 + i * 0.16}s` }}
        />
      ))}
    </svg>
  );
}

/**
 * The assistant's avatar in the thread.
 *
 * A face, not a monogram: in a conversation the avatar signals WHO is speaking.
 * A company lettermark there reads as branding rather than as a participant.
 */
export function BotIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 4.2V2.6" />
      <circle cx="12" cy="2" r="1" fill="currentColor" stroke="none" />
      <rect x="4" y="4.2" width="16" height="12.6" rx="4" />
      <circle cx="9.1" cy="10.4" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="14.9" cy="10.4" r="1.25" fill="currentColor" stroke="none" />
      <path d="M9.6 13.6c.7.6 1.5.9 2.4.9s1.7-.3 2.4-.9" />
      <path d="M4 9.2H2.6M21.4 9.2H20" />
      <path d="M12 16.8v2.4M8.4 21h7.2" />
    </svg>
  );
}

/* ---------------------------------------------------------------- ui icons */

type IconProps = { className?: string };

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  viewBox: "0 0 24 24",
  "aria-hidden": true,
};

export function SlidersIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h8M16 18h4" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="14" cy="18" r="2" />
    </svg>
  );
}

export function FileIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="M6 3h7.5L19 8.5V21H6z" />
      <path d="M13.2 3v5.5H19" />
    </svg>
  );
}

export function QuoteIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="M9 7.5C6.8 8.4 5.5 10.2 5.5 12.6V16.5h4.2v-4H7.9c0-1.7.6-2.9 2-3.7zM19 7.5c-2.2.9-3.5 2.7-3.5 5.1v3.9h4.2v-4H18c0-1.7.6-2.9 2-3.7z" />
    </svg>
  );
}

export function CopyIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </svg>
  );
}

export function CheckIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  );
}

export function ShieldIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="M12 3l7 3v5.5c0 4.4-3 8.2-7 9.5-4-1.3-7-5.1-7-9.5V6z" />
      <path d="m9.2 12 2 2 3.6-3.8" />
    </svg>
  );
}

export function LockIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" />
    </svg>
  );
}

export function LayersIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="m12 3 8 4.3-8 4.3-8-4.3z" />
      <path d="m4 12 8 4.3 8-4.3M4 16.4l8 4.3 8-4.3" />
    </svg>
  );
}

export function GaugeIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="M4 18a8 8 0 1 1 16 0" />
      <path d="M12 18l3.5-5" />
      <circle cx="12" cy="18" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ChartIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="M4 4v15.5a.5.5 0 0 0 .5.5H20" />
      <rect x="7.5" y="11" width="2.6" height="6" rx="0.6" />
      <rect x="12" y="8" width="2.6" height="9" rx="0.6" />
      <rect x="16.5" y="13" width="2.6" height="4" rx="0.6" />
    </svg>
  );
}

export function ThumbUpIcon({ className = "h-4 w-4", filled = false }: IconProps & { filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M7 10.5V20H4.5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1H7z" />
      <path d="M7 10.5l4-6.2a2 2 0 0 1 2.7 2.7L12.5 10h5.2a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 16.5 20H7" />
    </svg>
  );
}

export function ThumbDownIcon({ className = "h-4 w-4", filled = false }: IconProps & { filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M17 13.5V4h2.5a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1H17z" />
      <path d="M17 13.5l-4 6.2a2 2 0 0 1-2.7-2.7l1.2-3H6.3a2 2 0 0 1-2-2.4l1.2-6A2 2 0 0 1 7.5 4H17" />
    </svg>
  );
}

export function EyeIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function TrashIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="M4 6.5h16M9.5 6.5V4.8a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.7" />
      <path d="M6.5 6.5 7.4 20a1 1 0 0 0 1 1h7.2a1 1 0 0 0 1-1l.9-13.5" />
      <path d="M10.5 10.5v6M13.5 10.5v6" />
    </svg>
  );
}

export function SparkIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="M12 3.5 13.6 9 19 10.6 13.6 12.2 12 17.7 10.4 12.2 5 10.6 10.4 9z" />
      <path d="M18.5 16.5 19 18l1.5.5-1.5.5-.5 1.5-.5-1.5L16.5 18l1.5-.5z" />
    </svg>
  );
}

export function CogIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M19.4 14.5a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" />
    </svg>
  );
}

export function UsersIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <circle cx="9.5" cy="8.5" r="3.2" />
      <path d="M3.5 20a6 6 0 0 1 12 0" />
      <path d="M16.5 5.6a3.2 3.2 0 0 1 0 5.9M17.5 14.3a6 6 0 0 1 3 5.7" />
    </svg>
  );
}

export function FolderIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="M3.5 7.5a2 2 0 0 1 2-2h3.2l1.8 2.2h8a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    </svg>
  );
}

export function MessageIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...stroke} className={className}>
      <path d="M20.5 12a7.5 7.5 0 0 1-10.9 6.7L4.5 20l1.3-4.8A7.5 7.5 0 1 1 20.5 12z" />
    </svg>
  );
}
