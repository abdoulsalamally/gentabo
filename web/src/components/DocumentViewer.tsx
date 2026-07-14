import { useEffect, useState } from "react";
import { Api, type Doc, type Passage } from "../api";
import FileBadge from "./FileBadge";
import { Spinner } from "./Loading";
import { QuoteIcon } from "../brand";

/**
 * Viewing an uploaded document.
 *
 * What a browser can render natively is a short list: PDF, images, plain text. It
 * cannot render .docx, .xlsx or .pptx. The usual workarounds are both bad here --
 * Microsoft's Office viewer needs a PUBLICLY reachable URL, which would blow a hole in
 * tenant isolation; a LibreOffice conversion service is a heavy dependency and a new
 * way for uploads to fail.
 *
 * So Office files show the EXTRACTED TEXT instead. For a product whose promise is
 * "answers traced to your documents", that is arguably the better view anyway: it shows
 * exactly what the assistant was given -- including OCR output and the speaker notes
 * pulled out of a deck -- so when an answer looks wrong you can see whether the file was
 * read properly. The original is always one click away via Download.
 */

type Mode = "native" | "text" | "extracted";

function modeFor(filename: string): Mode {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf" || ["png", "jpg", "jpeg", "webp", "gif", "bmp"].includes(ext)) {
    return "native";
  }
  if (["txt", "md", "csv"].includes(ext)) return "text";
  return "extracted"; // docx, pptx, xlsx, tif...
}

export default function DocumentViewer({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [passages, setPassages] = useState<Passage[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const mode = modeFor(doc.filename);
  const isImage = mode === "native" && !doc.filename.toLowerCase().endsWith(".pdf");

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;

    void (async () => {
      try {
        // The original is always fetched: even in "extracted" mode it backs Download.
        objectUrl = await Api.documentObjectUrl(doc.id);
        if (cancelled) return;
        setUrl(objectUrl);

        if (mode === "text") {
          setText(await (await fetch(objectUrl)).text());
        } else if (mode === "extracted") {
          setPassages(await Api.passages(doc.id));
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not open it.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      // Blob URLs are held for the life of the tab until revoked -- open twenty
      // documents without this and you are leaking twenty files' worth of memory.
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [doc.id, mode]);

  // Escape closes, as it should for any modal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/50 p-0 backdrop-blur-sm sm:p-6">
      <div
        className="absolute inset-0"
        onClick={onClose}
        aria-hidden
      />

      <div className="ka-enter relative mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden bg-white shadow-2xl sm:rounded-2xl dark:bg-slate-900">
        <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 dark:border-slate-800">
          <FileBadge filename={doc.filename} className="h-10 w-10" />

          <div className="min-w-0 flex-1">
            <h2
              className="truncate text-sm font-semibold text-slate-900 dark:text-white"
              title={doc.filename}
            >
              {doc.filename}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {doc.page_count ? `${doc.page_count} pages · ` : ""}
              {doc.chunk_count} passages indexed
              {doc.category_name ? ` · ${doc.category_name}` : ""}
            </p>
          </div>

          {url && (
            <a
              href={url}
              download={doc.filename}
              className="hidden rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:block dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Download
            </a>
          )}

          <button
            onClick={onClose}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close"
          >
            ✕
          </button>
        </header>

        <div className="flex-1 overflow-auto bg-slate-100 dark:bg-slate-950">
          {loading && (
            <div className="grid h-full place-items-center">
              <Spinner className="h-6 w-6 text-slate-400" />
            </div>
          )}

          {!loading && error && (
            <div className="grid h-full place-items-center px-6">
              <p className="max-w-sm text-center text-sm text-slate-500 dark:text-slate-400">
                {error}
              </p>
            </div>
          )}

          {!loading && !error && url && mode === "native" && (
            isImage ? (
              <div className="grid min-h-full place-items-center p-6">
                <img
                  src={url}
                  alt={doc.filename}
                  className="max-h-full max-w-full rounded-lg shadow-lg"
                />
              </div>
            ) : (
              // The browser's own PDF viewer: page navigation, zoom, text search, print.
              // Anything we built ourselves would be a worse version of it.
              <iframe src={url} title={doc.filename} className="h-full w-full border-0" />
            )
          )}

          {!loading && !error && mode === "text" && text !== null && (
            <pre className="min-h-full bg-white p-6 text-[13px] leading-relaxed whitespace-pre-wrap text-slate-700 dark:bg-slate-900 dark:text-slate-300">
              {text}
            </pre>
          )}

          {!loading && !error && mode === "extracted" && passages && (
            <div className="mx-auto max-w-3xl p-4 sm:p-6">
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                <QuoteIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Your browser can't render this format. Below is the text the assistant
                  actually reads — extracted from the file, including any OCR and slide
                  notes. Use <strong>Download</strong> to open the original.
                </p>
              </div>

              {passages.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">
                  Nothing was extracted from this file.
                </p>
              ) : (
                <div className="space-y-3">
                  {passages.map((p) => (
                    <article
                      key={p.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="mb-2 flex items-center gap-2 text-[11px] tracking-wide text-slate-400 uppercase dark:text-slate-600">
                        <span>Passage {p.ordinal + 1}</span>
                        {p.page_no != null && <span>· page {p.page_no}</span>}
                        <span className="ml-auto normal-case">{p.token_count} tokens</span>
                      </div>
                      <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                        {p.content}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
