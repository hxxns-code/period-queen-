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
import type { CheckIn, PredictionOutcome, Summary } from "../../types";

const NOTES = [
  "you don't have to do everything today. one kind thing for yourself counts.",
  "a glass of water and a slow breath is a perfectly good start.",
  "rest is part of taking care of yourself, not a reward you earn.",
  "notice how you feel today. you don't have to fix it.",
  "being gentle with yourself is allowed, even on busy days.",
  "small routines add up. so does being kind about the days you skip them.",
  "your body is allowed to be different from yesterday.",
];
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

export function CelebrationCard({ outcome, onClose }: { outcome: PredictionOutcome; onClose: () => void }) {
  const d = outcome.difference_days;
  const headline = outcome.timing === "on_time" ? "right on time!" : outcome.timing === "early" ? "a little early — logged and learned" : "a little later than expected — logged and learned";
  const detail = d === 0
    ? `expected ${fmtShort(outcome.expected)}, started ${fmtShort(outcome.actual_start)}. spot on.`
    : `expected ${fmtShort(outcome.expected)}, started ${fmtShort(outcome.actual_start)} (${Math.abs(d)} day${Math.abs(d) === 1 ? "" : "s"} ${d < 0 ? "early" : "late"}).`;
  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="surface-tint relative p-5" aria-label="prediction result">
      <button type="button" onClick={onClose} aria-label="dismiss" className="btn-quiet !min-h-[36px] absolute right-3 top-3 !px-3">×</button>
      <p className="eyebrow">your prediction</p>
      <h2 className="mt-1 flex items-center gap-2 font-display text-3xl italic"><Sparkle size={22} />{headline}</h2>
      <p className="mt-2 text-sm text-ink-soft">{detail}</p>
      {outcome.cycle_length && <p className="mt-1 text-sm text-ink-soft">that makes this cycle {outcome.cycle_length} days{outcome.average_cycle_length ? ` (your usual is about ${Math.round(outcome.average_cycle_length)})` : ""}. tomorrow's estimate will use it.</p>}
    </motion.section>
  );
}

export function ComfortCard({ s, today }: { s: Summary; today: CheckIn | null }) {
  const early = s.status === "period_in_progress" && (s.cycle_day ?? 99) <= 3;
  const rough = (today?.pain ?? 0) >= 7;
  if (!early && !rough) return null;
  return (
    <section className="surface-flat relative overflow-hidden p-5" aria-label="comfort card">
      <div className="absolute right-3 top-3 opacity-80"><Moonie size={44} /></div>
      <p className="eyebrow">a softer day</p>
      <h2 className="mt-1 font-display text-3xl italic">be gentle with yourself today</h2>
      <p className="mt-2 max-w-sm text-sm text-ink-soft">
        {early ? "the first days can be the hardest. rest counts, warmth counts, doing less counts." : "that sounds like a rough day. you don't have to push through it."}
        {s.average_period_duration ? ` your periods usually last about ${Math.round(s.average_period_duration)} days.` : ""}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link className="btn-soft" to="/glow">open your comfort routines</Link>
        <Link className="btn-quiet" to="/companion">talk it through with hassan</Link>
      </div>
    </section>
  );
}

