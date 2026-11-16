import { useState } from "react";
import { api } from "../services/api";
import { todayIso } from "../services/dates";

const scale = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from);

function Pick({ label, values, value, onChange }: { label: string; values: number[]; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div><span className="label">{label}</span>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {values.map((v) => (
          <button type="button" key={v} aria-pressed={value === v} onClick={() => onChange(value === v ? null : v)}
            className={`w-9 h-9 rounded-full text-sm border ${value === v ? "bg-accent text-white border-accent" : "border-gold/40 bg-white"}`}>{v}</button>
        ))}
      </div>
    </div>
  );
}

export default function CheckInForm({ onSaved }: { onSaved?: () => void }) {
  const [f, setF] = useState<{ mood: number | null; energy: number | null; pain: number | null; skin: number | null; sleep_hours: number | null; hydration_glasses: number | null }>(
    { mood: null, energy: null, pain: null, skin: null, sleep_hours: null, hydration_glasses: null });
  const [symptoms, setSymptoms] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: number | null) => setF((p) => ({ ...p, [k]: v }));
  const empty = Object.values(f).every((v) => v === null) && !symptoms.trim();

  async function save() {
    setBusy(true); setErr(null); setMsg(null);
    try {
      await api.saveCheckin({ day: todayIso(), ...f, symptoms: symptoms.split(",").map((s) => s.trim()).filter(Boolean) });
      setMsg("saved. you can skip anything you like."); onSaved?.();
    } catch (e) { setErr(e instanceof Error ? e.message : "could not save"); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3">
      <Pick label="mood (1 low – 5 good)" values={scale(5)} value={f.mood} onChange={set("mood")} />
      <Pick label="energy (1–5)" values={scale(5)} value={f.energy} onChange={set("energy")} />
      <Pick label="pain (0–10)" values={scale(11, 0)} value={f.pain} onChange={set("pain")} />
      <Pick label="skin (1 rough – 5 clear)" values={scale(5)} value={f.skin} onChange={set("skin")} />
      <Pick label="sleep (hours)" values={scale(12)} value={f.sleep_hours} onChange={set("sleep_hours")} />
      <Pick label="water (glasses)" values={scale(12)} value={f.hydration_glasses} onChange={set("hydration_glasses")} />
      <div><label className="label" htmlFor="sy">other symptoms (comma separated)</label><input id="sy" className="input" value={symptoms} onChange={(e) => setSymptoms(e.target.value)} placeholder="e.g. cramps, headache" /></div>
      {err && <p role="alert" className="text-sm text-rose">{err}</p>}
      {msg && <p role="status" className="text-sm text-plum/70">{msg}</p>}
      <button className="btn" disabled={busy || empty} onClick={save}>{busy ? "saving…" : "save check-in"}</button>
    </div>
  );
}
