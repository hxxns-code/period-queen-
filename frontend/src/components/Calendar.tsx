import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import { fmtShort, monthGrid, periodDays, rangeDays, todayIso } from "../services/dates";
import type { Period, Summary } from "../types";

interface Props { periods: Period[]; summary: Summary | null; onPick?: (date: string) => void; selected?: string | null; compact?: boolean }

export function CalendarLegend() {
  return (
    <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-ink-soft" aria-label="calendar legend">
      <li className="flex items-center gap-2"><span className="h-4 w-4 rounded-full bg-accent" aria-hidden="true" />period you logged</li>
      <li className="flex items-center gap-2"><span className="h-4 w-4 rounded-full border-2 border-dashed border-accent" aria-hidden="true" />estimated start day</li>
      <li className="flex items-center gap-2"><span className="h-4 w-4 rounded-md bg-accent-soft border-b-2 border-dashed border-accent" aria-hidden="true" />estimated range (not certain)</li>
      <li className="flex items-center gap-2"><span className="w-4 text-center text-gold-deep" aria-hidden="true">✦</span>rough ovulation estimate</li>
    </ul>
  );
}

export default function Calendar({ periods, summary, onPick, selected, compact }: Props) {
  const [anchor, setAnchor] = useState(() => new Date());
  const [dir, setDir] = useState(1);
  const logged = useMemo(() => periodDays(periods), [periods]);
  const np = summary?.next_period, ov = summary?.ovulation_estimate;
  const predicted = useMemo(() => (np ? rangeDays(np.earliest, np.latest) : new Set<string>()), [np]);
  const ovDays = useMemo(() => (ov ? rangeDays(ov.earliest, ov.latest) : new Set<string>()), [ov]);
  const today = todayIso();
  const move = (n: number) => { setDir(n); setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + n, 1)); };
  const key = `${anchor.getFullYear()}-${anchor.getMonth()}`;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button className="btn-quiet !min-h-[44px] !w-11 !px-0" onClick={() => move(-1)} aria-label="previous month">‹</button>
        <h2 className="text-3xl" aria-live="polite">{anchor.toLocaleDateString("en-GB", { month: "long" })} <span className="num text-ink-soft">{anchor.getFullYear()}</span></h2>
        <button className="btn-quiet !min-h-[44px] !w-11 !px-0" onClick={() => move(1)} aria-label="next month">›</button>
      </div>
      <div className="mb-1 grid grid-cols-7 text-center eyebrow" aria-hidden="true">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="overflow-hidden">
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div key={key} role="group" aria-label={anchor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })} className="grid grid-cols-7 gap-y-1"
            initial={{ opacity: 0, x: dir * 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -24 }} transition={{ duration: 0.18 }}>
            {monthGrid(anchor).map((c) => {
              const isLogged = logged.has(c.date), inRange = predicted.has(c.date) && !isLogged, isExp = np?.expected === c.date && !isLogged, isOv = ovDays.has(c.date) && !isLogged;
              const label = [fmtShort(c.date), c.date === today && "today", isLogged && "period logged", isExp && "estimated period start", inRange && !isExp && "within estimated range", isOv && "rough ovulation estimate"].filter(Boolean).join(", ");
              const cls = isLogged ? "bg-accent text-white rounded-full" : isExp ? "rounded-full border-2 border-dashed border-accent" : inRange ? "bg-accent-soft rounded-xl border-b-2 border-dashed border-accent/70" : "rounded-full";
              return (
                <button key={c.date} disabled={!onPick} aria-label={label} aria-pressed={selected === c.date || undefined} onClick={() => onPick?.(c.date)}
                  className={`relative mx-auto flex ${compact ? "h-10 w-10" : "h-11 w-11"} flex-col items-center justify-center text-[15px] ${c.inMonth ? "" : "opacity-30"} ${cls} ${selected === c.date ? "ring-2 ring-ink" : c.date === today ? "ring-1 ring-gold-deep" : ""}`}>
                  <span className="num leading-none">{Number(c.date.slice(8))}</span>
                  {isOv && <span aria-hidden="true" className="absolute bottom-0.5 text-[9px] leading-none text-gold-deep">✦</span>}
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
      {!compact && <CalendarLegend />}
    </div>
  );
}
