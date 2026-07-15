import { useState } from "react";

/**
 * Daily questions vs. refusals.
 *
 * Two series with different jobs, so two kinds of colour:
 *   - questions = volume. A recessive neutral (slate) -- it is the backdrop.
 *   - refused   = the metric you watch. Amber, the app's reserved "abstention" status
 *                 colour, used everywhere a refusal appears. It is never a categorical
 *                 hue here; it means one specific thing.
 * Slate vs amber separate by both hue and lightness, so they hold up under colour-vision
 * deficiency; a legend labels both, so identity is never carried by colour alone.
 *
 * Bars are anchored to the baseline; refused is drawn in front of questions at the same
 * day, so a refusal reads as a subset of that day's volume. A per-day hover strip gives
 * the exact numbers (and doubles as the accessible label), since 30 days is too many to
 * label every bar directly.
 */

interface Point {
  day: string;
  questions: number;
  refused: number;
}

const W = 720;
const H = 200;
const PAD_L = 28;
const PAD_R = 8;
const PAD_T = 12;
const PAD_B = 22;

function niceMax(v: number): number {
  if (v <= 5) return 5;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / pow) * pow;
}

export default function ActivityChart({ data }: { data: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);

  const max = niceMax(Math.max(1, ...data.map((d) => Math.max(d.questions, d.refused))));
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const step = plotW / Math.max(1, data.length);
  const y = (v: number) => PAD_T + plotH * (1 - v / max);
  const qW = Math.min(step * 0.62, 16);
  const rW = qW * 0.55;

  // A few day labels, evenly spaced, so the axis doesn't collide with itself.
  const labelEvery = Math.ceil(data.length / 6);

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        preserveAspectRatio="none"
        role="img"
        aria-label="Daily questions and refusals"
      >
        {/* gridlines — recessive */}
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={y(max * t)}
              y2={y(max * t)}
              className="stroke-slate-100 dark:stroke-slate-800"
              strokeWidth={1}
            />
            <text
              x={PAD_L - 6}
              y={y(max * t) + 3}
              textAnchor="end"
              className="fill-slate-400 dark:fill-slate-600 text-[10px]"
            >
              {Math.round(max * t)}
            </text>
          </g>
        ))}

        {data.map((d, i) => {
          const cx = PAD_L + step * i + step / 2;
          return (
            <g key={d.day}>
              {/* questions: recessive volume */}
              <rect
                x={cx - qW / 2}
                y={y(d.questions)}
                width={qW}
                height={Math.max(0, PAD_T + plotH - y(d.questions))}
                rx={2}
                className={`transition ${
                  hover === i
                    ? "fill-slate-400 dark:fill-slate-500"
                    : "fill-slate-300 dark:fill-slate-700"
                }`}
              />
              {/* refused: the watched metric, in front */}
              {d.refused > 0 && (
                <rect
                  x={cx - rW / 2}
                  y={y(d.refused)}
                  width={rW}
                  height={Math.max(0, PAD_T + plotH - y(d.refused))}
                  rx={2}
                  className="fill-amber-500 dark:fill-amber-500"
                />
              )}
              {/* x labels */}
              {i % labelEvery === 0 && (
                <text
                  x={cx}
                  y={H - 7}
                  textAnchor="middle"
                  className="fill-slate-400 dark:fill-slate-600 text-[9px]"
                >
                  {d.day.slice(5)}
                </text>
              )}
              {/* full-height hit target */}
              <rect
                x={PAD_L + step * i}
                y={PAD_T}
                width={step}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover((h) => (h === i ? null : h))}
                aria-label={`${d.day}: ${d.questions} questions, ${d.refused} refused`}
              />
            </g>
          );
        })}
      </svg>

      {/* tooltip */}
      {hover != null && data[hover] && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-800"
          style={{ left: `${((PAD_L + step * hover + step / 2) / W) * 100}%` }}
        >
          <div className="font-medium text-slate-900 dark:text-white">{data[hover].day}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2 w-2 rounded-sm bg-slate-300 dark:bg-slate-600" />
            {data[hover].questions} questions
          </div>
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2 w-2 rounded-sm bg-amber-500" />
            {data[hover].refused} refused
          </div>
        </div>
      )}

      {/* legend — identity never by colour alone */}
      <div className="mt-2 flex items-center justify-center gap-5 text-xs text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-slate-300 dark:bg-slate-600" />
          Questions
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
          Refused
        </span>
      </div>
    </div>
  );
}
