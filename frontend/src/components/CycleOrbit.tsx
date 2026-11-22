import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
import { parse } from "../services/dates";
import type { Summary } from "../types";
import { PhaseGlyph } from "./Illustrations";

const COLORS: Record<string, string> = { menstrual: "#C27C8B", follicular: "#A592D1", ovulatory: "#D9B873", luteal: "#9A6C97" };
const ORDER = ["menstrual", "follicular", "ovulatory", "luteal"] as const;

/** Estimated phase lengths in days for one cycle. Purely illustrative; follows the engine's heuristics. */
export function phaseDays(L: number, bleed: number) {
  const ov = Math.round(L) - 13;  // same heuristic as the backend engine (cycle day of the rough ovulation estimate)
  const m = Math.min(bleed, Math.max(2, ov - 4));
  const o = 5;
  const f = Math.max(1, ov - 3 - m);
  return { menstrual: m, follicular: f, ovulatory: o, luteal: Math.max(1, Math.round(L) - m - f - o) };
}

function cycleLength(s: Summary): number | null {
  if (s.average_cycle_length) return Math.round(s.average_cycle_length);
  if (s.next_period && s.last_period_start) return Math.round((parse(s.next_period.expected).getTime() - parse(s.last_period_start).getTime()) / 86400000);
  return null;
}

export default function CycleOrbit({ summary, children }: { summary: Summary; children?: ReactNode }) {
  const reduce = useReducedMotion();
  const R = 100, C = 2 * Math.PI * R, cx = 140;
  const L = cycleLength(summary);
  const known = !!L && !!summary.cycle_day;
  const days = known ? phaseDays(L!, Math.round(summary.average_period_duration ?? 5)) : null;
  let offset = 0;
  const day = summary.cycle_day ?? 0;
  const angle = known ? (Math.min(day, L!) - 0.5) / L! * 360 - 90 : -90;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[300px]">
      <svg viewBox="0 0 280 280" className="absolute inset-0 h-full w-full" role="img"
        aria-label={known ? `estimated cycle ring: day ${day} of about ${L}` : "cycle ring: not enough logged data yet"}>
        <circle cx={cx} cy={cx} r={R + 15} fill="none" stroke="rgb(var(--gold) / .5)" strokeWidth=".8" strokeDasharray="1 6" strokeLinecap="round" />
        {days ? ORDER.map((p) => {
          const len = (days[p] / L!) * C, gap = 3;
          const el = (
            <motion.circle key={p} cx={cx} cy={cx} r={R} fill="none" stroke={COLORS[p]} strokeWidth={p === summary.phase ? 20 : 14} strokeLinecap="round"
              strokeDasharray={`${Math.max(len - gap, 1)} ${C}`} strokeDashoffset={-offset} transform={`rotate(-90 ${cx} ${cx})`}
              initial={reduce ? false : { opacity: 0 }} animate={{ opacity: p === summary.phase || summary.phase === "unknown" ? 1 : 0.55 }} transition={{ duration: 0.6 }} />
          );
          offset += len;
          return el;
        }) : <circle cx={cx} cy={cx} r={R} fill="none" stroke="rgb(var(--line))" strokeWidth="12" strokeDasharray="2 10" strokeLinecap="round" />}
        {days && ORDER.map((p, i) => {
          const start = ORDER.slice(0, i).reduce((a, q) => a + days[q], 0), mid = (start + days[p] / 2) / L! * 2 * Math.PI - Math.PI / 2;
          return <g key={p} transform={`translate(${cx + (R + 27) * Math.cos(mid) - 8} ${cx + (R + 27) * Math.sin(mid) - 8})`} color={p === summary.phase ? "rgb(var(--ink))" : "rgb(var(--ink-soft))"}><PhaseGlyph phase={p} size={16} /></g>;
        })}
        {known && (
          <motion.g initial={reduce ? false : { rotate: -90 }} animate={{ rotate: angle }} style={{ transformOrigin: `${cx}px ${cx}px` }} transition={{ type: "spring", damping: 18, stiffness: 60 }}>
            <circle cx={cx + R} cy={cx} r="11" fill="#FFFDF9" stroke="rgb(var(--ink))" strokeWidth="1.6" />
            <circle cx={cx + R} cy={cx} r="4" fill="rgb(var(--accent))" />
          </motion.g>
        )}
      </svg>
      <div className="absolute inset-[22%] flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

export const PHASE_COPY: Record<string, { name: string; line: string }> = {
  menstrual: { name: "menstrual phase", line: "a softer, slower pace is allowed." },
  follicular: { name: "follicular phase", line: "estimated. energy can shift, and that's normal." },
  ovulatory: { name: "ovulatory window", line: "a rough estimate, not a confirmation." },
  luteal: { name: "luteal phase", line: "estimated. be gentle with yourself." },
  unknown: { name: "phase not estimated", line: "log a few periods and this fills in." },
};
