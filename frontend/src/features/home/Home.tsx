import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../../app/AppContext";
import Calendar from "../../components/Calendar";
import CheckInForm from "../../components/CheckInForm";
import CycleOrbit, { PHASE_COPY } from "../../components/CycleOrbit";
import { BraidDivider, BraidProgress } from "../../components/Braid";
import { Bow, Moonie, Sparkle, Tower } from "../../components/Illustrations";
import PeriodForm from "../../components/PeriodForm";
import { EmptyState, ErrorState, ScreenLoading, SectionTitle, Sheet, Skeleton } from "../../components/ui";
import { useAsync } from "../../hooks/useAsync";
import { api } from "../../services/api";
import { fmtLong, fmtMed, fmtShort, greeting, todayIso } from "../../services/dates";
import type { CheckIn, Summary } from "../../types";

const NOTES = [
  "you don't have to do everything today. one kind thing for yourself counts.",
  "a glass of water and a slow breath is a perfectly good start.",
  "rest is part of taking care of yourself, not a reward you earn.",
  "notice how you feel today. you don't have to fix it.",
  "being gentle with yourself is allowed, even on busy days.",
  "small routines add up. so does being kind about the days you skip them.",
  "your body is allowed to be different from yesterday.",
];
const noteForToday = () => NOTES[Math.floor(Date.now() / 86400000) % NOTES.length];

const CONF: Record<string, string> = { low: "low confidence", medium: "medium confidence", high: "higher confidence" };

function NextPeriod({ s }: { s: Summary }) {
  const n = s.next_period;
  if (s.status === "period_end_not_logged")
    return <p className="text-sm text-ink-soft">this period has no end date yet. <Link className="underline" to="/cycle">add it</Link> to keep your numbers accurate.</p>;

  if (s.status === "period_in_progress")
    return (
      <div>
        <p className="eyebrow">you're on your period</p>
        <p className="num mt-1 text-3xl">day {s.cycle_day}</p>
        {n && <p className="mt-1 text-sm text-ink-soft">your next period is expected around {fmtMed(n.expected)}.</p>}
      </div>
    );

  if (!n)
    return (
      <div>
        <p className="eyebrow">next period · estimate</p>
        <p className="mt-2 font-display text-xl italic text-ink-soft">{s.recorded_periods === 0 ? "log your first period and an estimate appears here." : "log one more period start and an estimate appears here."}</p>
      </div>
    );

  const d = n.days_until_expected;
  const status = s.prediction_status;
  const trend = s.trend;
  const conf = CONF[n.confidence];
  const basis = n.basis === "self_reported" ? "the typical length you entered" : "your recorded cycle history";

  let headline: string, sub: string;
  if (status === "passed") {
    headline = "your period hasn't been logged yet";
    sub = `it was expected around ${fmtShort(n.expected)}. if it started, log it so your estimates stay useful.`;
  } else if (status === "expected") {
    headline = "your period is expected around now";
    sub = `estimated window ${fmtShort(n.earliest)} – ${fmtShort(n.latest)}.`;
  } else if (status === "approaching") {
    headline = d === 1 ? "your period is expected tomorrow" : `your period is expected in ${d} days`;
    sub = `around ${fmtShort(n.expected)}.`;
  } else {
    headline = "your next period is expected around";
    sub = `in about ${d} day${d === 1 ? "" : "s"}.`;
  }

  return (
    <div>
      <p className="eyebrow">next period · estimate</p>
      <p className="font-display text-2xl italic leading-tight mt-1">{headline}</p>
      <p className="num mt-2 text-4xl leading-none">{fmtMed(n.expected)}</p>
      <p className="mt-2 text-sm text-ink-soft">{sub}</p>
      {trend === "earlier" && <p className="mt-2 text-sm text-accent-deep">your recent cycles have been shorter, so it may arrive earlier than this.</p>}
      {trend === "later" && <p className="mt-2 text-sm text-accent-deep">your recent cycles have been longer, so it may arrive a little later.</p>}
      <p className="mt-2 text-xs text-ink-soft">based on {basis} · {conf}</p>
    </div>
  );
}

