import { useState } from "react";
import Calendar from "../../components/Calendar";
import { PhaseGlyph } from "../../components/Illustrations";
import PeriodForm from "../../components/PeriodForm";
import { EmptyState, ErrorState, ScreenLoading, SectionTitle, Sheet } from "../../components/ui";
import { useAsync } from "../../hooks/useAsync";
import { api } from "../../services/api";
import { fmtShort, todayIso } from "../../services/dates";
import type { Period } from "../../types";

function Stat({ value, unit, label }: { value: string; unit?: string; label: string }) {
  return (
    <div className="flex-1 px-3 text-center first:pl-0 last:pr-0">
      <p className="num text-[2.6rem] leading-none">{value}<span className="ml-0.5 font-sans text-xs text-ink-soft">{unit}</span></p>
      <p className="eyebrow mt-2">{label}</p>
    </div>
  );
}

export default function Cycle() {
  const state = useAsync(async () => ({ periods: await api.periods(), summary: await api.summary() }));
  const [editing, setEditing] = useState<Period | "new" | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Period | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (state.loading && !state.data) return <ScreenLoading />;
  if (state.error || !state.data) return <div className="pt-8"><ErrorState message={state.error ?? "could not load"} retry={state.reload} /></div>;
  const { periods, summary: s } = state.data;
  const today = todayIso();
  const done = () => { setEditing(null); setPicked(null); state.reload(); };
  const covering = picked ? periods.find((p) => picked >= p.start_date && picked <= (p.end_date ?? p.start_date)) : null;
  const inRange = picked && s.next_period && picked >= s.next_period.earliest && picked <= s.next_period.latest;

  async function remove() {
    if (!removing) return;
    try { await api.deletePeriod(removing.id); setRemoving(null); state.reload(); } catch (e) { setErr(e instanceof Error ? e.message : "could not delete"); }
  }

  return (
    <div className="pt-6">
      <div className="flex items-end justify-between gap-4">
        <div><p className="eyebrow">your rhythm</p><h1 className="text-5xl italic">Cycle</h1></div>
        <button className="btn" onClick={() => { setPicked(null); setEditing("new"); }}>log period</button>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-[1.15fr_1fr]">
        <section className="surface p-5">
          <Calendar periods={periods} summary={s} selected={picked} onPick={(d) => setPicked(d === picked ? null : d)} />
          {picked && (
            <div className="surface-tint mt-5 p-4 text-sm" aria-live="polite">
              <p className="font-medium">{fmtShort(picked)}</p>
              {covering ? (<><p className="mt-1">period logged{covering.intensity ? ` · ${covering.intensity} flow` : ""}{covering.pain !== null ? ` · pain ${covering.pain}/10` : ""}.</p><button className="btn-quiet mt-3" onClick={() => setEditing(covering)}>edit this period</button></>)
                : picked <= today ? (<><p className="mt-1 text-ink-soft">nothing logged for this day.</p><button className="btn-soft mt-3" onClick={() => setEditing("new")}>a period started here</button></>)
                : <p className="mt-1 text-ink-soft">{inRange ? "this day falls inside your estimated range. it's an estimate, not a certainty." : "a future day. you can't log ahead."}</p>}
            </div>
          )}
        </section>

        <div className="space-y-6">
          <section>
            <SectionTitle eyebrow="from what you've logged">your numbers</SectionTitle>
            <div className="mt-4 flex divide-x divide-line">
              <Stat value={s.average_cycle_length ? String(s.average_cycle_length) : "–"} unit="days" label="avg cycle" />
              <Stat value={s.average_period_duration ? String(s.average_period_duration) : "–"} unit="days" label="avg period" />
              <Stat value={s.cycle_length_std !== null ? `±${s.cycle_length_std}` : "–"} unit="days" label="variation" />
            </div>
            <p className="mt-3 text-sm text-ink-soft">{s.average_cycle_length ? `your logged cycles show ${s.consistency}.` : "log two period starts to see your average."} {s.next_period ? `estimated next period: ${fmtShort(s.next_period.earliest)}–${fmtShort(s.next_period.latest)} (${s.next_period.confidence} confidence).` : ""}</p>
            {s.ovulation_estimate && <p className="mt-2 flex gap-2 text-xs text-ink-soft"><PhaseGlyph phase="ovulatory" size={16} /><span>{s.ovulation_estimate.note}</span></p>}
            {s.notes.map((n) => <p key={n} className="mt-2 text-xs text-ink-soft">{n}</p>)}
          </section>

          <section className="surface-flat p-5">
            <SectionTitle eyebrow="history">your periods</SectionTitle>
            {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
            {periods.length === 0 ? <EmptyState scene="calendar" title="nothing logged yet">your history will gather here, one period at a time.</EmptyState> : (
              <ol className="mt-4 space-y-0">
                {periods.map((p) => (
                  <li key={p.id} className="relative border-l border-gold/50 pb-5 pl-5 last:pb-0">
                    <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-accent" aria-hidden="true" />
                    <p className="num text-xl">{fmtShort(p.start_date)}{p.end_date ? ` – ${fmtShort(p.end_date)}` : ""}</p>
                    <p className="text-sm text-ink-soft">{p.end_date ? `${(new Date(p.end_date).getTime() - new Date(p.start_date).getTime()) / 86400000 + 1} days` : "end not logged"}{p.intensity ? ` · ${p.intensity}` : ""}{p.pain !== null ? ` · pain ${p.pain}/10` : ""}</p>
                    {p.notes && <p className="mt-1 text-sm italic">{p.notes}</p>}
                    <div className="mt-2 flex gap-2"><button className="btn-quiet !min-h-[40px] !px-4" onClick={() => setEditing(p)}>edit</button><button className="btn-quiet !min-h-[40px] !px-4" onClick={() => setRemoving(p)}>delete</button></div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "log a period" : "edit period"}>
        {editing && <PeriodForm key={editing === "new" ? `new-${picked}` : editing.id} initial={editing === "new" ? undefined : editing} defaultStart={picked && picked <= today ? picked : undefined} onSaved={done} onCancel={() => setEditing(null)} />}
      </Sheet>
      <Sheet open={removing !== null} onClose={() => setRemoving(null)} title="delete this period?">
        <p className="text-sm text-ink-soft">{removing && `${fmtShort(removing.start_date)}${removing.end_date ? ` – ${fmtShort(removing.end_date)}` : ""}`} will be removed and your estimates will be recalculated. this can't be undone.</p>
        <div className="mt-5 flex gap-3"><button className="btn-danger flex-1" onClick={remove}>delete</button><button className="btn-quiet" onClick={() => setRemoving(null)}>keep it</button></div>
      </Sheet>
    </div>
  );
}
