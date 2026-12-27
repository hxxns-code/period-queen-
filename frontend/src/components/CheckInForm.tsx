import { useEffect, useMemo, useState } from "react";
import { api } from "../services/api";
import { addDays, fmtShort, todayIso } from "../services/dates";
import type { CheckIn, CheckInPatch } from "../types";
import { Sparkle } from "./Illustrations";
import { Skeleton } from "./ui";

const SUGGESTED = ["cramps", "headache", "bloating", "breakout", "tender breasts", "tired", "nausea", "back ache"];
type NumKey = "mood" | "energy" | "pain" | "skin";

function Scale({ label, low, high, from, to, value, onChange }: { label: string; low: string; high: string; from: number; to: number; value: number | null; onChange: (v: number | null) => void }) {
  const vals = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return (
    <fieldset>
      <legend className="eyebrow mb-2">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {vals.map((v) => (
          <button key={v} type="button" aria-pressed={value === v} aria-label={`${label} ${v}`} onClick={() => onChange(value === v ? null : v)}
            className={`num h-11 w-11 rounded-full border text-lg transition ${value === v ? "border-accent bg-accent text-white" : "border-line bg-paper"}`}>{v}</button>
        ))}
      </div>
      <p className="mt-1 flex justify-between text-xs text-ink-soft"><span>{low}</span><span>{high}</span></p>
    </fieldset>
  );
}

function Stepper({ label, unit, max, value, onChange }: { label: string; unit: string; max: number; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div>
      <p className="eyebrow mb-2" id={`st-${label}`}>{label}</p>
      <div className="flex items-center gap-3" role="group" aria-labelledby={`st-${label}`}>
        <button type="button" className="btn-quiet !w-11 !px-0" aria-label={`less ${label}`} onClick={() => onChange(Math.max(0, (value ?? 1) - 1))}>−</button>
        <span className="num min-w-[4.5rem] text-center text-3xl" aria-live="polite">{value ?? "–"}<span className="ml-1 text-xs font-sans text-ink-soft">{value === null ? "" : unit}</span></span>
        <button type="button" className="btn-quiet !w-11 !px-0" aria-label={`more ${label}`} onClick={() => onChange(Math.min(max, (value ?? -1) + 1))}>+</button>
        {value !== null && <button type="button" className="text-xs text-ink-soft underline" onClick={() => onChange(null)}>clear</button>}
      </div>
    </div>
  );
}

export default function CheckInForm({ day = todayIso(), onSaved }: { day?: string; onSaved?: (c: CheckIn) => void }) {
  const [loaded, setLoaded] = useState<CheckIn | null>(null);
  const [draft, setDraft] = useState<CheckInPatch>({});  // only what the user changed
  const [custom, setCustom] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  // Default day is "today" on the phone. The yesterday option covers logging in bed after
  // midnight for the day just lived, and tomorrow's date rolls in as soon as the phone does.
  const [selectedDay, setSelectedDay] = useState(day);
  const yesterday = addDays(day, -1);

  useEffect(() => {
    setLoaded(null); setDraft({}); setErr(null); setMsg(null);
    api.checkin(selectedDay).then(setLoaded).catch((e) => setLoadErr(e instanceof Error ? e.message : "could not load today's entry"));
  }, [selectedDay]);
  const value = <K extends keyof CheckInPatch>(k: K) => (k in draft ? draft[k] : loaded?.[k]) as CheckInPatch[K];
  const symptoms: string[] = (value("symptoms") as string[] | undefined) ?? [];
  const dirty = useMemo(() => Object.keys(draft).length > 0, [draft]);
  const set = (k: keyof CheckInPatch, v: CheckInPatch[keyof CheckInPatch]) => { setMsg(null); setDraft((d) => ({ ...d, [k]: v })); };
  const toggleSym = (s: string) => set("symptoms", symptoms.includes(s) ? symptoms.filter((x) => x !== s) : [...symptoms, s]);

  async function save() {
    setBusy(true); setErr(null); setMsg(null);
    try {
      const saved = await api.patchCheckin(selectedDay, draft);  // PATCH: untouched fields stay exactly as stored
      setLoaded(saved); setDraft({}); setMsg("saved. anything you left alone is unchanged."); onSaved?.(saved);
    } catch (e) { setErr(e instanceof Error ? e.message : "could not save"); } finally { setBusy(false); }
  }

  if (loadErr) return <p role="alert" className="text-sm text-danger">{loadErr}</p>;
  if (!loaded) return <div className="space-y-3"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;
  const num = (k: NumKey) => value(k) as number | null;
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="eyebrow mb-2">which day?</legend>
        <div className="flex flex-wrap gap-2" role="group" aria-label="check-in day">
          <button type="button" className="chip" aria-pressed={selectedDay === day} onClick={() => setSelectedDay(day)}>today · {fmtShort(day)}</button>
          <button type="button" className="chip" aria-pressed={selectedDay === yesterday} onClick={() => setSelectedDay(yesterday)}>yesterday · {fmtShort(yesterday)}</button>
        </div>
        <p className="mt-2 text-xs text-ink-soft">logging in bed after midnight? yesterday is the day you just lived.</p>
      </fieldset>
      <Scale label="mood" low="low" high="good" from={1} to={5} value={num("mood")} onChange={(v) => set("mood", v)} />
      <Scale label="energy" low="drained" high="full" from={1} to={5} value={num("energy")} onChange={(v) => set("energy", v)} />
      <Scale label="pain" low="none" high="severe" from={0} to={10} value={num("pain")} onChange={(v) => set("pain", v)} />
      <Scale label="skin" low="irritated" high="calm" from={1} to={5} value={num("skin")} onChange={(v) => set("skin", v)} />
      <Stepper label="sleep" unit="h" max={24} value={value("sleep_hours") as number | null} onChange={(v) => set("sleep_hours", v)} />
      <Stepper label="water" unit="glasses" max={30} value={value("hydration_glasses") as number | null} onChange={(v) => set("hydration_glasses", v)} />
      <fieldset>
        <legend className="eyebrow mb-2">anything else</legend>
        <div className="flex flex-wrap gap-2">
          {[...new Set([...SUGGESTED, ...symptoms])].map((s) => <button key={s} type="button" className="chip" aria-pressed={symptoms.includes(s)} onClick={() => toggleSym(s)}>{s}</button>)}
        </div>
        <div className="mt-3 flex gap-2">
          <input className="field" aria-label="add your own symptom" placeholder="add your own" maxLength={40} value={custom} onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && custom.trim()) { e.preventDefault(); toggleSym(custom.trim()); setCustom(""); } }} />
          <button type="button" className="btn-soft" disabled={!custom.trim()} onClick={() => { toggleSym(custom.trim()); setCustom(""); }}>add</button>
        </div>
      </fieldset>
      <p className="text-xs text-ink-soft">every question is optional. tap a number again to clear it.</p>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {msg && <p role="status" className="flex items-center gap-2 text-sm text-sage-deep"><Sparkle size={14} />{msg}</p>}
      <button className="btn w-full" disabled={busy || !dirty} onClick={save}>{busy ? "saving…" : dirty ? "save check-in" : "nothing to save yet"}</button>
    </div>
  );
}
