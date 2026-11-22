import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { BraidDivider } from "../../components/Braid";
import HealthFields from "../../components/HealthFields";
import { Moonie, Scene, Sparkle, type SceneName } from "../../components/Illustrations";
import { Field, Toggle } from "../../components/ui";
import { api } from "../../services/api";
import { todayIso } from "../../services/dates";
import type { HealthProfile, ThemeMode } from "../../types";

const STEPS = ["welcome", "privacy", "name", "cycle", "last", "health", "look", "done"] as const;
type Step = (typeof STEPS)[number];
const SCENE: Record<Step, SceneName> = { welcome: "tower", privacy: "privacy", name: "you", cycle: "cycle", last: "calendar", health: "health", look: "look", done: "done" };
const EMPTY_HEALTH: HealthProfile = { conditions_status: "unanswered", conditions_text: null, medications_status: "unanswered", medications_text: null, allergies_status: "unanswered", allergies_text: null, skin_type: null, skin_concerns: null };
const THEMES: { value: ThemeMode; label: string }[] = [{ value: "auto", label: "follow my cycle" }, { value: "ivory", label: "ivory" }, { value: "menstrual", label: "blush" }, { value: "follicular", label: "lavender" }, { value: "ovulatory", label: "champagne" }, { value: "luteal", label: "mauve" }];

