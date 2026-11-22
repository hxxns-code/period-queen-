import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { BraidLoader } from "./Braid";
import { Scene, type SceneName } from "./Illustrations";

export function Skeleton({ className = "" }: { className?: string }) { return <div className={`skeleton ${className}`} aria-hidden="true" />; }

export function ScreenLoading({ label = "loading" }: { label?: string }) {
  return <div><BraidLoader label={label} /></div>;
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div role="alert" className="surface-flat p-5 text-sm">
      <p className="font-medium text-danger">that didn't work</p>
      <p className="mt-1 text-ink-soft">{message}</p>
      {retry && <button className="btn-quiet mt-3" onClick={retry}>try again</button>}
    </div>
  );
}

export function EmptyState({ scene, title, children, action }: { scene: SceneName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center px-4 py-6">
      <Scene name={scene} size={132} />
      <h3 className="mt-3 text-2xl">{title}</h3>
      {children && <p className="mt-1 max-w-xs text-sm text-ink-soft">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function NotBuilt({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="surface-flat p-5">
      <span className="chip !min-h-[28px] text-xs">not built yet</span>
      <h3 className="mt-2 text-2xl">{title}</h3>
      <p className="mt-1 text-sm text-ink-soft">{children}</p>
    </section>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="eyebrow mb-1.5 block">{label}</label>
      {children(id)}
      {hint && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}
      {error && <p role="alert" className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0"><p id={id} className="text-[15px] font-medium">{label}</p>{description && <p className="mt-0.5 text-sm text-ink-soft">{description}</p>}</div>
      <button role="switch" aria-checked={checked} aria-labelledby={id} disabled={disabled} onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-8 w-14 shrink-0 rounded-pill border transition-colors disabled:opacity-50 ${checked ? "bg-accent border-accent" : "bg-paper border-line"}`}>
        <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? "left-7" : "left-1"}`} style={checked ? undefined : { boxShadow: "0 0 0 1px rgb(var(--line))" }} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-pill border border-line bg-paper/70 p-1">
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`min-h-[40px] rounded-pill px-4 text-sm transition ${value === o.value ? "bg-accent text-white" : "text-ink"}`}>{o.label}</button>
      ))}
    </div>
  );
}

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({ open, onClose, title, children, dismissible = true }: { open: boolean; onClose: () => void; title: string; children: ReactNode; dismissible?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissible) onClose();
      if (e.key === "Tab" && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex='-1'])");
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    ref.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus();
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; prev?.focus(); };
  }, [open, onClose, dismissible]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={dismissible ? onClose : undefined} aria-hidden="true" />
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}
            className="relative z-10 w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-[2rem] md:rounded-[2rem] bg-ivory p-6 shadow-lift safe-bottom"
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: "spring", damping: 28, stiffness: 320 }}>
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line md:hidden" aria-hidden="true" />
            <div className="mb-4 flex items-start justify-between gap-4">
              <h2 id={titleId} className="text-3xl leading-none">{title}</h2>
              {dismissible && <button onClick={onClose} aria-label="close" className="grid h-10 w-10 place-items-center rounded-full border border-line text-lg">×</button>}
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SectionTitle({ eyebrow, children, action }: { eyebrow?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h2 className="text-3xl leading-tight">{children}</h2></div>
      {action}
    </div>
  );
}
