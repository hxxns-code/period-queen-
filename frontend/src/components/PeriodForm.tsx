import { useState, type FormEvent } from "react";
import { api } from "../services/api";
import { todayIso } from "../services/dates";
import type { Intensity, Period } from "../types";
import { Field } from "./ui";

const FLOW: Intensity[] = ["spotting", "light", "medium", "heavy"];

export default function PeriodForm({ initial, defaultStart, onSaved, onCancel }: { initial?: Period; defaultStart?: string; onSaved: (saved: Period) => void; onCancel?: () => void }) {
  const [start, setStart] = useState(initial?.start_date ?? defaultStart ?? todayIso());
  const [end, setEnd] = useState(initial?.end_date ?? "");
  const [flow, setFlow] = useState<Intensity | null>(initial?.intensity ?? null);
  const [pain, setPain] = useState<number | null>(initial?.pain ?? null);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = todayIso();

  function validate(): string | null {
    if (!start) return "choose a start date";
    if (start > today) return "the start date can't be in the future";
    if (end && end < start) return "the end date can't be before the start date";
    if (end && end > today) return "the end date can't be in the future";
    if (end && (new Date(end).getTime() - new Date(start).getTime()) / 86400000 > 20) return "a period longer than 21 days isn't accepted; please check the dates";
    return null;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const v = validate(); setErr(v);
    if (v) return;
    const body = { start_date: start, end_date: end || null, intensity: flow, pain, notes: notes.trim() || null, version: initial?.version };
    setBusy(true);
    try { const saved = initial ? await api.updatePeriod(initial.id, body) : await api.addPeriod(body); onSaved(saved); }
    catch (x) { setErr(x instanceof Error ? x.message : "could not save"); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div className="grid grid-cols-2 gap-3">
        <Field label="first day">{(id) => <input id={id} type="date" required max={today} className="field" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
        <Field label="last day" hint="leave empty if it hasn't ended">{(id) => <input id={id} type="date" min={start} max={today} className="field" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
      </div>
      <fieldset><legend className="eyebrow mb-2">flow</legend>
        <div className="flex flex-wrap gap-2">{FLOW.map((f) => <button key={f} type="button" className="chip" aria-pressed={flow === f} onClick={() => setFlow(flow === f ? null : f)}>{f}</button>)}</div></fieldset>
      <Field label={`pain ${pain ?? "–"} / 10`} hint="optional">{(id) => <input id={id} type="range" min={0} max={10} className="w-full accent-[rgb(var(--accent))]" value={pain ?? 0} onChange={(e) => setPain(Number(e.target.value))} />}</Field>
      {pain !== null && <button type="button" className="text-xs underline text-ink-soft" onClick={() => setPain(null)}>clear pain</button>}
      <Field label="notes">{(id) => <textarea id={id} maxLength={2000} rows={3} className="field !py-3" value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <div className="flex gap-3"><button className="btn flex-1" disabled={busy}>{busy ? "saving…" : initial ? "save changes" : "log period"}</button>{onCancel && <button type="button" className="btn-quiet" onClick={onCancel}>cancel</button>}</div>
    </form>
  );
}
