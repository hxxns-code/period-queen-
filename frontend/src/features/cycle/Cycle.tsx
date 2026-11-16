import { useState } from "react";
import Calendar from "../../components/Calendar";
import PeriodForm from "../../components/PeriodForm";
import { Card, Empty, ErrorBox, Loading, PageTitle } from "../../components/ui";
import { useAsync } from "../../hooks/useAsync";
import { api } from "../../services/api";
import type { Period } from "../../types";

export default function Cycle() {
  const state = useAsync(async () => ({ periods: await api.periods(), summary: await api.summary() }));
  const [editing, setEditing] = useState<Period | "new" | null>(null);
  const [pickedDate, setPickedDate] = useState<string | undefined>();
  const [err, setErr] = useState<string | null>(null);

  if (state.loading) return <Loading />;
  if (state.error || !state.data) return <ErrorBox message={state.error ?? "could not load"} retry={state.reload} />;
  const { periods, summary: s } = state.data;
  const done = () => { setEditing(null); setPickedDate(undefined); state.reload(); };

  async function remove(p: Period) {
    if (!window.confirm(`delete the period starting ${p.start_date}?`)) return;
    try { await api.deletePeriod(p.id); state.reload(); } catch (e) { setErr(e instanceof Error ? e.message : "could not delete"); }
  }

  return (
    <div className="space-y-4">
      <PageTitle sub="tap a date to log a period starting that day">Cycle</PageTitle>
      <Card><Calendar periods={periods} estimate={s.next_period_estimate} onPick={(d) => { setPickedDate(d); setEditing("new"); }} /></Card>
      <Card>
        <h2 className="text-2xl mb-2">your numbers</h2>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="label">average cycle</dt><dd>{s.average_cycle_length ? `${s.average_cycle_length} days` : "not enough data"}</dd></div>
          <div><dt className="label">variability (std dev)</dt><dd>{s.cycle_length_std !== null ? `${s.cycle_length_std} days` : "not enough data"}</dd></div>
          <div><dt className="label">average bleeding</dt><dd>{s.average_period_duration ? `${s.average_period_duration} days` : "log end dates to see this"}</dd></div>
          <div><dt className="label">range</dt><dd>{s.cycle_length_range ? `${s.cycle_length_range[0]}–${s.cycle_length_range[1]} days` : "not enough data"}</dd></div>
        </dl>
        <p className="text-xs text-plum/60 mt-3">these come only from dates you've logged. estimates get better with more cycles and are less reliable if your cycles vary.</p>
      </Card>
      {editing && <Card><h2 className="text-2xl mb-3">{editing === "new" ? "log a period" : "edit period"}</h2><PeriodForm key={pickedDate ?? (editing === "new" ? "new" : editing.id)} initial={editing === "new" ? undefined : editing} defaultStart={pickedDate} onSaved={done} onCancel={() => { setEditing(null); setPickedDate(undefined); }} /></Card>}
      <Card>
        <div className="flex items-center justify-between mb-2"><h2 className="text-2xl">history</h2>{!editing && <button className="btn" onClick={() => setEditing("new")}>add</button>}</div>
        {err && <p role="alert" className="text-sm text-rose mb-2">{err}</p>}
        {periods.length === 0 ? <Empty title="nothing logged yet">your history will appear here.</Empty> : (
          <ul className="divide-y divide-gold/20">
            {periods.map((p) => (
              <li key={p.id} className="py-3 flex items-center justify-between text-sm">
                <div><p>{p.start_date}{p.end_date ? ` → ${p.end_date}` : " (end not logged)"}</p><p className="text-xs text-plum/60">{[p.intensity, p.pain !== null ? `pain ${p.pain}/10` : null].filter(Boolean).join(" · ") || "no details"}</p></div>
                <div className="flex gap-2"><button className="btn-ghost" onClick={() => setEditing(p)}>edit</button><button className="btn-ghost" onClick={() => remove(p)}>delete</button></div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
