export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const todayIso = () => iso(new Date());
export const addDays = (s: string, n: number) => { const d = parse(s); return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
export const fmtShort = (s: string) => parse(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const fmtMed = (s: string) => parse(s).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
export const fmtLong = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

/** 6x7 grid of ISO dates (Monday-first) covering the month of `anchor`. */
export function monthGrid(anchor: Date): { date: string; inMonth: boolean }[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(first.getFullYear(), first.getMonth(), 1 - offset + i);
    return { date: iso(d), inMonth: d.getMonth() === anchor.getMonth() };
  });
}

/** Dates covered by LOGGED periods. An open period only shows its start day (no guessing how long it lasts). */
export function periodDays(periods: { start_date: string; end_date: string | null }[]): Set<string> {
  const out = new Set<string>();
  for (const p of periods) {
    const end = p.end_date ?? p.start_date;
    for (let d = p.start_date; d <= end; d = addDays(d, 1)) out.add(d);
  }
  return out;
}

export function rangeDays(from: string, to: string): Set<string> {
  const out = new Set<string>();
  for (let d = from; d <= to; d = addDays(d, 1)) out.add(d);
  return out;
}

export function greeting(h = new Date().getHours()) { return h < 5 ? "Hello" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; }

/** The device's IANA timezone (its region), e.g. "Europe/Berlin". Null if unavailable. */
export function deviceTimeZone(): string | null {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; }
}

/** The timezone to store, or null when the stored one already matches the device's region. */
export function timezoneToSync(stored: string | null | undefined, device: string | null): string | null {
  return device && device !== stored ? device : null;
}
