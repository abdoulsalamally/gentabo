/**
 * Per-format file badges.
 *
 * A single grey document icon for every file makes a list of twenty documents read as
 * grey soup -- you have to read each filename to know what you're looking at. A shape
 * and a colour per format let you find the spreadsheet at a glance, before your eyes
 * reach the text. The label is the extension itself, so it stays honest for formats
 * that share an icon.
 */

type Kind = "pdf" | "word" | "excel" | "slides" | "image" | "text";

interface Spec {
  kind: Kind;
  label: string;
  /** tile bg + icon colour, light and dark */
  tone: string;
}

const BY_EXT: Record<string, Spec> = {
  pdf: { kind: "pdf", label: "PDF", tone: "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400" },
  docx: { kind: "word", label: "DOC", tone: "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400" },
  doc: { kind: "word", label: "DOC", tone: "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400" },
  xlsx: { kind: "excel", label: "XLS", tone: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400" },
  xlsm: { kind: "excel", label: "XLS", tone: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400" },
  csv: { kind: "excel", label: "CSV", tone: "bg-teal-50 text-teal-600 dark:bg-teal-950/40 dark:text-teal-400" },
  pptx: { kind: "slides", label: "PPT", tone: "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400" },
  png: { kind: "image", label: "IMG", tone: "bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400" },
  jpg: { kind: "image", label: "IMG", tone: "bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400" },
  jpeg: { kind: "image", label: "IMG", tone: "bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400" },
  webp: { kind: "image", label: "IMG", tone: "bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400" },
  tif: { kind: "image", label: "IMG", tone: "bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400" },
  tiff: { kind: "image", label: "IMG", tone: "bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400" },
  txt: { kind: "text", label: "TXT", tone: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400" },
  md: { kind: "text", label: "MD", tone: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400" },
};

const FALLBACK: Spec = {
  kind: "text",
  label: "FILE",
  tone: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
};

export function specFor(filename: string): Spec {
  const ext = filename.includes(".") ? filename.split(".").pop()!.toLowerCase() : "";
  return BY_EXT[ext] ?? FALLBACK;
}

const svg = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  viewBox: "0 0 24 24",
  "aria-hidden": true,
};

function Glyph({ kind, className }: { kind: Kind; className: string }) {
  switch (kind) {
    case "pdf": // a page with a folded corner
      return (
        <svg {...svg} className={className}>
          <path d="M6 3.5h7.2L18.5 8.8V20a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z" />
          <path d="M13 3.6v5.3h5.3" />
          <path d="M8.6 16.4c1.6-.6 2.8-2 3.5-3.7.3-.8.5-1.9-.3-2.2-.9-.3-1.2.9-.9 2 .6 2 2.3 3.7 4.3 4" />
        </svg>
      );
    case "word": // lines of prose
      return (
        <svg {...svg} className={className}>
          <path d="M6 3.5h7.2L18.5 8.8V20a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z" />
          <path d="M13 3.6v5.3h5.3" />
          <path d="M8.5 12.5h7M8.5 15.5h7M8.5 18h4" />
        </svg>
      );
    case "excel": // a grid
      return (
        <svg {...svg} className={className}>
          <rect x="4" y="4.5" width="16" height="15" rx="1.6" />
          <path d="M4 9.2h16M4 14.2h16M9.5 9.2v10.3M15 9.2v10.3" />
        </svg>
      );
    case "slides": // a deck on a stand
      return (
        <svg {...svg} className={className}>
          <rect x="4" y="4.5" width="16" height="11" rx="1.6" />
          <path d="M12 15.5V19M8.8 19h6.4" />
          <path d="M7.8 12.4l2.4-2.6 2 1.9 2.4-3 1.6 1.9" />
        </svg>
      );
    case "image": // a photo with a horizon
      return (
        <svg {...svg} className={className}>
          <rect x="4" y="5" width="16" height="14" rx="2" />
          <circle cx="9" cy="9.8" r="1.5" />
          <path d="m4.6 17.2 4.3-4a1.5 1.5 0 0 1 2 0l2.4 2.2a1.5 1.5 0 0 0 2 0l1.4-1.3a1.5 1.5 0 0 1 2 0l2 1.8" />
        </svg>
      );
    default: // plain text
      return (
        <svg {...svg} className={className}>
          <path d="M6 3.5h7.2L18.5 8.8V20a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z" />
          <path d="M13 3.6v5.3h5.3" />
          <path d="M8.5 13h6M8.5 16.2h6" />
        </svg>
      );
  }
}

/** The tile shown beside a document in a list. */
export default function FileBadge({
  filename,
  className = "h-10 w-10",
}: {
  filename: string;
  className?: string;
}) {
  const spec = specFor(filename);
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-xl ${spec.tone} ${className}`}
      title={spec.label}
    >
      <Glyph kind={spec.kind} className="h-5 w-5" />
    </span>
  );
}

/** The small format chips under the upload box. */
export function FormatChip({ ext, note }: { ext: string; note?: string }) {
  const spec = specFor(`x.${ext}`);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium ${spec.tone}`}
    >
      <Glyph kind={spec.kind} className="h-3.5 w-3.5" />
      {note ?? spec.label}
    </span>
  );
}
