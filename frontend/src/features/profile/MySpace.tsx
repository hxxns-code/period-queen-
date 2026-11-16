import { useState, type FormEvent } from "react";
import { useTheme } from "../../app/theme";
import { Card, ErrorBox, Loading, PageTitle } from "../../components/ui";
import { useAsync } from "../../hooks/useAsync";
import { api } from "../../services/api";
import type { ThemeMode } from "../../types";

const modes: ThemeMode[] = ["auto", "menstrual", "follicular", "ovulatory", "luteal"];

export default function MySpace({ onSignedOut }: { onSignedOut: () => void }) {
  const st = useAsync(() => api.profile());
  const { mode, setMode } = useTheme();
  const [name, setName] = useState<string | null>(null);
  const [cl, setCl] = useState<string | null>(null);
  const [pl, setPl] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (st.loading) return <Loading />;
  if (st.error || !st.data) return <ErrorBox message={st.error ?? "could not load"} retry={st.reload} />;
  const p = st.data;
  const nameV = name ?? p.display_name ?? "", clV = cl ?? p.typical_cycle_length?.toString() ?? "", plV = pl ?? p.typical_period_length?.toString() ?? "";

  async function save(e: FormEvent) {
    e.preventDefault(); setErr(null); setMsg(null);
    try {
      await api.saveProfile({ display_name: nameV.trim() || null, typical_cycle_length: clV ? Number(clV) : null, typical_period_length: plV ? Number(plV) : null });
      setMsg("saved");
    } catch (x) { setErr(x instanceof Error ? x.message : "could not save"); }
  }
  async function download() {
    try {
      const blob = new Blob([JSON.stringify(await api.exportData(), null, 2)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "period-queen-export.json"; a.click(); URL.revokeObjectURL(a.href);
    } catch (x) { setErr(x instanceof Error ? x.message : "export failed"); }
  }
  async function wipe() {
    if (!window.confirm("permanently delete your account and all your data? this cannot be undone.")) return;
    if (window.prompt('type DELETE to confirm') !== "DELETE") return;
    try { await api.deleteAccount(); onSignedOut(); } catch (x) { setErr(x instanceof Error ? x.message : "could not delete"); }
  }

  return (
    <div className="space-y-4">
      <PageTitle>My Space</PageTitle>
      <Card>
        <h2 className="text-2xl mb-3">profile</h2>
        <form onSubmit={save} className="space-y-3">
          <div><label className="label" htmlFor="dn">name</label><input id="dn" className="input" maxLength={100} value={nameV} onChange={(e) => setName(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="cl">typical cycle (days, optional)</label><input id="cl" type="number" min={15} max={90} className="input" value={clV} onChange={(e) => setCl(e.target.value)} placeholder="skip" /></div>
            <div><label className="label" htmlFor="pl">typical period (days, optional)</label><input id="pl" type="number" min={1} max={15} className="input" value={plV} onChange={(e) => setPl(e.target.value)} placeholder="skip" /></div>
          </div>
          <p className="text-xs text-plum/60">used only as a fallback estimate until you've logged enough cycles. leaving these blank is fine.</p>
          <button className="btn">save</button>
        </form>
      </Card>
      <Card>
        <h2 className="text-2xl mb-2">theme</h2>
        <p className="text-xs text-plum/60 mb-2">colours are decoration only. they don't indicate how you feel or any health state.</p>
        <div className="flex flex-wrap gap-2">{modes.map((m) => <button key={m} aria-pressed={mode === m} onClick={() => setMode(m).catch((x) => setErr(String(x.message ?? x)))} className={`btn-ghost ${mode === m ? "!bg-accent !text-white" : ""}`}>{m}</button>)}</div>
      </Card>
      <Card>
        <h2 className="text-2xl mb-2">your data</h2>
        <p className="text-sm text-plum/80 mb-3">your data lives in this app's own database. nothing is sent to an AI provider in this build. memory management and notification settings aren't built yet.</p>
        <div className="flex flex-wrap gap-2"><button className="btn-ghost" onClick={download}>export my data</button><button className="btn-ghost" onClick={wipe}>delete account</button></div>
      </Card>
      {err && <p role="alert" className="text-sm text-rose">{err}</p>}{msg && <p role="status" className="text-sm">{msg}</p>}
      <button className="btn-ghost w-full" onClick={async () => { await api.logout().catch(() => {}); onSignedOut(); }}>sign out</button>
    </div>
  );
}