function TodayCard({ c, onOpen }: { c: CheckIn | null; onOpen: () => void }) {
  const answered = c ? [c.mood, c.energy, c.pain, c.skin, c.sleep_hours, c.hydration_glasses].filter((v) => v !== null).length : 0;
  const bits = c ? [c.mood && `mood ${c.mood}/5`, c.energy && `energy ${c.energy}/5`, c.pain !== null && `pain ${c.pain}/10`, c.sleep_hours !== null && `${c.sleep_hours}h sleep`, c.hydration_glasses !== null && `${c.hydration_glasses} glasses`, ...c.symptoms].filter(Boolean) as string[] : [];
  return (
    <section className="surface-flat p-5">
      <p className="eyebrow">today</p>
      <h2 className="mt-1 text-3xl">{bits.length ? "you checked in" : "how are you today?"}</h2>
      <div className="mt-3"><BraidProgress value={answered} max={6} label="check-in answers today" /><p className="mt-1 text-xs text-ink-soft">your braid grows with each answer. skipping is always fine.</p></div>
      {bits.length ? <div className="mt-3 flex flex-wrap gap-2">{bits.map((b) => <span key={b} className="chip">{b}</span>)}</div> : <p className="mt-1 text-sm text-ink-soft">a few taps, and you can skip anything.</p>}
      <button className="btn-soft mt-4" onClick={onOpen}>{bits.length ? "edit check-in" : "check in"}</button>
    </section>
  );
}

