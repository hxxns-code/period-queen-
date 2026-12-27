import { MotionConfig } from "framer-motion";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Field, Sheet } from "../components/ui";
import { ApiError, api, onUnauthenticated } from "../services/api";
import { deviceTimeZone, timezoneToSync } from "../services/dates";
import { currentSubscription, ensurePushSubscription, permission } from "../services/push";
import type { Me, Phase, Preferences, ThemeMode } from "../types";
import { readStoredTheme, storeTheme } from "./themeStore";

export type AuthState = { kind: "checking" } | { kind: "out" } | { kind: "unavailable"; message: string } | { kind: "in"; me: Me };

interface Ctx {
  auth: AuthState;
  refresh: () => Promise<void>;
  refreshPrefs: () => Promise<void>;
  signedIn: () => Promise<void>;
  signedOutLocally: () => void;
  prefs: Preferences | null;
  setTheme: (m: ThemeMode) => Promise<void>;
  setReduceMotion: (v: boolean) => Promise<void>;
  setEstimatedPhase: (p: Phase) => void;
  effectiveTheme: string;
  withReauth: <T>(fn: () => Promise<T>) => Promise<T>;
}
const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(AppCtx); if (!c) throw new Error("AppProvider missing"); return c; };

export function AppProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>({ kind: "checking" });
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [phase, setPhase] = useState<Phase>("unknown");
  const [reauthOpen, setReauthOpen] = useState(false);
  const reauthWaiter = useRef<{ ok: () => void; cancel: () => void } | null>(null);

  const refresh = useCallback(async () => {
    setAuth((a) => (a.kind === "in" ? a : { kind: "checking" }));
    // Start preferences at the same time as the auth check (one less sequential round-trip
    // on cold starts), then sync the stored timezone to the device's region automatically
    // so "today", reminders and predictions follow wherever she is — no manual change needed.
    const prefsPromise = (async () => {
      try {
        const p = await api.prefs();
        const sync = timezoneToSync(p.timezone, deviceTimeZone());
        if (sync && typeof api.savePrefs === "function") {
          try { setPrefs(await api.savePrefs({ timezone: sync })); return; } catch { /* keep stored */ }
        }
        setPrefs(p);
      } catch { /* signed out / offline: preferences load again after login */ }
    })();
    try {
      const me = await api.me();
      setAuth({ kind: "in", me });
      void prefsPromise;
    } catch (e) {
      // 401 = genuinely signed out. Anything else (network, 5xx) = the server is unreachable: do NOT show the login page.
      if (e instanceof ApiError && e.isUnauthenticated) setAuth({ kind: "out" });
      else setAuth({ kind: "unavailable", message: e instanceof Error ? e.message : "can't reach the server" });
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  // Keep the stored timezone following the device region while the app stays open
  // (e.g. she travels, or the phone crosses midnight in a new zone).
  const prefsRef = useRef<Preferences | null>(null);
  useEffect(() => { prefsRef.current = prefs; }, [prefs]);
  useEffect(() => {
    const onTzChange = async () => {
      const current = prefsRef.current;
      const sync = current ? timezoneToSync(current.timezone, deviceTimeZone()) : null;
      if (sync && typeof api.savePrefs === "function") {
        try { setPrefs(await api.savePrefs({ timezone: sync })); } catch { /* retry next load */ }
      }
    };
    window.addEventListener("timezonechange" as string, onTzChange as EventListener);
    return () => window.removeEventListener("timezonechange" as string, onTzChange as EventListener);
  }, []);

  // Re-register this device for closed-app push without prompting, when permission was
  // already granted and the server has push configured. First-time permission still needs
  // her tap in My Space (browser rule); after that, pings arrive even with the app closed.
  useEffect(() => {
    if (auth.kind !== "in" || typeof api.notificationStatus !== "function" || typeof api.subscribePush !== "function") return;
    let stop = false;
    void (async () => {
      try {
        if (permission() !== "granted" || (await currentSubscription())) return;
        const st = await api.notificationStatus();
        if (stop || !st.push_available || !st.public_key) return;
        const sub = await ensurePushSubscription(st.public_key);
        if (sub && !stop) await api.subscribePush(sub);
      } catch { /* best effort; My Space offers the manual toggle */ }
    })();
    return () => { stop = true; };
  }, [auth.kind]);
  useEffect(() => onUnauthenticated(() => { setAuth({ kind: "out" }); setPrefs(null); }), []);

  // theme + reduced motion on <html>
  const effectiveTheme = prefs && prefs.theme_mode !== "auto" ? prefs.theme_mode : phase !== "unknown" ? phase : "ivory";
  useEffect(() => {
    if (prefs === null && readStoredTheme()) return;  // keep the remembered manual theme until the server confirms it
    document.documentElement.dataset.phase = effectiveTheme;
  }, [effectiveTheme, prefs]);
  useEffect(() => { if (prefs) storeTheme(prefs.theme_mode); }, [prefs]);
  useEffect(() => { document.documentElement.dataset.reduceMotion = String(!!prefs?.reduce_motion); }, [prefs?.reduce_motion]);

  /** Not optimistic: the UI changes only after the server confirms, and on failure nothing changes. */
  const savePref = useCallback(async (patch: Partial<Preferences>) => {
    const saved = await api.savePrefs(patch);
    setPrefs(saved);
  }, []);
  const setTheme = useCallback((m: ThemeMode) => savePref({ theme_mode: m }), [savePref]);
  const setReduceMotion = useCallback((v: boolean) => savePref({ reduce_motion: v }), [savePref]);

  const withReauth = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    try { return await fn(); } catch (e) {
      if (!(e instanceof ApiError && e.needsReauth)) throw e;
      await new Promise<void>((ok, cancel) => { reauthWaiter.current = { ok, cancel: () => cancel(new ApiError(0, "cancelled")) }; setReauthOpen(true); });
      return fn();
    }
  }, []);

  const value = useMemo<Ctx>(() => ({
    auth, refresh, refreshPrefs: async () => { setPrefs(await api.prefs()); }, signedIn: refresh, signedOutLocally: () => { setAuth({ kind: "out" }); setPrefs(null); }, prefs, setTheme, setReduceMotion,
    setEstimatedPhase: setPhase, effectiveTheme, withReauth,
  }), [auth, refresh, prefs, setTheme, setReduceMotion, effectiveTheme, withReauth]);

  return (
    <AppCtx.Provider value={value}>
      <MotionConfig reducedMotion={prefs?.reduce_motion ? "always" : "user"}>
        {children}
        <ReauthSheet open={reauthOpen} onDone={(ok) => { setReauthOpen(false); ok ? reauthWaiter.current?.ok() : reauthWaiter.current?.cancel(); }} />
      </MotionConfig>
    </AppCtx.Provider>
  );
}

function ReauthSheet({ open, onDone }: { open: boolean; onDone: (ok: boolean) => void }) {
  const [pw, setPw] = useState(""); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setPw(""); setErr(null); } }, [open]);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api.reauth(pw); onDone(true); } catch (x) { setErr(x instanceof Error ? x.message : "could not confirm"); } finally { setBusy(false); }
  }
  return (
    <Sheet open={open} onClose={() => onDone(false)} title="confirm it's you">
      <form onSubmit={go} className="space-y-4">
        <p className="text-sm text-ink-soft">this action involves your private data, so please enter your password again.</p>
        <Field label="password" error={err}>{(id) => <input id={id} type="password" autoComplete="current-password" required className="field" value={pw} onChange={(e) => setPw(e.target.value)} />}</Field>
        <button className="btn w-full" disabled={busy || !pw}>{busy ? "checking…" : "confirm"}</button>
      </form>
    </Sheet>
  );
}