export default function Onboarding() {
  const { auth, refresh, setTheme, setReduceMotion, prefs } = useApp();
  const me = auth.kind === "in" ? auth.me : null;
  const reconsent = !!me?.onboarding_completed;  // already onboarded: only the privacy text changed
  const [i, setI] = useState(reconsent ? 1 : 0);
  const [dir, setDir] = useState(1);
  const [health, setHealthState] = useState(false);
  const [ai, setAi] = useState(false);
  const [name, setName] = useState(me?.display_name ?? "");
  const [cl, setCl] = useState(""); const [pl, setPl] = useState(""); const [last, setLast] = useState("");
  const [hp, setHp] = useState<HealthProfile>(EMPTY_HEALTH);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const step = STEPS[i];

  const go = (n: number) => { setDir(n > i ? 1 : -1); setI(n); setErr(null); };
  async function next(save?: () => Promise<void>) {
    setBusy(true); setErr(null);
    try { if (save) await save(); if (reconsent && step === "privacy") { await refresh(); return; } go(Math.min(i + 1, STEPS.length - 1)); }
    catch (e) { setErr(e instanceof Error ? e.message : "that didn't save"); } finally { setBusy(false); }
  }
  const saveProfile = () => api.saveProfile({ display_name: name.trim() || null, typical_cycle_length: cl ? Number(cl) : null, typical_period_length: pl ? Number(pl) : null }).then(() => undefined);

  const body: Record<Step, React.ReactNode> = {
    welcome: <><h1 className="text-5xl italic">welcome</h1><p className="mt-3 text-ink-soft">this is your private space for understanding your cycle and looking after yourself. it takes a couple of minutes, you can skip most of it, and you can change everything later.</p></>,
    privacy: <>
      <h1 className="text-4xl italic">before we begin</h1>
      <p className="mt-3 text-sm text-ink-soft">menstrual information is sensitive, so we ask clearly and only for what's needed.</p>
      <ul className="mt-3 space-y-1.5 text-sm"><li><strong>what's stored:</strong> your email, cycle dates, check-ins, notes and optional answers, in this app's own database, with free-text fields encrypted.</li><li><strong>why:</strong> to show your cycle, estimates and patterns to you. nothing else.</li><li><strong>shared with others:</strong> no one. no ads, no tracking, no outside services today.</li><li><strong>your rights:</strong> view, export, correct and delete everything, any time.</li></ul>
      <div className="mt-3 divide-y divide-line">
        <Toggle checked={health} onChange={setHealthState} label="i agree to store and process my health information" description="required to log anything. you can withdraw later in My Space." />
        <Toggle checked={ai} onChange={setAi} label="allow sharing with an outside ai service in future" description="optional, off by default. no ai service is connected yet." />
      </div></>,
    name: <><h1 className="text-4xl italic">what should we call you?</h1><p className="mt-3 text-sm text-ink-soft">used for your greeting. nothing else.</p><div className="mt-5"><Field label="name">{(id) => <input id={id} className="field" maxLength={100} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />}</Field></div></>,
    cycle: <><h1 className="text-4xl italic">your usual rhythm</h1><p className="mt-3 text-sm text-ink-soft">if you know it, this gives a rough first estimate. not sure? skip it. your logged periods will do the work.</p>
      <div className="mt-5 grid grid-cols-2 gap-3"><Field label="cycle length (days)" hint="15–90">{(id) => <input id={id} type="number" inputMode="numeric" min={15} max={90} className="field" value={cl} onChange={(e) => setCl(e.target.value)} />}</Field><Field label="period length (days)" hint="1–15">{(id) => <input id={id} type="number" inputMode="numeric" min={1} max={15} className="field" value={pl} onChange={(e) => setPl(e.target.value)} />}</Field></div></>,
    last: <><h1 className="text-4xl italic">your last period</h1><p className="mt-3 text-sm text-ink-soft">the first day of your most recent period, if you remember. optional.</p><div className="mt-5"><Field label="first day">{(id) => <input id={id} type="date" max={todayIso()} className="field" value={last} onChange={(e) => setLast(e.target.value)} />}</Field></div></>,
    health: <><h1 className="text-4xl italic">anything we should know?</h1><p className="mt-3 text-sm text-ink-soft">completely optional. it never changes your estimates. skip any or all.</p><div className="mt-5"><HealthFields value={hp} onChange={setHp} /></div></>,
    look: <><h1 className="text-4xl italic">make it yours</h1><p className="mt-3 text-sm text-ink-soft">colours are decoration only. reminders and notifications aren't available yet.</p>
      <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="theme">{THEMES.map((t) => <button key={t.value} role="radio" aria-checked={(prefs?.theme_mode ?? "auto") === t.value} className="chip" onClick={() => setTheme(t.value).catch((e) => setErr(e instanceof Error ? e.message : "could not save theme"))}>{t.label}</button>)}</div>
      <Toggle checked={!!prefs?.reduce_motion} onChange={(v) => setReduceMotion(v).catch((e) => setErr(e instanceof Error ? e.message : "could not save"))} label="reduce motion" description="fewer animations." /></>,
    done: <><h1 className="text-5xl italic">you're all set</h1><p className="mt-3 text-ink-soft">everything stays in your hands. you can change any answer in My Space.</p><div className="relative mt-5 flex justify-center"><Moonie size={84} /><Sparkle className="absolute left-[30%] top-0" size={16} /><Sparkle className="absolute right-[30%] top-4" size={12} delay={0.8} /></div></>,
  };

  const actions: Record<Step, { label: string; run?: () => Promise<void>; disabled?: boolean; skip?: boolean }> = {
    welcome: { label: "begin" },
    privacy: { label: "agree and continue", disabled: !health, run: async () => { await api.setConsent("health_data_processing", true); await api.setConsent("external_ai", ai); } },
    name: { label: "continue", run: saveProfile, skip: true },
    cycle: { label: "continue", run: saveProfile, skip: true },
    last: { label: last ? "save and continue" : "continue", run: async () => { if (last) await api.addPeriod({ start_date: last, end_date: null, intensity: null, pain: null, notes: null }); }, skip: true },
    health: { label: "save and continue", run: async () => { await api.saveHealth(hp); }, skip: true },
    look: { label: "continue" },
    done: { label: "open my space", run: async () => { await api.completeOnboarding(); await refresh(); } },
  };
  const a = actions[step];
  const finish = async () => { setBusy(true); setErr(null); try { await a.run?.(); } catch (e) { setErr(e instanceof Error ? e.message : "that didn't save"); } finally { setBusy(false); } };

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-lg flex-col px-6 pb-6 safe-top">
      <div className="flex items-center gap-1.5 pt-2" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={i + 1} aria-label={`step ${i + 1} of ${STEPS.length}`}>
        {STEPS.map((s, k) => <span key={s} className={`h-1.5 flex-1 rounded-full transition-colors ${k <= i ? "bg-accent" : "bg-line"}`} />)}
      </div>
      <AnimatePresence mode="wait" custom={dir} initial={false}>
        <motion.div key={step} className="flex flex-1 flex-col" initial={{ opacity: 0, x: dir * 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -30 }} transition={{ duration: 0.25 }}>
          <div className="mx-auto mt-4 shrink-0"><Scene name={SCENE[step]} size={step === "privacy" || step === "health" ? 120 : 190} /></div>
          <div className="my-3"><BraidDivider /></div>
          <div className="flex-1">{body[step]}</div>
        </motion.div>
      </AnimatePresence>
      {err && <p role="alert" className="mb-2 text-sm text-danger">{err}</p>}
      <div className="mt-4 flex items-center gap-3 safe-bottom">
        {i > 0 && !(reconsent && step === "privacy") && <button className="btn-quiet" onClick={() => go(i - 1)} disabled={busy}>back</button>}
        <button className="btn flex-1" disabled={busy || a.disabled} onClick={() => (step === "done" ? finish() : next(a.run))}>{busy ? "saving…" : a.label}</button>
      </div>
      {a.skip && <button className="mx-auto mt-3 min-h-[44px] px-4 text-sm text-ink-soft underline" onClick={() => go(i + 1)} disabled={busy}>skip this</button>}
    </main>
  );
}
