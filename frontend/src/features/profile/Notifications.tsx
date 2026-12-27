import { useCallback, useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { Field, Sheet, Toggle } from "../../components/ui";
import { api } from "../../services/api";
import { currentSubscription, permission, subscribeThisDevice, support, unsubscribeThisDevice } from "../../services/push";
import type { NotificationStatus, Reminder, ReminderInput, ReminderKind } from "../../types";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const KIND_LABEL: Record<ReminderKind, string> = { period_upcoming: "period coming up", period_check: "did my period start?", prediction_updated: "period estimate changed", daily_checkin: "daily check-in", custom: "my own reminder" };

function Chip({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <span className={`chip !min-h-[28px] text-xs ${on ? "!border-sage-deep/40 !text-sage-deep" : ""}`}>{children}</span>;
}

export function NotificationsCard() {
  const { prefs, refreshPrefs } = useApp();
  const [st, setSt] = useState<NotificationStatus | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [perm, setPerm] = useState(permission());
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sup = support();

  const load = useCallback(async () => {
    try { setSt(await api.notificationStatus()); setSubscribed(!!(await currentSubscription())); setPerm(permission()); } catch (e) { setErr(e instanceof Error ? e.message : "could not load notification status"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function run(f: () => Promise<void>) { setBusy(true); setErr(null); setMsg(null); try { await f(); } catch (e) { setErr(e instanceof Error ? e.message : "that didn't work"); } finally { setBusy(false); await load(); } }

  const enablePush = () => run(async () => {
    if (!st?.public_key) throw new Error("server push isn't set up on the server");
    const sub = await subscribeThisDevice(st.public_key);
    await api.subscribePush(sub);
    setMsg("this device is registered for server push. use 'send a test' to confirm that it really arrives.");
  });
  const enableLocal = () => run(async () => {
    const p = await Notification.requestPermission();
    setMsg(p === "granted" ? "on-device notifications are on. they only appear while the app is open." : "permission wasn't granted.");
  });
  const disable = () => run(async () => { const ep = await unsubscribeThisDevice(); if (ep) await api.unsubscribePush(ep); setMsg("server push is off for this device."); });
  const test = () => run(async () => {
    try {
      const r = await api.testPush();
      setMsg(r.delivered > 0 ? `the push service accepted ${r.delivered} test notification${r.delivered === 1 ? "" : "s"}. check this device now.` : `nothing was delivered (${r.failed} failed, ${r.removed} expired and removed).`);
    } catch (e) { throw new Error(e instanceof Error && e.message === "no_subscription" ? "this account has no registered device yet" : e instanceof Error && e.message === "push_not_configured" ? "server push isn't set up on the server" : e instanceof Error ? e.message : "test failed"); }
  });
  const setDetail = (v: boolean) => run(async () => { await api.savePrefs({ notification_detail: v ? "detailed" : "private" }); await refreshPrefs(); });

  return (
    <div>
      <ul className="space-y-2 text-sm">
        <li><strong>server push</strong> reaches you even when the app is closed. it needs the server set up with push keys and the reminder worker running, plus this device registered.</li>
        <li><strong>on-device</strong> notifications only appear while the app is open.</li>
      </ul>
      <div className="mt-3 flex flex-wrap gap-2" aria-label="notification status">
        <Chip on={!!st?.push_available}>{st?.push_available ? "server push set up" : "server push not set up"}</Chip>
        <Chip on={subscribed}>{subscribed ? "this device registered" : "this device not registered"}</Chip>
        <Chip on={perm === "granted"}>{perm === "unsupported" ? "notifications unsupported" : `permission: ${perm}`}</Chip>
      </div>

      {!sup.supported && <p role="note" className="mt-3 text-sm text-ink-soft">this browser can't do push notifications. reminders will still show inside the app.</p>}
      {sup.supported && sup.ios && !sup.standalone && <p role="note" className="mt-3 rounded-2xl bg-warn/10 p-3 text-sm">on iphone, notifications only work after you add the app to your Home Screen: Safari → Share → Add to Home Screen, then open it from there.</p>}
      {perm === "denied" && <p role="note" className="mt-3 rounded-2xl bg-warn/10 p-3 text-sm">notifications are blocked. allow them for this app in your phone or browser settings (on iphone: Settings → Notifications → period queen), then come back.</p>}
      {st && !st.push_available && <p className="mt-3 text-xs text-ink-soft">phone pings while the app is closed aren't switched on yet — the server still needs its push keys (VAPID). reminders still show while the app is open. (for whoever runs the app: see docs/notifications.md)</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        {sup.supported && st?.push_available && !subscribed && perm !== "denied" && <button className="btn" disabled={busy} onClick={enablePush}>turn on server push</button>}
        {subscribed && <><button className="btn-soft" disabled={busy} onClick={test}>send a test</button><button className="btn-quiet" disabled={busy} onClick={disable}>turn off for this device</button></>}
        {sup.supported && !st?.push_available && perm === "default" && <button className="btn-soft" disabled={busy} onClick={enableLocal}>allow on-device notifications</button>}
      </div>
      {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}
      {msg && <p role="status" className="mt-3 text-sm text-sage-deep">{msg}</p>}
      <Toggle checked={prefs?.notification_detail === "detailed"} onChange={setDetail} label="show details on the lock screen" description="off by default: notifications just say 'a gentle reminder is waiting', so nothing private shows on a locked phone. this only changes what a notification says — it doesn't turn notifications on." />
    </div>
  );
}

function summary(r: Reminder): string {
  const t = r.time_local;
  if (r.kind === "period_upcoming") return `${r.offset_days === 0 ? "on the day" : `${r.offset_days} day${r.offset_days === 1 ? "" : "s"} before`} your estimated period · ${t}`;
  if (r.kind === "period_check") return `${r.offset_days} day${r.offset_days === 1 ? "" : "s"} after the estimated date, if nothing's logged · ${t}`;
  if (r.recurrence === "weekly") return `${r.weekdays.map((d) => DAYS[d]).join(", ")} · ${t}`;
  if (r.recurrence === "once") return `once on ${r.once_date} · ${t}`;
  return `every day · ${t}`;
}

const blank = (kind: ReminderKind): Draft => ({ kind, title: "", body: "", time: kind === "daily_checkin" ? "20:00" : "09:00", offset: kind === "period_check" ? 1 : 2, recurrence: "daily", weekdays: [], date: "" });
interface Draft { kind: ReminderKind; title: string; body: string; time: string; offset: number; recurrence: "once" | "daily" | "weekly"; weekdays: number[]; date: string }

export function RemindersCard() {
  const [data, setData] = useState<{ timezone: string; reminders: Reminder[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => { try { setData(await api.reminders()); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : "could not load reminders"); } }, []);
  useEffect(() => { void load(); }, [load]);

  const toggle = async (r: Reminder) => { try { await api.editReminder(r.id, { enabled: !r.enabled }); await load(); } catch (e) { setErr(e instanceof Error ? e.message : "could not update"); } };
  const remove = async (r: Reminder) => { try { await api.deleteReminder(r.id); await load(); } catch (e) { setErr(e instanceof Error ? e.message : "could not delete"); } };
  const openEdit = (r: Reminder) => { setFormErr(null); setEdit({ id: r.id, draft: { kind: r.kind, title: r.title ?? "", body: r.body ?? "", time: r.time_local, offset: r.offset_days, recurrence: r.recurrence === "event" ? "daily" : r.recurrence, weekdays: r.weekdays, date: r.once_date ?? "" } }); };

  async function save() {
    if (!edit) return;
    const d = edit.draft;
    const problem = !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time) ? "choose a time" : d.kind === "custom" && !d.title.trim() ? "give your reminder a title"
      : d.kind === "custom" && d.recurrence === "weekly" && !d.weekdays.length ? "choose at least one weekday" : d.kind === "custom" && d.recurrence === "once" && !d.date ? "choose a date" : null;
    if (problem) return setFormErr(problem);
    const input: ReminderInput = d.kind === "custom"
      ? { kind: "custom", title: d.title.trim(), body: d.body.trim() || null, time_local: d.time, recurrence: d.recurrence, weekdays: d.recurrence === "weekly" ? d.weekdays : undefined, once_date: d.recurrence === "once" ? d.date : undefined }
      : { kind: d.kind, time_local: d.time, offset_days: d.kind === "daily_checkin" ? undefined : d.offset };
    setBusy(true); setFormErr(null);
    try {
      if (edit.id) await api.editReminder(edit.id, { time_local: d.time, ...(d.kind === "custom" ? { title: d.title.trim(), body: d.body.trim() || null, weekdays: d.recurrence === "weekly" ? d.weekdays : undefined, once_date: d.recurrence === "once" ? d.date : undefined } : d.kind === "daily_checkin" ? {} : { offset_days: d.offset }) });
      else await api.addReminder(input);
      setEdit(null); await load();
    } catch (e) { setFormErr(e instanceof Error ? e.message : "could not save"); } finally { setBusy(false); }
  }

  const d = edit?.draft;
  const patch = (p: Partial<Draft>) => setEdit((e) => (e ? { ...e, draft: { ...e.draft, ...p } } : e));
  return (
    <div>
      {data && <p className="text-xs text-ink-soft">times are in {data.timezone}. period reminders use the same estimates as the Cycle screen and need logged cycle data.</p>}
      {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
      {data && data.reminders.length === 0 && <p className="mt-3 text-sm text-ink-soft">no reminders yet. add one below.</p>}
      <ul className="mt-3 space-y-2">
        {data?.reminders.map((r) => (
          <li key={r.id} className="surface-flat p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="font-medium">{r.kind === "custom" ? r.title : KIND_LABEL[r.kind]}</p><p className="text-xs text-ink-soft">{summary(r)}</p>
                <p className="mt-1 text-xs text-ink-soft">{!r.enabled ? "paused" : r.next ? `next: ${new Date(r.next).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : r.kind.startsWith("period") ? "waiting for cycle data" : "nothing scheduled"}</p></div>
              <button role="switch" aria-checked={r.enabled} aria-label={`${r.kind === "custom" ? r.title : KIND_LABEL[r.kind]} reminder enabled`} onClick={() => toggle(r)} className={`relative mt-0.5 h-8 w-14 shrink-0 rounded-pill border ${r.enabled ? "border-accent bg-accent" : "border-line bg-paper"}`}><span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${r.enabled ? "left-7" : "left-1"}`} /></button>
            </div>
            <div className="mt-2 flex gap-2"><button className="btn-quiet !min-h-[40px] !px-4" onClick={() => openEdit(r)}>edit</button><button className="btn-quiet !min-h-[40px] !px-4" onClick={() => remove(r)}>delete</button></div>
          </li>
        ))}
      </ul>
      <button className="btn-soft mt-4" onClick={() => { setFormErr(null); setEdit({ id: null, draft: blank("daily_checkin") }); }}>add a reminder</button>

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "edit reminder" : "new reminder"}>
        {d && (
          <div className="space-y-4">
            {!edit?.id && <div role="radiogroup" aria-label="reminder type" className="flex flex-wrap gap-2">{(Object.keys(KIND_LABEL) as ReminderKind[]).map((k) => <button key={k} role="radio" aria-checked={d.kind === k} className="chip" onClick={() => setEdit({ id: null, draft: blank(k) })}>{KIND_LABEL[k]}</button>)}</div>}
            {d.kind === "custom" && <><Field label="title">{(id) => <input id={id} className="field" maxLength={80} value={d.title} onChange={(e) => patch({ title: e.target.value })} />}</Field>
              <Field label="note (optional)">{(id) => <input id={id} className="field" maxLength={200} value={d.body} onChange={(e) => patch({ body: e.target.value })} />}</Field></>}
            <Field label="time">{(id) => <input id={id} type="time" className="field" value={d.time} onChange={(e) => patch({ time: e.target.value })} />}</Field>
            {(d.kind === "period_upcoming" || d.kind === "period_check") && <Field label={d.kind === "period_upcoming" ? "days before the estimated start" : "days after the estimated date"} hint="0 to 14">{(id) => <input id={id} type="number" min={0} max={14} className="field" value={d.offset} onChange={(e) => patch({ offset: Number(e.target.value) })} />}</Field>}
            {d.kind === "custom" && (
              <>
                <div role="radiogroup" aria-label="repeat" className="flex gap-2">{(["daily", "weekly", "once"] as const).map((r) => <button key={r} role="radio" aria-checked={d.recurrence === r} className="chip" onClick={() => patch({ recurrence: r })}>{r === "once" ? "just once" : r}</button>)}</div>
                {d.recurrence === "weekly" && <div role="group" aria-label="weekdays" className="flex flex-wrap gap-2">{DAYS.map((n, i) => <button key={n} aria-pressed={d.weekdays.includes(i)} className="chip" onClick={() => patch({ weekdays: d.weekdays.includes(i) ? d.weekdays.filter((x) => x !== i) : [...d.weekdays, i] })}>{n}</button>)}</div>}
                {d.recurrence === "once" && <Field label="date">{(id) => <input id={id} type="date" className="field" value={d.date} onChange={(e) => patch({ date: e.target.value })} />}</Field>}
              </>
            )}
            {formErr && <p role="alert" className="text-sm text-danger">{formErr}</p>}
            <button className="btn w-full" disabled={busy} onClick={save}>{busy ? "saving…" : "save reminder"}</button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
