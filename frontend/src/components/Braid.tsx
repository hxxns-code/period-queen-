import { motion, useReducedMotion } from "framer-motion";

/** Golden braid. Divider: draws itself once. Loader: a gentle descending shimmer (only while loading). */
export function BraidDivider({ className = "" }: { className?: string }) {
  const reduce = useReducedMotion();
  const strand = (d: string, c: string, w: number, delay: number) => (
    <motion.path d={d} fill="none" stroke={c} strokeWidth={w} strokeLinecap="round"
      initial={reduce ? false : { pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 1.4, delay, ease: "easeOut" }} />
  );
  return (
    <svg viewBox="0 0 320 24" className={`w-full h-6 ${className}`} role="presentation" aria-hidden="true" preserveAspectRatio="none">
      {strand("M0 12C27 0 53 24 80 12S133 0 160 12 213 24 240 12 293 0 320 12", "rgb(var(--gold))", 1.6, 0)}
      {strand("M0 12C27 24 53 0 80 12S133 24 160 12 213 0 240 12 293 24 320 12", "#EBD7A4", 2.2, 0.15)}
      {strand("M0 12h320", "rgb(var(--gold) / .35)", 0.6, 0.3)}
    </svg>
  );
}

export function BraidLoader({ label = "loading" }: { label?: string }) {
  const reduce = useReducedMotion();
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center gap-3 py-16">
      <svg width="44" height="96" viewBox="0 0 44 96" aria-hidden="true">
        <motion.path d="M22 0C6 12 38 24 22 36S6 60 22 72 38 84 22 96" fill="none" stroke="rgb(var(--gold))" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="6 5"
          animate={reduce ? undefined : { strokeDashoffset: [0, -44] }} transition={{ duration: 2.4, repeat: Infinity, ease: "linear" }} />
        <path d="M22 0C38 12 6 24 22 36S38 60 22 72 6 84 22 96" fill="none" stroke="#EBD7A4" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className="eyebrow">{label}</span>
    </div>
  );
}

/** A braid that fills with gold as you go. `value`/`max` are counts, not a score to chase. */
export function BraidProgress({ value, max, label }: { value: number; max: number; label: string }) {
  const reduce = useReducedMotion();
  const frac = max ? Math.min(1, value / max) : 0;
  const d = "M4 12C24 0 44 24 64 12S104 0 124 12 164 24 184 12 224 0 244 12 284 24 296 12";
  return (
    <div role="img" aria-label={`${label}: ${value} of ${max}`}>
      <svg viewBox="0 0 300 24" className="h-6 w-full" aria-hidden="true" preserveAspectRatio="none">
        <path d={d} fill="none" stroke="rgb(var(--line))" strokeWidth="3" strokeLinecap="round" />
        <motion.path d={d} fill="none" stroke="rgb(var(--gold))" strokeWidth="4" strokeLinecap="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: frac }} transition={{ duration: 0.8, ease: "easeOut" }} />
        <motion.path d={d} fill="none" stroke="#EBD7A4" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="2 5" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: frac }} transition={{ duration: 0.8, ease: "easeOut" }} />
      </svg>
    </div>
  );
}
