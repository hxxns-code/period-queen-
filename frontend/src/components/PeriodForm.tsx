import { useState, type FormEvent } from "react";
import { api } from "../services/api";
import { todayIso } from "../services/dates";
import type { Intensity, Period } from "../types";

export default function PeriodForm({ initial, defaultStart, onSaved, onCancel }: { initial?: Period; defaultStart?: string; onSaved: () => void; onCancel?: () => void }) {
  const [start, setStart] = useState(initial?.start_date ?? defaultStart ?? todayIso());
  const [end, setEnd] = useState(initial?.end_date ?? "");
  const [intensity, setIntensity] = useState<Intensity | "">(initial?.intensity ?? "");
  const [pain, setPain] = useState<string>(initial?.pain?.toString() ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null);
    if (end && end < start) return setErr("the end date can't be before the start date");
    if (start > todayIso()) return setErr("the start date can't be in the future");
    const body = { start_date: start, end_date: end || null, intensity: intensity || null, pain: pain === "" ? null : Number(pain), notes: notes.trim() || null };
    setBusy(true);
    try { initial ? await api.updatePeriod(initial.id, body) : await api.addPeriod(body); onSaved(); }
    catch (x) { setErr(x instanceof Error ? x.message : "could not save"); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="ps">start date</label><input id="ps" type="date" required max={todayIso()} className="input" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><label className="label" htmlFor="pe">end date (optional)</label><input id="pe" type="date" min={start} className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="pi">flow</label>
          <select id="pi" className="input" value={intensity} onChange={(e) => setIntensity(e.target.value as Intensity | "")}>
            <option value="">skip</option>{["spotting", "light", "medium", "heavy"].map((x) => <option key={x}>{x}</option>)}
          </select></div>
        <div><label className="label" htmlFor="pp">pain 0–10</label><input id="pp" type="number" min={0} max={10} className="input" value={pain} onChange={(e) => setPain(e.target.value)} placeholder="skip" /></div>
      </div>
      <div><label className="label" htmlFor="pn">notes</label><textarea id="pn" maxLength={2000} className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      {err && <p role="alert" className="text-sm text-rose">{err}</p>}
      <div className="flex gap-2"><button className="btn" disabled={busy}>{busy ? "saving…" : "save"}</button>{onCancel && <button type="button" className="btn-ghost" onClick={onCancel}>cancel</button>}</div>
    </form>
  );
}
