import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AnimatedGentaboMark,
  BRAND,
  BotIcon,
  FileIcon,
  GentaboMark,
  LayersIcon,
  LockIcon,
  ShieldIcon,
} from "../brand";
import { useTheme } from "../theme";

export default function Landing() {
  const { resolved, toggle } = useTheme();

  return (
    <div className="min-h-full bg-white dark:bg-slate-950">
      {/* ------------------------------------------------------------- nav */}
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/80 backdrop-blur-md dark:border-slate-800/70 dark:bg-slate-950/80">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-5 sm:px-8">
          <div className="flex items-center gap-2">
            <GentaboMark className="h-6 w-6 text-slate-900 dark:text-white" />
            <span className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              {BRAND.name}
            </span>
          </div>

          <nav className="ml-8 hidden items-center gap-6 text-sm text-slate-600 md:flex dark:text-slate-400">
            <a href="#how" className="transition hover:text-slate-900 dark:hover:text-white">
              How it works
            </a>
            <a
              href="#compare"
              className="transition hover:text-slate-900 dark:hover:text-white"
            >
              Why not ChatGPT?
            </a>
            <a href="#faq" className="transition hover:text-slate-900 dark:hover:text-white">
              FAQ
            </a>
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={toggle}
              aria-label="Toggle theme"
              className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              {resolved === "dark" ? "☀" : "☾"}
            </button>
            <Link
              to="/login"
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
            >
              Sign in
            </Link>
            <Link
              to="/signup"
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              Sign up
            </Link>
          </div>
        </div>
      </header>

      {/* ----------------------------------------------------------- hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 text-slate-300 opacity-60 dark:text-slate-700 dark:opacity-40"
          style={{
            backgroundImage:
              "radial-gradient(circle at center, currentColor 1px, transparent 1px)",
            backgroundSize: "22px 22px",
            maskImage:
              "radial-gradient(ellipse 60% 50% at 50% 35%, black, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 60% 50% at 50% 35%, black, transparent 100%)",
          }}
        />
        <div
          aria-hidden
          className="ka-aurora pointer-events-none absolute -top-32 left-1/2 h-128 w-128 -translate-x-1/2 rounded-full bg-slate-300/40 blur-3xl dark:bg-slate-700/30"
        />
        <div
          aria-hidden
          className="ka-aurora pointer-events-none absolute top-10 right-[12%] h-72 w-72 rounded-full bg-emerald-200/25 blur-3xl dark:bg-emerald-900/20"
          style={{ animationDelay: "-7s", animationDuration: "22s" }}
        />

        <div className="relative mx-auto max-w-3xl px-5 pt-20 pb-14 text-center sm:px-8 sm:pt-28">
          <div className="ka-float mx-auto mb-8 w-fit">
            <div className="ka-rise grid h-20 w-20 place-items-center rounded-3xl bg-slate-900 text-white shadow-2xl shadow-slate-900/20 ring-1 ring-slate-900/5 dark:bg-white dark:text-slate-900 dark:shadow-black/40">
              <AnimatedGentaboMark className="h-11 w-11" />
            </div>
          </div>

          <h1
            className="ka-rise text-4xl font-semibold tracking-tight text-balance text-slate-900 sm:text-[3.25rem] sm:leading-[1.08] dark:text-white"
            style={{ animationDelay: "0.55s" }}
          >
            Every answer,{" "}
            <span className="relative whitespace-nowrap">
              traced
              <svg
                aria-hidden
                viewBox="0 0 200 12"
                preserveAspectRatio="none"
                className="absolute -bottom-1 left-0 h-2.5 w-full text-emerald-400/70 dark:text-emerald-500/60"
              >
                <path
                  d="M2 8.5c38-5 62-6 98-5.5s62 3.5 98 6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              </svg>
            </span>{" "}
            to your documents.
          </h1>

          <p
            className="ka-rise mx-auto mt-6 max-w-xl text-lg leading-relaxed text-pretty text-slate-600 dark:text-slate-400"
            style={{ animationDelay: "0.7s" }}
          >
            Ask questions across your PDFs, Word files, spreadsheets, slide decks — even
            scanned paper. Get answers with the source attached, and a straight
            <span className="font-medium text-slate-900 dark:text-slate-200">
              {" "}
              “I couldn't find that”{" "}
            </span>
            when the answer isn't there.
          </p>

          <div
            className="ka-rise mt-9 flex flex-wrap items-center justify-center gap-3"
            style={{ animationDelay: "0.85s" }}
          >
            <Link
              to="/login"
              className="ka-sheen relative overflow-hidden rounded-xl bg-slate-900 px-6 py-3.5 text-sm font-medium text-white shadow-lg shadow-slate-900/10 transition hover:-translate-y-0.5 hover:bg-slate-800 hover:shadow-xl dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
            >
              Sign in to your workspace
            </Link>
            <Link
              to="/signup"
              className="rounded-xl border border-slate-300 px-6 py-3.5 text-sm font-medium text-slate-700 transition hover:-translate-y-0.5 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              Create an organization
            </Link>
            <a
              href="#how"
              className="rounded-xl border border-slate-300 px-6 py-3.5 text-sm font-medium text-slate-700 transition hover:-translate-y-0.5 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              See how it works
            </a>
          </div>

          <div
            className="ka-rise mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-400 dark:text-slate-600"
            style={{ animationDelay: "1s" }}
          >
            <span className="flex items-center gap-1.5">
              <ShieldIcon className="h-3.5 w-3.5" /> Refuses what it doesn't know
            </span>
            <span className="flex items-center gap-1.5">
              <FileIcon className="h-3.5 w-3.5" /> Cites every claim
            </span>
            <span className="flex items-center gap-1.5">
              <LockIcon className="h-3.5 w-3.5" /> Your documents stay yours
            </span>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------- the honest demo */}
      <section className="mx-auto max-w-4xl px-5 pb-8 sm:px-8">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-200 dark:bg-slate-700" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-200 dark:bg-slate-700" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-200 dark:bg-slate-700" />
          </div>

          <div className="space-y-7 p-5 sm:p-7">
            <Turn q="What's the price per carton for calibre 16?">
              <p>
                Calibre 16 is priced at <strong>17.20 EUR</strong> per carton, containing
                16 fruits, graded Extra.
              </p>
              <Chips>
                <Chip>Tarifs 2026.xlsx</Chip>
                <Chip>Export dossier.pdf · p2</Chip>
              </Chips>
            </Turn>

            {/* The refusal is the hero, not an afterthought: it is the one thing a
                competitor cannot put on their homepage, and the one thing a buyer is
                actually afraid of. */}
            <Turn q="What's our parental leave policy?">
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
                I couldn't find that in your documents.
                <p className="mt-2 text-xs text-amber-800/70 dark:text-amber-300/60">
                  Try rephrasing, or ask an administrator to add the source document.
                </p>
              </div>
            </Turn>
          </div>
        </div>

        <p className="mx-auto mt-6 max-w-lg text-center text-sm leading-relaxed text-slate-500 dark:text-slate-500">
          <strong className="text-slate-700 dark:text-slate-300">
            The second answer is the whole product.
          </strong>{" "}
          A general chatbot would have written you a confident, plausible, entirely
          invented policy — and you would have had no way to tell.
        </p>
      </section>

      {/* ------------------------------------------------------------ cost */}
      <section className="mx-auto max-w-5xl px-5 py-20 sm:px-8">
        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-8 sm:p-12 dark:border-slate-800 dark:bg-slate-900/50">
          <h2 className="max-w-2xl text-2xl font-semibold tracking-tight text-balance text-slate-900 sm:text-3xl dark:text-white">
            The knowledge is already in your files. Nobody can find it.
          </h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-3">
            <Stat
              stat="“Ask Sofia”"
              body="The same three people get interrupted for the same answers, because they're the only ones who know which file it's in."
            />
            <Stat
              stat="The wrong version"
              body="Someone quotes last year's pricing from a deck they had saved locally. The correct figure was in a spreadsheet nobody opened."
            />
            <Stat
              stat="A confident lie"
              body="A general AI tool is asked an internal question, and invents an answer that sounds exactly as authoritative as a true one."
            />
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- how */}
      <section
        id="how"
        className="scroll-mt-20 border-y border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-slate-950"
      >
        <div className="mx-auto max-w-5xl px-5 sm:px-8">
          <Eyebrow>How it works</Eyebrow>
          <h2 className="mt-3 text-center text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Three steps. No training, no setup, no code.
          </h2>

          <div className="mt-14 grid gap-10 md:grid-cols-3">
            <Step
              n="1"
              title="Upload what you already have"
              body="PDFs, Word, Excel, PowerPoint, CSVs, images. Scanned paper and photographed pages are read automatically with OCR — no converting, no retyping. Group them into categories if you like."
            />
            <Step
              n="2"
              title="Ask in plain language"
              body="Anyone on your team, in any language your documents are written in. Scope a conversation to one category when you want a narrow answer."
            />
            <Step
              n="3"
              title="Check the source in one click"
              body="Every claim carries a chip back to the file and page. Click it and read the exact passage the assistant was given — so you can trust the answer, or catch it."
            />
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- compare */}
      <section
        id="compare"
        className="scroll-mt-20 bg-slate-50 py-20 dark:bg-slate-900/40"
      >
        <div className="mx-auto max-w-4xl px-5 sm:px-8">
          <Eyebrow>The honest comparison</Eyebrow>
          <h2 className="mt-3 text-center text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Why not just use ChatGPT?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-slate-600 dark:text-slate-400">
            Use it — it's excellent at what it does. But it has never read your files,
            and it will not tell you when it's guessing.
          </p>

          <div className="mt-10 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left dark:border-slate-800">
                  <th className="px-5 py-4 font-medium text-slate-500 dark:text-slate-400">
                    When you ask an internal question
                  </th>
                  <th className="px-5 py-4 font-medium text-slate-500 dark:text-slate-400">
                    A general chatbot
                  </th>
                  <th className="px-5 py-4 font-semibold text-slate-900 dark:text-white">
                    {BRAND.name}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                <Row
                  q="Where does the answer come from?"
                  them="Its training data, and whatever you pasted in"
                  us="Only the documents your organisation uploaded"
                />
                <Row
                  q="Can you check it?"
                  them="No source, or a source it made up"
                  us="A citation to the file and page, one click away"
                />
                <Row
                  q="What if the answer isn't there?"
                  them="It writes a plausible one anyway"
                  us="It says so — and no model is even called"
                />
                <Row
                  q="Does it read your scanned paper?"
                  them="Only if you convert it yourself"
                  us="Yes, OCR is automatic"
                />
                <Row
                  q="Who can see your documents?"
                  them="Whatever the terms of service allow"
                  us="Only your organisation — isolated at the database level"
                />
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- features */}
      <section className="py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Eyebrow>What you get</Eyebrow>
          <h2 className="mt-3 text-center text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Built to be trusted, not just useful
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-slate-600 dark:text-slate-400">
            An assistant that is confidently wrong is worse than no assistant at all.
            Everything here follows from that one idea.
          </p>

          <div className="mt-12 grid gap-5 md:grid-cols-3">
            <Feature
              icon={<ShieldIcon className="h-5 w-5" />}
              title="It says “I don't know”"
              body="Relevance is scored before any model is called. If nothing in your documents clears the bar, the model never runs — so it cannot improvise."
            />
            <Feature
              icon={<FileIcon className="h-5 w-5" />}
              title="Every claim is cited"
              body="Each answer carries chips back to the file and page it came from. Click one and read the exact passage the assistant was handed."
            />
            <Feature
              icon={<LayersIcon className="h-5 w-5" />}
              title="Reads scanned paper"
              body="Scanned PDFs, photographed contracts, signed certificates. OCR runs automatically — and only when a page has no text, so you never pay for it twice."
            />
            <Feature
              icon={<GentaboMark className="h-5 w-5" />}
              title="Spreadsheets that make sense"
              body="Excel and CSV rows keep their column headers, so “17.20” is understood as the price for calibre 16 — not as a number floating in a grid."
            />
            <Feature
              icon={<BotIcon className="h-5 w-5" />}
              title="It speaks in your voice"
              body="Set tone and persona from the admin area, no code. The grounding rules underneath can't be edited away, so style never costs you honesty."
            />
            <Feature
              icon={<LockIcon className="h-5 w-5" />}
              title="Your documents stay yours"
              body="Every organisation is isolated at the database level. Admins invite their own users and control exactly what the assistant is allowed to read."
            />
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- faq */}
      <section
        id="faq"
        className="scroll-mt-20 border-t border-slate-200 bg-slate-50 py-20 dark:border-slate-800 dark:bg-slate-900/40"
      >
        <div className="mx-auto max-w-3xl px-5 sm:px-8">
          <Eyebrow>Questions</Eyebrow>
          <h2 className="mt-3 mb-10 text-center text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            The things people actually ask
          </h2>

          <div className="space-y-3">
            <Faq q="How do I know it isn't making things up?">
              Two ways. Before any answer is written, the system scores how relevant your
              documents are to the question — and if nothing clears the bar, the AI model
              is never even called, so there is nothing to hallucinate with. When it does
              answer, every claim carries a link to the passage it came from, so you can
              check it in a click rather than take it on faith.
            </Faq>
            <Faq q="What file types can it read?">
              PDF, Word, PowerPoint (including speaker notes, where the real explanation
              usually hides), Excel, CSV, plain text and images. Scanned documents and
              photos of pages are read automatically with OCR, so you don't need to
              convert anything first.
            </Faq>
            <Faq q="Does it work in languages other than English?">
              Yes. Documents and questions can be in any language — French, English or a
              mix. Retrieval searches by meaning and by exact wording at the same time, so
              a product code or a proper noun is found even across a language boundary.
            </Faq>
            <Faq q="Who can see our documents?">
              Only your organisation. Every document, conversation and citation is scoped
              to your workspace and isolated at the database level — not by a filter that
              somebody might forget to apply.
            </Faq>
            <Faq q="Do we need someone technical to run it?">
              No. An administrator uploads documents, organises categories, invites users
              and sets the assistant's tone — all from the admin screen, without touching
              code.
            </Faq>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- cta */}
      <section className="py-24">
        <div className="mx-auto max-w-2xl px-5 text-center sm:px-8">
          <div className="ka-float mx-auto w-fit">
            <GentaboMark className="h-9 w-9 text-slate-900 dark:text-white" />
          </div>
          <h2 className="mt-6 text-3xl font-semibold tracking-tight text-balance text-slate-900 sm:text-4xl dark:text-white">
            Stop being the person who knows which file it's in.
          </h2>
          <p className="mx-auto mt-4 max-w-md text-slate-600 dark:text-slate-400">
            {BRAND.tagline} Accounts are created by your administrator.
          </p>
          <Link
            to="/login"
            className="ka-sheen relative mt-8 inline-block overflow-hidden rounded-xl bg-slate-900 px-7 py-3.5 text-sm font-medium text-white shadow-lg shadow-slate-900/10 transition hover:-translate-y-0.5 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            Sign in to your workspace
          </Link>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/30">
        <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.5fr_0.8fr_1fr]">
            <div>
              <a href="#top" className="inline-flex items-center gap-2 text-slate-900 dark:text-white">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                  <GentaboMark className="h-5 w-5" />
                </span>
                <span className="text-lg font-semibold tracking-tight">{BRAND.name}</span>
              </a>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {BRAND.longTagline} A document intelligence workspace built around evidence,
                transparent sources, and answers that know their limits.
              </p>
            </div>

            <div>
              <h2 className="text-xs font-semibold tracking-widest text-slate-500 uppercase dark:text-slate-400">
                Explore
              </h2>
              <nav className="mt-4 flex flex-col items-start gap-3 text-sm text-slate-600 dark:text-slate-400">
                <a href="#how" className="transition hover:text-slate-950 dark:hover:text-white">
                  How it works
                </a>
                <a href="#compare" className="transition hover:text-slate-950 dark:hover:text-white">
                  Why Gentabo
                </a>
                <a href="#faq" className="transition hover:text-slate-950 dark:hover:text-white">
                  FAQ
                </a>
                <Link to="/login" className="transition hover:text-slate-950 dark:hover:text-white">
                  Sign in
                </Link>
              </nav>
            </div>

            <div>
              <h2 className="text-xs font-semibold tracking-widest text-slate-500 uppercase dark:text-slate-400">
                The creator
              </h2>
              <p className="mt-4 font-semibold text-slate-900 dark:text-white">
                Abdoul Salam Ally
              </p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Software Engineer · AI &amp; RAG Systems
              </p>
              <div className="mt-4 flex flex-col items-start gap-3 text-sm">
                <a
                  href="mailto:abdelsalami2016@gmail.com"
                  className="text-slate-700 transition hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-400"
                >
                  abdelsalami2016@gmail.com
                </a>
                <a
                  href="https://linkedin.com/in/abdoulsalamally"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-slate-700 transition hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-400"
                >
                  LinkedIn <span aria-hidden>↗</span>
                </a>
                <a
                  href="https://github.com/abdoulsalamally"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-slate-700 transition hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-400"
                >
                  GitHub <span aria-hidden>↗</span>
                </a>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-3 border-t border-slate-200 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:text-slate-500">
            <span>© {new Date().getFullYear()} {BRAND.name}. All rights reserved.</span>
            <span>{BRAND.tagline}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

