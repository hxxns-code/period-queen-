import { useEffect, useState, type FormEvent } from "react";
import { useApp } from "../../app/AppContext";
import HealthFields from "../../components/HealthFields";
import { NotificationsCard, RemindersCard } from "./Notifications";
import { NotesAdminCard } from "./NotesAdmin";
import { BrandMark } from "../../components/Illustrations";
import { ErrorState, Field, ScreenLoading, SectionTitle, Sheet, Toggle } from "../../components/ui";
import { useAsync } from "../../hooks/useAsync";
import { api } from "../../services/api";
import type { HealthProfile, ThemeMode } from "../../types";

const THEMES: { value: ThemeMode; label: string; sw: string }[] = [
  { value: "auto", label: "follows my cycle", sw: "linear-gradient(135deg,#E9B4BF 25%,#C9B9E8 25% 50%,#F0CBA6 50% 75%,#CDAACB 75%)" },
  { value: "menstrual", label: "blush", sw: "#E9B4BF" }, { value: "follicular", label: "lavender", sw: "#C9B9E8" },
  { value: "ovulatory", label: "champagne", sw: "#F0CBA6" }, { value: "luteal", label: "mauve", sw: "#CDAACB" }, { value: "ivory", label: "ivory", sw: "linear-gradient(135deg,#FBF6F0 55%,#EBDDBE 55%)" },
];
const ZONES = ["Europe/Berlin", "Europe/London", "Europe/Paris", "Europe/Istanbul", "Asia/Muscat", "Asia/Dubai", "Asia/Karachi", "America/New_York", "UTC"];

function Card({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children: React.ReactNode }) {
  return <section aria-labelledby={id} className="surface-flat p-5"><SectionTitle eyebrow={eyebrow}><span id={id}>{title}</span></SectionTitle><div className="mt-4">{children}</div></section>;
}

