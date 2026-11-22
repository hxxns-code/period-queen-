import { useState, type FormEvent } from "react";
import { BraidDivider } from "../../components/Braid";
import { Sparkle, Sprig, Tower } from "../../components/Illustrations";
import { Field } from "../../components/ui";
import { api } from "../../services/api";

export default function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(""); const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api.login(email, pw); onDone(); } catch (x) { setErr(x instanceof Error ? x.message : "could not sign in"); } finally { setBusy(false); }
  }
  return (
    <main className="relative grid min-h-[100dvh] place-items-center overflow-hidden px-6 safe-top safe-bottom">
      <Sprig size={180} className="absolute -left-10 top-6 opacity-70" />
      <Sprig size={150} flip className="absolute -right-8 bottom-10 opacity-70" />
      <form onSubmit={submit} className="surface relative w-full max-w-sm space-y-5 p-7">
        <div className="flex flex-col items-center text-center"><div className="relative"><Tower size={104} /><Sparkle className="absolute -left-3 top-3" size={12} /><Sparkle className="absolute -right-3 top-10" size={10} delay={1} /></div>
          <h1 className="mt-1 text-5xl">Period Queen</h1>
          <p className="mt-1 font-display text-lg italic text-ink-soft">your cycle. your wellbeing. your crown.</p></div>
        <BraidDivider />
        <Field label="email">{(id) => <input id={id} type="email" required autoComplete="username" className="field" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="password" error={err}>{(id) => <input id={id} type="password" required autoComplete="current-password" className="field" value={pw} onChange={(e) => setPw(e.target.value)} />}</Field>
        <button className="btn w-full" disabled={busy}>{busy ? "signing in…" : "sign in"}</button>
        <p className="text-center text-xs text-ink-soft">a private space. there's no public sign-up.</p>
      </form>
    </main>
  );
}