export default function Home() {
  const { auth, setEstimatedPhase } = useApp();
  const state = useAsync(async () => {
    const [summary, periods, quran, today] = await Promise.all([api.summary(), api.periods(), api.quranDaily(), api.checkin(todayIso())]);
    return { summary, periods, quran, today };
  });
  const [sheet, setSheet] = useState<null | "period" | "checkin">(null);
  const [week, setWeek] = useState<{ sleep: number | null; days: number } | null>(null);
  useEffect(() => { if (state.data) setEstimatedPhase(state.data.summary.phase); }, [state.data, setEstimatedPhase]);
  useEffect(() => {
    api.checkins().then((rows) => { const w = rows.slice(0, 7).filter((r) => r.sleep_hours !== null); setWeek({ sleep: w.length ? Math.round((w.reduce((a, r) => a + (r.sleep_hours ?? 0), 0) / w.length) * 10) / 10 : null, days: w.length }); }).catch(() => {});
  }, [state.data]);

  if (state.loading && !state.data) return <ScreenLoading />;
  if (state.error || !state.data) return <div className="pt-8"><ErrorState message={state.error ?? "could not load"} retry={state.reload} /></div>;
  const { summary: s, periods, quran, today } = state.data;
  const name = auth.kind === "in" ? auth.me.display_name : null;
  const phase = PHASE_COPY[s.phase];
  const done = () => { setSheet(null); state.reload(); };

  return (
    <div className="pt-6">
      <header className="relative">
        <p className="eyebrow">{fmtLong(new Date())}</p>
        <h1 className="mt-2 max-w-[11ch] text-[2.9rem] italic leading-[1.02] md:text-6xl">{greeting()}{name ? `, ${name}` : ""}</h1>
        <div className="absolute -right-4 -top-4"><Tower size={92} /></div>
      </header>
      <div className="my-4"><BraidDivider /></div>

      <div className="grid gap-6 md:grid-cols-[1.05fr_1fr] md:gap-8">
        <div className="space-y-6">
          <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="surface-tint relative overflow-hidden bg-gradient-to-br from-glow/60 via-accent-soft to-paper px-5 pb-6 pt-7 shadow-petal">
            <div className="absolute right-3 top-3 opacity-90"><Bow size={38} /></div>
            <Sparkle className="absolute left-5 top-6" size={14} /><Sparkle className="absolute right-12 bottom-24" size={10} delay={1.2} /><Sparkle className="absolute left-8 bottom-32" size={9} delay={0.6} />
            <CycleOrbit summary={s}>
              {s.cycle_day ? <>
                <span className="eyebrow">cycle day</span>
                <span className="num text-[4.2rem] leading-none">{s.cycle_day}</span>
                <span className="mt-1 text-xs font-medium text-accent-deep">{phase.name}</span>
              </> : <span className="font-display text-xl italic text-ink-soft">your cycle will appear here</span>}
            </CycleOrbit>
            <p className="mt-3 text-center text-xs text-ink-soft">estimated phases · {phase.line}</p>
            <div className="hairline my-5" />
            <NextPeriod s={s} />
            {s.notes.slice(0, 2).map((n) => <p key={n} className="mt-2 text-xs text-ink-soft">{n}</p>)}
            <button className="btn mt-5 w-full" onClick={() => setSheet("period")}>{s.status === "period_in_progress" ? "update this period" : "log a period"}</button>
          </motion.section>
          <TodayCard c={today} onOpen={() => setSheet("checkin")} />
          {week?.sleep != null && <p className="px-1 text-sm text-ink-soft">this week you logged sleep on {week.days} day{week.days === 1 ? "" : "s"}, averaging <span className="num text-lg text-ink">{week.sleep}</span> hours.</p>}
        </div>

        <div className="space-y-6">
          <section className="surface p-5">
            <SectionTitle eyebrow="calendar" action={<Link to="/cycle" className="text-sm underline text-ink-soft">open</Link>}>this month</SectionTitle>
            <div className="mt-3"><Calendar periods={periods} summary={s} compact /></div>
            <p className="mt-3 text-xs text-ink-soft">solid = logged. dashed = estimated range, not certain.</p>
          </section>
          <section className="surface-flat relative p-5 pr-24">
            <p className="eyebrow">a little note</p>
            <p className="mt-2 font-display text-2xl italic leading-snug">{noteForToday()}</p>
            <div className="absolute bottom-3 right-3"><Moonie size={64} /></div>
          </section>
          <section className="surface-flat p-5" aria-labelledby="verse-h">
            <p className="eyebrow" id="verse-h">daily verse</p>
            {quran.verse ? (
              <figure className="mt-3">
                <blockquote>
                  <p dir="rtl" lang="ar" className="font-quran text-[1.7rem] leading-[2.3] text-ink md:text-[1.9rem]">{quran.verse.arabic}</p>
                  <p className="mt-3 text-[15px] leading-relaxed" lang="en">{quran.verse.translation}</p>
                </blockquote>
                <figcaption className="mt-3 text-sm text-ink-soft">
                  <span className="font-medium text-ink">{quran.verse.surah_name}</span> <span className="num">{quran.verse.reference}</span> · {quran.verse.translation_name}
                </figcaption>
                <details className="mt-2 text-xs text-ink-soft">
                  <summary className="cursor-pointer">sources and licence</summary>
                  <p className="mt-1">arabic: {quran.verse.attribution.arabic}.</p><p className="mt-1">translation: {quran.verse.attribution.translation}.</p>
                  <p className="mt-1">{quran.verse.attribution.licence}. {quran.verse.attribution.review_status}.</p>
                </details>
              </figure>
            ) : <EmptyState scene="welcome" title="no verse available">the verse list couldn't be loaded. the rest of the app is unaffected.</EmptyState>}
          </section>
        </div>
      </div>
      <p className="mx-auto mt-10 max-w-sm text-center text-xs text-ink-soft">period queen offers tracking and general education. it can't diagnose anything, and estimates aren't medical advice or contraception.</p>

      <Sheet open={sheet === "period"} onClose={() => setSheet(null)} title="log a period"><PeriodForm onSaved={done} onCancel={() => setSheet(null)} /></Sheet>
      <Sheet open={sheet === "checkin"} onClose={() => setSheet(null)} title="check in"><CheckInForm onSaved={() => state.reload()} /></Sheet>
    </div>
  );
}
