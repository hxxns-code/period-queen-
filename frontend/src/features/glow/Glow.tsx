import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { Link } from "react-router-dom";
import { PHASE_COPY } from "../../components/CycleOrbit";
import { Bow, Scene, Sparkle, Sprig } from "../../components/Illustrations";
import { EmptyState, ErrorState, Field, ScreenLoading, SectionTitle, Segmented, Sheet } from "../../components/ui";
import { useAsync } from "../../hooks/useAsync";
import { api } from "../../services/api";
import { todayIso } from "../../services/dates";
import type { HealthProfile, RoutineItem } from "../../types";

type Kind = RoutineItem["kind"];
const KINDS: { value: Kind; label: string }[] = [{ value: "morning", label: "morning" }, { value: "evening", label: "evening" }, { value: "wellness", label: "wellbeing" }];
const SKIN: NonNullable<HealthProfile["skin_type"]>[] = ["dry", "oily", "combination", "normal", "sensitive"];
const IDEAS: Record<string, string> = {
  menstrual: "some people find their skin feels more sensitive around their period. a gentler routine is always fine.",
  follicular: "if you like trying something new, introduce one product at a time and patch test first.",
  ovulatory: "some people notice their skin feels oilier or brighter. there's no need to change anything unless it bothers you.",
  luteal: "some people notice breakouts before their period. if it worries you, a pharmacist or dermatologist can help.",
  unknown: "log a few periods and phase-aware notes appear here.",
};

function Ring({ done, total }: { done: number; total: number }) {
  const r = 22, c = 2 * Math.PI * r, p = total ? done / total : 0;
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" role="img" aria-label={`${done} of ${total} done today`}>
      <circle cx="28" cy="28" r={r} fill="none" stroke="rgb(var(--line))" strokeWidth="5" />
      <motion.circle cx="28" cy="28" r={r} fill="none" stroke="rgb(var(--accent))" strokeWidth="5" strokeLinecap="round" strokeDasharray={c} animate={{ strokeDashoffset: c * (1 - p) }} transform="rotate(-90 28 28)" />
      <text x="28" y="33" textAnchor="middle" fontSize="14" className="num" fill="rgb(var(--ink))">{done}/{total}</text>
    </svg>
  );
}

