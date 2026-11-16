import { useState, type FormEvent } from "react";
import HairDivider from "../../components/HairDivider";
import { api } from "../../services/api";

export default function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(""); const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api.login(email, pw); onDone(); } catch (x) { setErr(x instanceof Error ? x.message : "could not sign in"); } finally { setBusy(false); }
  }
  return (
    <main className="min-h-screen grid place-items-center px-6">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-3">
        <h1 className="text-4xl text-center">Period Queen</h1><p className="text-center text-sm text-plum/60">your cycle. your wellbeing. your crown.</p>
        <HairDivider />
        <div><label className="label" htmlFor="em">email</label><input id="em" type="email" required autoComplete="username" className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div><label className="label" htmlFor="pw">password</label><input id="pw" type="password" required autoComplete="current-password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        {err && <p role="alert" className="text-sm text-rose">{err}</p>}
        <button className="btn w-full" disabled={busy}>{busy ? "signing in…" : "sign in"}</button>
      </form>
    </main>
  );
}