/* -------------------------------------------------------------------- bits */

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-center text-xs font-semibold tracking-widest text-emerald-600 uppercase dark:text-emerald-500">
      {children}
    </p>
  );
}

function Turn({ q, children }: { q: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-2xl rounded-br-md bg-slate-900 px-4 py-2.5 text-sm text-white dark:bg-slate-800">
          {q}
        </div>
      </div>
      <div className="flex gap-3">
        <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-900 text-white dark:bg-slate-800">
          <BotIcon className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0 flex-1 space-y-2 text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">
          {children}
        </div>
      </div>
    </div>
  );
}

function Chips({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      <span className="text-xs text-slate-400 dark:text-slate-600">Sources</span>
      {children}
    </div>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
      {children}
    </span>
  );
}

function Stat({ stat, body }: { stat: string; body: string }) {
  return (
    <div>
      <p className="text-lg font-semibold text-slate-900 dark:text-white">{stat}</p>
      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
        {body}
      </p>
    </div>
  );
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="relative">
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-slate-900 text-sm font-semibold text-white dark:bg-white dark:text-slate-900">
        {n}
      </div>
      <h3 className="mt-5 text-lg font-semibold text-slate-900 dark:text-white">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
        {body}
      </p>
    </div>
  );
}

function Row({ q, them, us }: { q: string; them: string; us: string }) {
  return (
    <tr>
      <td className="px-5 py-4 font-medium text-slate-800 dark:text-slate-200">{q}</td>
      <td className="px-5 py-4 text-slate-500 dark:text-slate-500">{them}</td>
      <td className="bg-emerald-50/50 px-5 py-4 text-slate-900 dark:bg-emerald-950/20 dark:text-slate-100">
        {us}
      </td>
    </tr>
  );
}

function Feature({
  icon,
  title,
  body,
}: {
  icon: ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900">
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-slate-900 text-white dark:bg-slate-800">
        {icon}
      </div>
      <h3 className="mt-4 font-semibold text-slate-900 dark:text-white">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
        {body}
      </p>
    </div>
  );
}

function Faq({ q, children }: { q: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
      >
        <span className="font-medium text-slate-900 dark:text-white">{q}</span>
        <span
          className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-45" : ""}`}
        >
          +
        </span>
      </button>
      {open && (
        <p className="ka-enter px-5 pb-5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          {children}
        </p>
      )}
    </div>
  );
}
