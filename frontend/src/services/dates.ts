export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const todayIso = () => iso(new Date());

/** 6x7 grid of ISO dates (Monday-first) covering the month of `anchor`. */
export function monthGrid(anchor: Date): { date: string; inMonth: boolean }[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(first.getFullYear(), first.getMonth(), 1 - offset + i);
    return { date: iso(d), inMonth: d.getMonth() === anchor.getMonth() };
  });
}

/** Dates (inclusive) covered by recorded periods. Open-ended periods are shown for 1 day only (no guessing). */
export function periodDays(periods: { start_date: string; end_date: string | null }[]): Set<string> {
  const out = new Set<string>();
  for (const p of periods) {
    const end = p.end_date ? parse(p.end_date) : parse(p.start_date);
    for (let d = parse(p.start_date); d <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) out.add(iso(d));
  }
  return out;
}