export default function MySpace() {
  const { auth, prefs, setTheme, setReduceMotion, withReauth, signedOutLocally, refresh } = useApp();
  const st = useAsync(async () => ({ profile: await api.profile(), health: await api.health(), consent: await api.consent() }));
  const [name, setName] = useState(""); const [cl, setCl] = useState(""); const [pl, setPl] = useState("");
  const [health, setHealth] = useState<HealthProfile | null>(null);
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [sheet, setSheet] = useState<null | "password" | "delete">(null);
  const [logoutFail, setLogoutFail] = useState<string | null>(null);
  const [pw, setPw] = useState({ cur: "", next: "", again: "" });
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (st.data) { setName(st.data.profile.display_name ?? ""); setCl(st.data.profile.typical_cycle_length?.toString() ?? ""); setPl(st.data.profile.typical_period_length?.toString() ?? ""); setHealth(st.data.health); } }, [st.data]);
  const ok = (k: string, m: string) => { setMsg((x) => ({ ...x, [k]: m })); setErrs((x) => ({ ...x, [k]: "" })); };
  const bad = (k: string, e: unknown) => { setErrs((x) => ({ ...x, [k]: e instanceof Error ? e.message : "that didn't work" })); setMsg((x) => ({ ...x, [k]: "" })); };

  if (st.loading && !st.data) return <ScreenLoading />;
  if (st.error || !st.data || !health) return <div className="pt-8"><ErrorState message={st.error ?? "could not load"} retry={st.reload} /></div>;
  const email = auth.kind === "in" ? auth.me.email : "";
  const consent = st.data.consent;
  const granted = (p: string) => !!consent.purposes.find((x) => x.purpose === p && x.granted && x.current_version);

  const saveProfile = async (e: FormEvent) => { e.preventDefault(); try { await api.saveProfile({ display_name: name.trim() || null, typical_cycle_length: cl ? Number(cl) : null, typical_period_length: pl ? Number(pl) : null }); ok("profile", "saved"); void refresh(); } catch (x) { bad("profile", x); } };
  const saveHealth = async () => { try { await api.saveHealth(health); ok("health", "saved"); } catch (x) { bad("health", x); } };
  const changeTheme = async (m: ThemeMode) => { try { await setTheme(m); ok("theme", ""); } catch (x) { bad("theme", x); } };
  const setConsent = async (p: string, v: boolean) => { try { await api.setConsent(p, v); await st.reload(); ok("consent", v ? "consent recorded" : "consent withdrawn"); } catch (x) { bad("consent", x); } };

  async function logout() {
    setLogoutFail(null);
    try { await api.logout(); signedOutLocally(); }
    catch (e) { setLogoutFail(e instanceof Error ? e.message : "could not reach the server"); }  // do NOT pretend the session ended
  }
  async function download() {
    try {
      const data = await withReauth(() => api.exportData());
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      a.download = "period-queen-export.json"; a.click(); URL.revokeObjectURL(a.href); ok("data", "your export has been downloaded. it's plain text, so keep it somewhere safe.");
    } catch (x) { bad("data", x); }
  }
  async function changePw(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      if (pw.next.length < 12) throw new Error("use at least 12 characters");
      if (pw.next !== pw.again) throw new Error("the new passwords don't match");
      await api.changePassword(pw.cur, pw.next); setSheet(null); setPw({ cur: "", next: "", again: "" }); ok("security", "password changed. your other devices were signed out.");
    } catch (x) { bad("pw", x); } finally { setBusy(false); }
  }
  async function wipe() {
    setBusy(true);
    try { const r = await withReauth(() => api.deleteAccount()); alert(r.backup_notice); signedOutLocally(); } catch (x) { bad("delete", x); } finally { setBusy(false); }
  }
  const Note = ({ k }: { k: string }) => <>{errs[k] && <p role="alert" className="mt-2 text-sm text-danger">{errs[k]}</p>}{msg[k] && <p role="status" className="mt-2 text-sm text-sage-deep">{msg[k]}</p>}</>;

  return (
    <div className="pt-6">
      <header className="flex items-center gap-4">
        <span className="grid h-20 w-20 place-items-center rounded-full bg-accent-soft shadow-petal"><BrandMark size={50} /></span>
        <div><p className="eyebrow">your space</p><h1 className="text-5xl italic">{name || "My Space"}</h1><p className="text-sm text-ink-soft">{email}</p></div>
      </header>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <div className="space-y-6">
          <Card id="c-prof" eyebrow="about you" title="profile & cycle">
            <form onSubmit={saveProfile} className="space-y-4">
              <Field label="name">{(id) => <input id={id} className="field" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="usual cycle (days)" hint="optional">{(id) => <input id={id} type="number" inputMode="numeric" min={15} max={90} className="field" value={cl} onChange={(e) => setCl(e.target.value)} />}</Field>
                <Field label="usual period (days)" hint="optional">{(id) => <input id={id} type="number" inputMode="numeric" min={1} max={15} className="field" value={pl} onChange={(e) => setPl(e.target.value)} />}</Field>
              </div>
              <p className="text-xs text-ink-soft">only used for a rough estimate until you've logged enough cycles.</p>
              <Field label="timezone" hint="updates automatically from your device's region — this decides what 'today' means">{(id) => (
                <select id={id} className="field" value={prefs?.timezone ?? "Europe/Berlin"} onChange={async (e) => { try { await api.savePrefs({ timezone: e.target.value }); await refresh(); ok("profile", "timezone saved"); } catch (x) { bad("profile", x); } }}>
                  {[...new Set([prefs?.timezone ?? "Europe/Berlin", ...ZONES])].map((z) => <option key={z}>{z}</option>)}
                </select>)}</Field>
              <button className="btn">save</button><Note k="profile" />
            </form>
          </Card>

          <Card id="c-look" eyebrow="appearance" title="theme & motion">
            <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="theme">
              {THEMES.map((t) => (
                <button key={t.value} role="radio" aria-checked={prefs?.theme_mode === t.value} onClick={() => changeTheme(t.value)} className={`flex flex-col items-center gap-2 rounded-2xl border p-3 text-xs ${prefs?.theme_mode === t.value ? "border-ink bg-paper" : "border-line"}`}>
                  <span className="h-9 w-9 rounded-full border border-ink/20" style={{ background: t.sw }} aria-hidden="true" />{t.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-soft">colours are decoration. they don't mean anything about your health or mood.</p><Note k="theme" />
            <Toggle checked={!!prefs?.reduce_motion} onChange={async (v) => { try { await setReduceMotion(v); ok("motion", ""); } catch (x) { bad("motion", x); } }} label="reduce motion" description="turns off animations in this app, on top of your phone's setting." /><Note k="motion" />
          </Card>

          <Card id="c-health" eyebrow="optional" title="health information">
            <p className="mb-4 text-sm text-ink-soft">only share what you want to. "skip" means you haven't answered; "none" means you told us there's nothing. it's stored encrypted and only used for you.</p>
            <HealthFields value={health} onChange={setHealth} />
            <button className="btn mt-5" onClick={saveHealth}>save</button><Note k="health" />
          </Card>
        </div>

        <div className="space-y-6">
          <Card id="c-priv" eyebrow="your choices" title="privacy & consent">
            <p className="text-sm text-ink-soft">stored: your email, cycle dates, check-ins, notes, routines and the answers above, in this app's own database. nothing is sent to outside services, and there is no tracking or advertising.</p>
            <div className="mt-2 divide-y divide-line">
              <Toggle checked={granted("health_data_processing")} onChange={(v) => setConsent("health_data_processing", v)} label="store and process my health information" description="needed to log anything new. if you withdraw, you can still view, export and delete everything." />
              <Toggle checked={granted("external_ai")} onChange={(v) => setConsent("external_ai", v)} label="share relevant information with an outside ai service" description="off by default. no ai service is connected yet, so nothing is shared." />
            </div>
            <Note k="consent" />
            {consent.history.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer text-ink-soft">consent history</summary><ul className="mt-2 space-y-1 text-xs text-ink-soft">{consent.history.map((h, i) => <li key={i}>{new Date(h.at).toLocaleString("en-GB")} · {h.purpose.replace(/_/g, " ")} · {h.granted ? "granted" : "withdrawn"} · v{h.version}</li>)}</ul></details>}
          </Card>

          <Card id="c-notif" eyebrow="stay on track" title="notifications"><NotificationsCard /></Card>
          <Card id="c-rem" eyebrow="gentle nudges" title="reminders"><RemindersCard /></Card>
          {auth.kind === "in" && auth.me.is_admin && <Card id="c-notes" eyebrow="only you" title="notes for eman"><NotesAdminCard /></Card>}

          <Card id="c-sec" eyebrow="access" title="security">
            <div className="flex flex-wrap gap-3"><button className="btn-quiet" onClick={() => setSheet("password")}>change password</button>
              <button className="btn-quiet" onClick={async () => { try { await api.logoutAll(); signedOutLocally(); } catch (x) { bad("security", x); } }}>sign out everywhere</button>
              <button className="btn" onClick={logout}>sign out</button></div>
            {logoutFail && <div role="alert" className="mt-3 rounded-2xl bg-warn/10 p-3 text-sm"><p>we couldn't reach the server, so your session on the server was <strong>not</strong> ended. you're still signed in. ({logoutFail})</p>
              <div className="mt-2 flex gap-2"><button className="btn-quiet !min-h-[40px]" onClick={logout}>try again</button><button className="btn-quiet !min-h-[40px]" onClick={signedOutLocally}>hide this app anyway</button></div></div>}
            <Note k="security" /><p className="mt-3 text-xs text-ink-soft">forgot your password? the person who set up the app can reset it (see docs).</p>
          </Card>

          <Card id="c-data" eyebrow="yours to keep or erase" title="your data">
            <p className="text-sm text-ink-soft">export gives you everything in one readable file. both actions ask for your password again.</p>
            <div className="mt-4 flex flex-wrap gap-3"><button className="btn-quiet" onClick={download}>export my data</button><button className="btn-danger" onClick={() => { setConfirmText(""); setSheet("delete"); }}>delete my account</button></div><Note k="data" />
          </Card>
        </div>
      </div>

      <Sheet open={sheet === "password"} onClose={() => setSheet(null)} title="change password">
        <form onSubmit={changePw} className="space-y-4">
          <Field label="current password">{(id) => <input id={id} type="password" autoComplete="current-password" required className="field" value={pw.cur} onChange={(e) => setPw({ ...pw, cur: e.target.value })} />}</Field>
          <Field label="new password" hint="at least 12 characters">{(id) => <input id={id} type="password" autoComplete="new-password" required className="field" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />}</Field>
          <Field label="repeat new password" error={errs.pw}>{(id) => <input id={id} type="password" autoComplete="new-password" required className="field" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} />}</Field>
          <button className="btn w-full" disabled={busy}>{busy ? "saving…" : "change password"}</button>
        </form>
      </Sheet>
      <Sheet open={sheet === "delete"} onClose={() => setSheet(null)} title="delete everything?">
        <div className="space-y-4 text-sm">
          <p>this permanently deletes your account, cycle history, check-ins, notes, routines, health answers and consent records from the live database.</p>
          <p className="text-ink-soft">encrypted backups aren't edited. copies that already exist remain until they expire under the backup schedule.</p>
          <Field label="type DELETE to confirm" error={errs.delete}>{(id) => <input id={id} className="field" autoComplete="off" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />}</Field>
          <button className="btn-danger w-full" disabled={busy || confirmText !== "DELETE"} onClick={wipe}>{busy ? "deleting…" : "delete permanently"}</button>
        </div>
      </Sheet>
    </div>
  );
}
