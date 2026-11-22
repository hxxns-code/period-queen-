/** Small dependency-free SVG charts. Only logged data is drawn; gaps stay gaps. */
import { fmtShort } from "../services/dates";

const W = 320;
const axis = "rgb(var(--ink-soft))";

export function BarChart({ data, unit, label, average }: { data: { label: string; value: number }[]; unit: string; label: string; average?: number | null }) {
  const H = 150, pad = { l: 26, r: 6, t: 14, b: 26 };
  const max = Math.max(...data.map((d) => d.value), average ?? 0, 1) * 1.15;
  const bw = (W - pad.l - pad.r) / data.length;
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${label}: ${data.map((d) => `${d.label} ${d.value} ${unit}`).join(", ")}`}>
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="rgb(var(--line))" />
        {data.map((d, i) => (
          <g key={i}>
            <rect x={pad.l + i * bw + bw * 0.18} width={bw * 0.64} y={y(d.value)} height={y(0) - y(d.value)} rx="6" fill="rgb(var(--accent))" fillOpacity=".85" />
            <text x={pad.l + i * bw + bw / 2} y={y(d.value) - 4} textAnchor="middle" fontSize="11" fill="rgb(var(--ink))" className="num">{d.value}</text>
            <text x={pad.l + i * bw + bw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill={axis}>{d.label}</text>
          </g>
        ))}
        {average ? <g><line x1={pad.l} x2={W - pad.r} y1={y(average)} y2={y(average)} stroke="rgb(var(--gold-deep))" strokeDasharray="4 4" /><text x={W - pad.r} y={y(average) - 4} textAnchor="end" fontSize="11" fill="rgb(var(--gold-deep))">average {average}</text></g> : null}
      </svg>
    </figure>
  );
}

export function LineChart({ points, min, max, label, color = "rgb(var(--accent))" }: { points: { day: string; value: number | null }[]; min: number; max: number; label: string; color?: string }) {
  const H = 140, pad = { l: 22, r: 8, t: 10, b: 22 };
  const n = Math.max(points.length - 1, 1);
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * i) / n;
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - (v - min) / (max - min));
  const segs: { i: number; v: number }[][] = [[]];
  points.forEach((p, i) => { if (p.value === null) segs.push([]); else segs[segs.length - 1].push({ i, v: p.value }); });
  const have = points.filter((p) => p.value !== null).length;
  const ticks = [min, Math.round((min + max) / 2), max];
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${label}: ${have} logged days`}>
        {ticks.map((t) => <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="rgb(var(--line))" strokeDasharray="2 4" /><text x={pad.l - 6} y={y(t) + 3} textAnchor="end" fontSize="11" fill={axis} className="num">{t}</text></g>)}
        {segs.filter((s) => s.length > 1).map((s, k) => <path key={k} d={s.map((p, j) => `${j ? "L" : "M"}${x(p.i)} ${y(p.v)}`).join("")} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />)}
        {points.map((p, i) => p.value !== null && <circle key={i} cx={x(i)} cy={y(p.value)} r="3" fill="#FFFDF9" stroke={color} strokeWidth="1.6" />)}
        {points.length > 0 && <><text x={pad.l} y={H - 6} fontSize="11" fill={axis}>{fmtShort(points[0].day)}</text><text x={W - pad.r} y={H - 6} textAnchor="end" fontSize="11" fill={axis}>{fmtShort(points[points.length - 1].day)}</text></>}
      </svg>
    </figure>
  );
}

export function HBars({ rows, label }: { rows: { name: string; value: number }[]; label: string }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul aria-label={label} className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.name} className="grid grid-cols-[112px_1fr_28px] items-center gap-2 text-sm">
          <span className="truncate">{r.name}</span>
          <span className="h-2.5 rounded-full bg-accent-soft"><span className="block h-full rounded-full bg-accent" style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="num text-right text-ink-soft">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}
