import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "../../app/theme";
import Calendar from "../../components/Calendar";
import CheckInForm from "../../components/CheckInForm";
import HairDivider from "../../components/HairDivider";
import PeriodForm from "../../components/PeriodForm";
import { Card, Empty, ErrorBox, Loading, PageTitle } from "../../components/ui";
import { useAsync } from "../../hooks/useAsync";
import { api } from "../../services/api";
import { parse } from "../../services/dates";

export default function Home() {
  const state = useAsync(async () => {
    const [summary, periods, quran, me] = await Promise.all([api.summary(), api.periods(), api.quranDaily(), api.me()]);
    return { summary, periods, quran, me };
  });
  const { setEstimatedPhase } = useTheme();
  const [logging, setLogging] = useState(false);
  useEffect(() => { if (state.data) setEstimatedPhase(state.data.summary.phase); }, [state.data, setEstimatedPhase]);

  if (state.loading) return <Loading />;
  if (state.error || !state.data) return <ErrorBox message={state.error ?? "could not load"} retry={state.reload} />;
  const { summary: s, periods, quran, me } = state.data;
  const next = s.next_period_estimate ? parse(s.next_period_estimate).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : null;
  const d = s.days_until_next_estimate;

  return (
    <div className="space-y-4">
      <PageTitle sub="your cycle. your wellbeing. your crown.">hey{me.display_name ? `, ${me.display_name}` : ""}</PageTitle>
      <HairDivider />
      <Card>
        {s.cycle_day ? (
          <>
            <p className="text-xs uppercase tracking-wider text-plum/60">estimated</p>
            <p className="font-display text-3xl">day {s.cycle_day}{s.phase !== "unknown" && <span className="text-accent"> · {s.phase} phase</span>}</p>
            {next ? <p className="text-sm mt-2">next period estimated around <strong>{next}</strong>{d !== null && (d >= 0 ? ` (in about ${d} days)` : ` (${-d} days ago)`)}. this is an estimate, not a certainty.</p>
              : <p className="text-sm mt-2">log one more period start to get an estimate.</p>}
            {s.notes.map((n) => <p key={n} className="text-xs text-plum/60 mt-1">{n}</p>)}
          </>
        ) : <Empty title="no cycle yet">log your most recent period start to begin.</Empty>}
        <div className="mt-4">
          {logging ? <PeriodForm onSaved={() => { setLogging(false); state.reload(); }} onCancel={() => setLogging(false)} /> : <button className="btn" onClick={() => setLogging(true)}>log a period</button>}
        </div>
      </Card>
      <Card><Calendar periods={periods} estimate={s.next_period_estimate} /></Card>
      <Card>
        <h2 className="text-2xl mb-2">daily verse</h2>
        {quran.verse ? (
          <><p dir="rtl" lang="ar" className="text-2xl leading-loose">{quran.verse.arabic}</p><p className="text-sm mt-2">{quran.verse.translation}</p><p className="text-xs text-plum/60 mt-1">{quran.verse.surah_name} {quran.verse.ayah}</p></>
        ) : <p className="text-sm text-plum/70">no verses have been added yet. verses are only shown from a curated, verified list (see docs).</p>}
      </Card>
      <Card><h2 className="text-2xl mb-3">quick check-in</h2><CheckInForm /></Card>
      <p className="text-xs text-center text-plum/50 px-4">period queen offers general tracking and education. it can't diagnose anything. <Link className="underline" to="/me">privacy</Link></p>
    </div>
  );
}
