import { Card, Empty, ErrorBox, Loading, PageTitle } from "../../components/ui";
import { useAsync } from "../../hooks/useAsync";
import { api } from "../../services/api";
import type { CheckIn } from "../../types";

const MIN_CHECKINS = 7;
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length >= 3 ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };

function Bars({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values, 1);
  return (
    <svg viewBox={`0 0 ${values.length * 28} 90`} className="w-full h-28" role="img" aria-label={label}>
      {values.map((v, i) => (
        <g key={i}><rect x={i * 28 + 4} y={70 - (v / max) * 60} width="20" height={(v / max) * 60} rx="6" fill="rgb(var(--accent))" /><text x={i * 28 + 14} y="84" textAnchor="middle" fontSize="9" fill="#4A2B45">{v}</text></g>
      ))}
    </svg>
  );
}

export default function Insights() {
  const state = useAsync(async () => ({ summary: await api.summary(), checkins: await api.checkins() }));
  if (state.loading) return <Loading />;
  if (state.error || !state.data) return <ErrorBox message={state.error ?? "could not load"} retry={state.reload} />;
  const { summary: s, checkins } = state.data;
  const rows: [string, keyof CheckIn][] = [["mood", "mood"], ["energy", "energy"], ["pain", "pain"], ["skin", "skin"], ["sleep (h)", "sleep_hours"], ["water (glasses)", "hydration_glasses"]];

  return (
    <div className="space-y-4">
      <PageTitle sub="only what you've actually logged">Insights</PageTitle>
      <Card>
        <h2 className="text-2xl mb-2">cycle length history</h2>
        {s.cycle_lengths.length ? <><Bars values={s.cycle_lengths} label="recent cycle lengths in days" /><p className="text-xs text-plum/60">days between logged period starts, oldest to newest (last 12).</p></>
          : <Empty title="not enough data">log at least two period starts.</Empty>}
      </Card>
      <Card>
        <h2 className="text-2xl mb-2">check-in averages</h2>
        {checkins.length < MIN_CHECKINS ? <Empty title="not enough data yet">averages appear after {MIN_CHECKINS} check-ins (you have {checkins.length}).</Empty> : (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {rows.map(([name, key]) => { const a = avg(checkins.map((c) => c[key] as number | null)); return <div key={name}><dt className="label">{name}</dt><dd>{a ?? "too few answers"}</dd></div>; })}
          </dl>
        )}
      </Card>
      <Card><h2 className="text-2xl">phase patterns</h2><p className="text-xs uppercase tracking-wider text-gold mt-1">not built yet</p><p className="text-sm mt-2 text-plum/80">associations between symptoms and cycle phases need more logged data and a proper analysis module. nothing is shown here rather than guessing.</p></Card>
    </div>
  );
}
