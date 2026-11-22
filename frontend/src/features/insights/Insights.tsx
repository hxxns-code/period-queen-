import { useState } from "react";
import { BarChart, HBars, LineChart } from "../../components/charts";
import { EmptyState, ErrorState, ScreenLoading, Segmented } from "../../components/ui";
import { useAsync } from "../../hooks/useAsync";
import { api } from "../../services/api";
import { fmtShort } from "../../services/dates";
import type { Insights as I } from "../../types";

const PHASES = ["menstrual", "follicular", "ovulatory", "luteal"];
const METRIC_LABEL: Record<string, string> = { mood: "mood", energy: "energy", pain: "pain", skin: "skin", sleep_hours: "sleep (h)", hydration_glasses: "water" };

function Block({ eyebrow, title, children, note }: { eyebrow: string; title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="surface-flat p-5">
      <p className="eyebrow">{eyebrow}</p><h2 className="mt-1 text-3xl">{title}</h2>
      <div className="mt-4">{children}</div>
      {note && <p className="mt-3 text-xs text-ink-soft">{note}</p>}
    </section>
  );
}
const Few = ({ children }: { children: React.ReactNode }) => <EmptyState scene="chart" title="not enough data yet">{children}</EmptyState>;

export default function Insights() {
  const [days, setDays] = useState<30 | 90 | 180>(90);
  const st = useAsync(() => api.insights(days), [days]);
  if (st.loading && !st.data) return <ScreenLoading />;
  if (st.error || !st.data) return <div className="pt-8"><ErrorState message={st.error ?? "could not load"} retry={st.reload} /></div>;
  const d: I = st.data;
  const series = (k: keyof I["series"][number]) => d.series.map((r) => ({ day: r.day, value: r[k] as number | null }));
  const count = (k: keyof I["series"][number]) => d.series.filter((r) => r[k] !== null).length;
  const avgLen = d.cycle_lengths.length ? Math.round((d.cycle_lengths.reduce((a, c) => a + c.days, 0) / d.cycle_lengths.length) * 10) / 10 : null;
  const pp = d.phase_patterns;

  return (
    <div className="pt-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="eyebrow">patterns, only from what you've logged</p><h1 className="text-5xl italic">Insights</h1></div>
        <Segmented label="time range" value={String(days) as "30" | "90" | "180"} onChange={(v) => setDays(Number(v) as 30 | 90 | 180)} options={[{ value: "30", label: "30d" }, { value: "90", label: "90d" }, { value: "180", label: "180d" }]} />
      </div>
      <p className="mt-2 text-sm text-ink-soft">{d.checkin_days} check-in day{d.checkin_days === 1 ? "" : "s"} in this range. missing days are left blank, never counted as zero.</p>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Block eyebrow="your cycles" title="cycle length" note="days between the first days of logged periods. gaps from unlogged cycles are skipped.">
          {d.cycle_lengths.length ? <BarChart data={d.cycle_lengths.map((c) => ({ label: fmtShort(c.start), value: c.days }))} unit="days" label="cycle length history" average={avgLen} /> : <Few>log at least two period starts.</Few>}
        </Block>
        <Block eyebrow="your periods" title="period length" note="from periods where you logged an end date.">
          {d.period_durations.length ? <BarChart data={d.period_durations.slice(-8).map((c) => ({ label: fmtShort(c.start), value: c.days }))} unit="days" label="period length history" /> : <Few>log an end date on a period to see its length.</Few>}
        </Block>
        <Block eyebrow="feeling" title="mood & energy" note="1 is low, 5 is good. a gap means you didn't answer that day.">
          {count("mood") + count("energy") >= 3 ? <><p className="eyebrow mb-1">mood</p><LineChart points={series("mood")} min={1} max={5} label="mood" /><p className="eyebrow mb-1 mt-4">energy</p><LineChart points={series("energy")} min={1} max={5} label="energy" color="rgb(var(--gold-deep))" /></> : <Few>a few more check-ins and this fills in.</Few>}
        </Block>
        <Block eyebrow="rest & water" title="sleep & hydration" note="hours slept and glasses of water you chose to log.">
          {count("sleep_hours") + count("hydration_glasses") >= 3 ? <><p className="eyebrow mb-1">sleep (hours)</p><LineChart points={series("sleep_hours")} min={0} max={12} label="sleep hours" /><p className="eyebrow mb-1 mt-4">water (glasses)</p><LineChart points={series("hydration_glasses")} min={0} max={12} label="water glasses" color="rgb(var(--sage-deep))" /></> : <Few>log sleep and water for a few days.</Few>}
        </Block>
        <Block eyebrow="body" title="pain & skin" note="pain: 0 none to 10 severe. skin: 1 irritated to 5 calm.">
          {count("pain") + count("skin") >= 3 ? <><p className="eyebrow mb-1">pain</p><LineChart points={series("pain")} min={0} max={10} label="pain" color="rgb(var(--danger))" /><p className="eyebrow mb-1 mt-4">skin</p><LineChart points={series("skin")} min={1} max={5} label="skin" /></> : <Few>pain and skin appear after a few check-ins.</Few>}
        </Block>
        <Block eyebrow="what you noted" title="most logged symptoms" note="days each symptom was logged in this range. not logging a symptom doesn't mean you didn't have it.">
          {d.symptoms.length ? <HBars label="symptom frequency" rows={d.symptoms.map((s) => ({ name: s.name, value: s.days }))} /> : <Few>symptoms you add to check-ins will show up here.</Few>}
        </Block>
      </div>

      <section className="surface mt-6 p-6">
        <p className="eyebrow">across your cycle</p><h2 className="mt-1 text-3xl">by estimated phase</h2>
        {pp.available && pp.by_phase ? (
          <>
            <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[420px] text-sm">
              <caption className="sr-only">average logged values by estimated cycle phase</caption>
              <thead><tr className="text-left"><th className="pb-2 pr-3 eyebrow">phase</th>{Object.keys(METRIC_LABEL).map((m) => <th key={m} className="pb-2 pr-2 eyebrow">{METRIC_LABEL[m]}</th>)}</tr></thead>
              <tbody>{PHASES.filter((p) => pp.by_phase![p]).map((p) => (
                <tr key={p} className="border-t border-line"><th scope="row" className="py-2 pr-3 text-left font-medium">{p}</th>
                  {Object.keys(METRIC_LABEL).map((m) => { const c = pp.by_phase![p][m]; return <td key={m} className="py-2 pr-2">{c ? <><span className="num text-lg">{c.mean}</span><span className="ml-1 text-[10px] text-ink-soft">n={c.n}</span></> : <span className="text-ink-soft">–</span>}</td>; })}</tr>))}</tbody>
            </table></div>
            <p className="mt-3 text-xs text-ink-soft">{pp.caveat}</p>
          </>
        ) : <Few>{pp.reason} this view only appears when there's enough to say anything honest.</Few>}
      </section>
    </div>
  );
}
