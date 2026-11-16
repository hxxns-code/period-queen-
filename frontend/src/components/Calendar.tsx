import { useState } from "react";
import { iso, monthGrid, periodDays, todayIso } from "../services/dates";
import type { Period } from "../types";

interface Props { periods: Period[]; estimate: string | null; onPick?: (date: string) => void }

export default function Calendar({ periods, estimate, onPick }: Props) {
  const [anchor, setAnchor] = useState(() => new Date());
  const logged = periodDays(periods);
  const today = todayIso();
  const move = (n: number) => setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + n, 1));
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <button className="btn-ghost" onClick={() => move(-1)} aria-label="previous month">‹</button>
        <h2 className="text-xl">{anchor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h2>
        <button className="btn-ghost" onClick={() => move(1)} aria-label="next month">›</button>
      </div>
      <div className="grid grid-cols-7 text-center text-[10px] text-plum/50 mb-1">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-1">
        {monthGrid(anchor).map((c) => {
          const isLogged = logged.has(c.date), isEst = c.date === estimate && !isLogged;
          return (
            <button key={c.date} disabled={!onPick} onClick={() => onPick?.(c.date)} aria-label={`${c.date}${isLogged ? ", period logged" : ""}${isEst ? ", estimated period start" : ""}`}
              className={`aspect-square rounded-full text-sm flex items-center justify-center ${c.inMonth ? "" : "opacity-30"} ${isLogged ? "bg-accent text-white" : ""} ${isEst ? "border-2 border-dashed border-accent" : ""} ${c.date === today && !isLogged ? "ring-1 ring-gold" : ""}`}>
              {Number(c.date.slice(8))}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-plum/60 mt-3"><span className="inline-block w-3 h-3 rounded-full bg-accent align-middle mr-1" />logged · <span className="inline-block w-3 h-3 rounded-full border-2 border-dashed border-accent align-middle mr-1" />estimated start (not certain)</p>
    </div>
  );
}
