import { useEffect, useState } from "react";
import { Api, type Analytics } from "../api";
import { ChartIcon, FileIcon } from "../brand";
import FileBadge from "../components/FileBadge";
import ActivityChart from "../components/ActivityChart";
import { SkeletonRows } from "../components/Loading";
import { Card, Empty, Page, StatTile, Tabs } from "../components/ui";

const RANGES = [
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
];

export default function Insights() {
  const [days, setDays] = useState("30");
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    void Api.analytics(Number(days))
      .then(setData)
      .finally(() => setLoading(false));
  }, [days]);

  return (
    <Page
      title="Insights"
      subtitle="What people ask, what the assistant answers, and where the gaps are."
      aside={<Tabs active={days} onChange={setDays} tabs={RANGES} />}
    >
      {loading || !data ? (
        <Card>
          <SkeletonRows rows={4} />
        </Card>
      ) : (
        <Report data={data} />
      )}
    </Page>
  );
}

function Report({ data }: { data: Analytics }) {
  const s = data.summary;
  const rate = Math.round(s.abstention_rate * 100);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <StatTile label="Questions asked" value={s.questions} />
        <StatTile label="Answered" value={s.answered} tone="good" />
        <StatTile
          label={`Refused · ${rate}% of responses`}
          value={s.refused}
          tone={rate >= 30 ? "bad" : "neutral"}
        />
        <StatTile label="Active users" value={s.active_users} />
        <StatTile
          label={
            s.satisfaction === null
              ? "Satisfaction · no ratings yet"
              : `Satisfaction · ${s.thumbs_up}▲ ${s.thumbs_down}▼`
          }
          value={s.satisfaction === null ? "—" : `${Math.round(s.satisfaction * 100)}%`}
          tone={
            s.satisfaction === null
              ? "neutral"
              : s.satisfaction >= 0.8
                ? "good"
                : s.satisfaction >= 0.5
                  ? "neutral"
                  : "bad"
          }
        />
      </div>

      <Card title="Activity" subtitle="Questions per day, and how many were refused." icon={<ChartIcon className="h-4 w-4" />}>
        {s.questions === 0 ? (
          <Empty>No questions in this period yet.</Empty>
        ) : (
          <ActivityChart data={data.series} />
        )}
      </Card>

      {/* The content-gap report — the most actionable screen for an admin. */}
      <Card
        title="Questions you couldn't answer"
        subtitle="The assistant refused these because nothing in your documents matched. Each one is a document worth adding."
      >
        {data.content_gaps.length === 0 ? (
          <Empty>
            Nothing was refused in this period — every question was answered from your
            documents.
          </Empty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.content_gaps.map((g, i) => (
              <li key={i} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-800 dark:text-slate-100">{g.question}</p>
                  <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-600">
                    last asked {g.last_at}
                  </p>
                </div>
                {g.times > 1 && (
                  <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                    asked {g.times}×
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* The quality mirror of content gaps: answers a user marked unhelpful, which the
          assistant gave confidently rather than refusing. Only render when there are any. */}
      {data.disliked_answers.length > 0 && (
        <Card
          title="Answers marked unhelpful"
          subtitle="A user gave these a thumbs-down. Unlike a refusal, the assistant answered — so these are quality issues worth a look."
        >
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.disliked_answers.map((d) => (
              <li key={d.message_id} className="py-3">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                  {d.question}
                </p>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {d.answer}
                </p>
                <p className="mt-1 text-xs text-slate-400 dark:text-slate-600">{d.at}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card
          title="Most-used documents"
          subtitle="Cited most often in answers."
          icon={<FileIcon className="h-4 w-4" />}
        >
          {data.top_documents.length === 0 ? (
            <Empty>No documents have been cited yet.</Empty>
          ) : (
            <ul className="space-y-3">
              {data.top_documents.map((d) => {
                const max = data.top_documents[0].answers || 1;
                return (
                  <li key={d.document_id} className="flex items-center gap-3">
                    <FileBadge filename={d.filename} className="h-8 w-8" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-slate-700 dark:text-slate-200" title={d.filename}>
                        {d.filename}
                      </p>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-slate-400 dark:bg-slate-500"
                          style={{ width: `${(d.answers / max) * 100}%` }}
                        />
                      </div>
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {d.answers} answer{d.answers === 1 ? "" : "s"}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card
          title="Never used"
          subtitle="Ready documents that have never been cited — candidates to remove."
        >
          {data.unused_documents.length === 0 ? (
            <Empty>Every ready document has been used at least once.</Empty>
          ) : (
            <ul className="space-y-2">
              {data.unused_documents.map((d) => (
                <li key={d.document_id} className="flex items-center gap-2.5">
                  <FileBadge filename={d.filename} className="h-7 w-7" />
                  <span className="truncate text-sm text-slate-600 dark:text-slate-300" title={d.filename}>
                    {d.filename}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