export default function Glow() {
  const st = useAsync(async () => {
    const [routines, health, summary, checkins] = await Promise.all([api.routines(todayIso()), api.health(), api.summary(), api.checkins()]);
    return { routines, health, summary, checkins };
  });
  const [kind, setKind] = useState<Kind>("morning");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState(""); const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [concerns, setConcerns] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (st.loading && !st.data) return <ScreenLoading />;
  if (st.error || !st.data) return <div className="pt-8"><ErrorState message={st.error ?? "could not load"} retry={st.reload} /></div>;
  const { routines, health, summary, checkins } = st.data;
  const items = routines.items.filter((i) => i.kind === kind);
  const doneN = items.filter((i) => i.done).length;
  const skinDots = checkins.filter((c) => c.skin !== null).slice(0, 14).reverse();
  const run = async (f: () => Promise<unknown>) => { setErr(null); try { await f(); await st.reload(); } catch (e) { setErr(e instanceof Error ? e.message : "that didn't save"); } };

  async function add(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api.addRoutine({ kind, name: name.trim(), note: note.trim() || null }); setName(""); setNote(""); setAdding(false); await st.reload(); }
    catch (x) { setErr(x instanceof Error ? x.message : "could not add"); } finally { setBusy(false); }
  }

  return (
    <div className="pt-6">
      <header className="ribbon-edge relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#F7E9CF] via-[#F8E3E4] to-accent-soft p-7 pt-9 shadow-petal">
        <div className="absolute right-5 top-4 rotate-6"><Bow size={44} /></div><Sparkle className="absolute left-[58%] top-[44%]" size={14} /><Sparkle className="absolute right-16 bottom-16" size={10} delay={1} />
        <p className="eyebrow !text-gold-deep">skin · rituals · wellbeing</p>
        <h1 className="mt-2 text-7xl italic leading-none">Glow</h1>
        <p className="mt-3 max-w-[22ch] font-display text-xl leading-snug">a quiet journal for the little things you do for yourself.</p>
        <Sprig size={150} className="absolute -bottom-6 -right-4 opacity-90" />
      </header>

      <div className="mt-8 grid gap-8 md:grid-cols-[1.2fr_1fr]">
        <section aria-labelledby="rt">
          <SectionTitle eyebrow="today's rituals" action={items.length ? <Ring done={doneN} total={items.length} /> : undefined}><span id="rt">routines</span></SectionTitle>
          <div className="mt-4"><Segmented label="routine type" value={kind} onChange={setKind} options={KINDS} /></div>
          {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}
          {items.length === 0 ? (
            <EmptyState scene={kind === "wellness" ? "routine" : "glow"} title={`no ${kind === "wellness" ? "wellbeing" : kind} steps yet`} action={<button className="btn" onClick={() => setAdding(true)}>add your first step</button>}>
              add the products or habits you actually use. nothing is suggested for you here.
            </EmptyState>
          ) : (
            <ul className="mt-4 space-y-2.5">
              <AnimatePresence initial={false}>
                {items.map((i) => (
                  <motion.li key={i.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="surface-flat flex items-center gap-3 p-3 pr-4">
                    <button role="checkbox" aria-checked={i.done} aria-label={`${i.name}, ${i.done ? "done" : "not done"} today`} onClick={() => run(() => api.setCompletion(i.id, todayIso(), !i.done))}
                      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border transition ${i.done ? "border-accent bg-accent text-white" : "border-line bg-paper"}`}>
                      {i.done ? <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8" /></svg> : null}
                    </button>
                    <div className="min-w-0 flex-1"><p className={`font-medium ${i.done ? "text-ink-soft line-through decoration-gold" : ""}`}>{i.name}</p>{i.note && <p className="truncate text-xs text-ink-soft">{i.note}</p>}</div>
                    <button className="p-2 text-sm text-ink-soft underline" aria-label={`remove ${i.name}`} onClick={() => run(() => api.deleteRoutine(i.id))}>remove</button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
          {items.length > 0 && <button className="btn-soft mt-4" onClick={() => setAdding(true)}>add a step</button>}
        </section>

        <div className="space-y-8">
          <section aria-labelledby="sk">
            <SectionTitle eyebrow="your skin"><span id="sk">skin profile</span></SectionTitle>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="skin type">
              {SKIN.map((t) => <button key={t} className="chip" aria-pressed={health.skin_type === t} onClick={() => run(() => api.saveHealth({ ...health, skin_type: health.skin_type === t ? null : t }))}>{t}</button>)}
            </div>
            <div className="mt-4"><Field label="concerns (optional)">{(id) => <textarea id={id} rows={2} maxLength={1000} className="field !py-3" value={concerns ?? health.skin_concerns ?? ""} onChange={(e) => setConcerns(e.target.value)} onBlur={() => concerns !== null && concerns !== (health.skin_concerns ?? "") && run(() => api.saveHealth({ ...health, skin_concerns: concerns.trim() || null }))} />}</Field></div>
          </section>

          <section aria-labelledby="jr" className="surface-tint p-5">
            <SectionTitle eyebrow="skin journal"><span id="jr">last 14 check-ins</span></SectionTitle>
            {skinDots.length ? (
              <div className="mt-4 flex items-end gap-1.5" role="img" aria-label={`skin scores: ${skinDots.map((c) => c.skin).join(", ")}`}>
                {skinDots.map((c) => <span key={c.day} className="flex-1 rounded-full bg-accent" style={{ height: `${(c.skin ?? 0) * 12 + 8}px`, opacity: 0.35 + (c.skin ?? 0) * 0.13 }} title={`${c.day}: ${c.skin}/5`} />)}
              </div>
            ) : <p className="mt-3 text-sm text-ink-soft">log skin in your daily check-in and it appears here. see <Link to="/insights" className="underline">Insights</Link> for patterns across your cycle.</p>}
            <p className="mt-3 text-xs text-ink-soft">taller = calmer skin. it records what you noticed; it can't say what caused it.</p>
          </section>

          <section aria-labelledby="id" className="surface-flat p-5">
            <p className="eyebrow">{PHASE_COPY[summary.phase].name}</p>
            <h2 id="id" className="mt-1 text-3xl italic">a gentle idea</h2>
            <p className="mt-2 text-sm">{IDEAS[summary.phase]}</p>
            <p className="mt-3 text-xs text-ink-soft">ideas, not rules. research on skincare by cycle phase is limited and mixed, and everyone's skin differs.</p>
          </section>
        </div>
      </div>

      <Sheet open={adding} onClose={() => setAdding(false)} title={`add to ${kind === "wellness" ? "wellbeing" : kind}`}>
        <form onSubmit={add} className="space-y-4">
          <Field label="name">{(id) => <input id={id} required maxLength={120} className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "wellness" ? "e.g. ten minute walk" : "e.g. gentle cleanser"} />}</Field>
          <Field label="note (optional)">{(id) => <input id={id} maxLength={300} className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="brand, how it feels, how often" />}</Field>
          <button className="btn w-full" disabled={busy || !name.trim()}>{busy ? "adding…" : "add"}</button>
        </form>
      </Sheet>
    </div>
  );
}