export function NoteFromHassan() {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null | undefined>(undefined);  // undefined = loading
  const [err, setErr] = useState<string | null>(null);

  async function read() {
    setOpen(true); setNote(undefined); setErr(null);
    try {
      const r = await api.nextNote();
      setNote(r.note ? r.note.content : null);
    } catch (e) { setErr(e instanceof Error ? e.message : "could not open your note"); }
  }

  return (
    <>
      <section className="surface-tint relative overflow-hidden p-5" aria-labelledby="hassan-note-h">
        <div className="absolute right-3 top-3 opacity-80"><Moonie size={44} /></div>
        <h2 id="hassan-note-h" className="font-display text-3xl italic">Bad day?</h2>
        <p className="mt-1 max-w-xs text-sm text-ink-soft">Need a little something? There's a note from Hassan for you :))</p>
        <button className="btn-soft mt-4" onClick={read}>Read a note ❤️</button>
      </section>
      <Sheet open={open} onClose={() => setOpen(false)} title="for eman">
        {err ? <p role="alert" className="text-sm text-danger">{err}</p>
          : note === undefined ? <p className="text-sm text-ink-soft">opening…</p>
          : note === null ? <p className="font-display text-2xl italic">looks like Hassan hasn't added any notes yet :))</p>
          : (
            <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
              <p className="whitespace-pre-wrap font-display text-2xl italic leading-relaxed">{note}</p>
              <p className="mt-5 text-right font-display text-xl">Hassan ❤️</p>
              <button className="btn-soft mt-5" onClick={() => setOpen(false)}>close</button>
            </motion.div>
          )}
      </Sheet>
    </>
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
    const [summary, periods, quran, today, checkins] = await Promise.all([api.summary(), api.periods(), api.quranDaily(), api.checkin(todayIso()), api.checkins().catch(() => [] as CheckIn[])]);
    return { summary, periods, quran, today, checkins };
  });
  const [sheet, setSheet] = useState<null | "period" | "checkin">(null);
  const [celebration, setCelebration] = useState<PredictionOutcome | null>(null);
  const [noteIdx, setNoteIdx] = useState(() => Math.floor(Date.now() / 86400000) % NOTES.length);
  useEffect(() => { if (state.data) setEstimatedPhase(state.data.summary.phase); }, [state.data, setEstimatedPhase]);

  if (state.loading && !state.data) return <ScreenLoading />;
  if (state.error || !state.data) return <div className="pt-8"><ErrorState message={state.error ?? "could not load"} retry={state.reload} /></div>;
  const { summary: s, periods, quran, today, checkins } = state.data;
  const name = auth.kind === "in" ? auth.me.display_name : null;
  const phase = PHASE_COPY[s.phase];
  const weekRows = checkins.slice(0, 7).filter((r) => r.sleep_hours !== null);
  const week = weekRows.length ? { sleep: Math.round((weekRows.reduce((a, r) => a + (r.sleep_hours ?? 0), 0) / weekRows.length) * 10) / 10, days: weekRows.length } : null;
  const monthPrefix = todayIso().slice(0, 7);
  const monthCheckins = checkins.filter((c) => c.day.startsWith(monthPrefix)).length;
  const monthPeriods = periods.filter((p) => p.start_date.startsWith(monthPrefix)).length;
  const milestones = [
    s.recorded_periods >= 3 ? "3 cycles tracked" : null,
    s.recorded_periods >= 6 ? "6 cycles tracked" : null,
    checkins.length >= 7 ? "7 check-in days" : null,
    checkins.length >= 30 ? "30 check-in days" : null,
  ].filter(Boolean) as string[];
  const periodSaved = (saved: { prediction_outcome?: PredictionOutcome | null }) => {
    setSheet(null);
    if (saved.prediction_outcome) setCelebration(saved.prediction_outcome);
    state.reload();
  };

  return (
    <div className="pt-6">
      <header className="relative">
        <p className="eyebrow">{fmtLong(new Date())}</p>
        <h1 className="mt-2 max-w-[11ch] text-[2.9rem] italic leading-[1.02] md:text-6xl">{greeting()}{name ? `, ${name}` : ""}</h1>
        <div className="absolute -right-4 -top-4"><Tower size={92} /></div>
      </header>
      <div className="my-4"><BraidDivider /></div>

      {celebration && <div className="mb-6"><CelebrationCard outcome={celebration} onClose={() => setCelebration(null)} /></div>}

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
          <NoteFromHassan />
          <ComfortCard s={s} today={today} />
          <TodayCard c={today} onOpen={() => setSheet("checkin")} />
          {week?.sleep != null && <p className="px-1 text-sm text-ink-soft">this week you logged sleep on {week.days} day{week.days === 1 ? "" : "s"}, averaging <span className="num text-lg text-ink">{week.sleep}</span> hours.</p>}
          {(monthCheckins > 0 || monthPeriods > 0 || milestones.length > 0) && (
            <section className="surface-flat p-5" aria-label="your month so far">
              <p className="eyebrow">your month so far</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {monthCheckins > 0 && <span className="chip">{monthCheckins} check-in day{monthCheckins === 1 ? "" : "s"}</span>}
                {monthPeriods > 0 && <span className="chip">{monthPeriods} period{monthPeriods === 1 ? "" : "s"} logged</span>}
                {s.average_cycle_length && <span className="chip">usual cycle · {Math.round(s.average_cycle_length)} days</span>}
              </div>
              {milestones.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2">{milestones.map((m) => <span key={m} className="chip !border-sage-deep/40 !text-sage-deep"><Sparkle size={12} /> {m}</span>)}</div>}
            </section>
          )}
        </div>

        <div className="space-y-6">
          <section className="surface p-5">
            <SectionTitle eyebrow="calendar" action={<Link to="/cycle" className="text-sm underline text-ink-soft">open</Link>}>this month</SectionTitle>
            <div className="mt-3"><Calendar periods={periods} summary={s} compact /></div>
            <p className="mt-3 text-xs text-ink-soft">solid = logged. dashed = estimated range, not certain.</p>
          </section>
          <section className="surface-flat relative p-5 pr-24">
            <p className="eyebrow">a little note</p>
            <p className="mt-2 font-display text-2xl italic leading-snug">{NOTES[noteIdx % NOTES.length]}</p>
            <motion.button type="button" whileTap={{ scale: 0.88 }} onClick={() => setNoteIdx((i) => i + 1)} aria-label="give moonie a hug for a new note" className="absolute bottom-3 right-3 rounded-full focus:outline-none">
              <Moonie size={64} />
            </motion.button>
            <p className="mt-2 text-xs text-ink-soft">tap moonie for a hug and a fresh note</p>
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

      <Sheet open={sheet === "period"} onClose={() => setSheet(null)} title="log a period"><PeriodForm onSaved={periodSaved} onCancel={() => setSheet(null)} /></Sheet>
      <Sheet open={sheet === "checkin"} onClose={() => setSheet(null)} title="check in"><CheckInForm onSaved={() => state.reload()} /></Sheet>
    </div>
  );
}
