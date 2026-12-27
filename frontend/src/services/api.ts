import type { AdminNote, CompanionStatus, ConversationSummary, ChatMessage, NotificationStatus, NoteCategory, PendingReminder, PersonalNote, Reminder, ReminderInput, SendResult, Verse, CheckIn, CheckInPatch, Consent, HealthProfile, Insights, Me, Period, PeriodInput, Preferences, Profile, RoutineItem, Summary } from "../types";
import { deviceTimeZone } from "./dates";

/** status 0 = network failure (server unreachable), which is NOT the same as being signed out (401). */
export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
  get isNetwork() { return this.status === 0; }
  get isUnauthenticated() { return this.status === 401; }
  get needsReauth() { return this.status === 403 && this.code === "reauth_required"; }
}

let csrf: string | null = null;
const readCsrf = () => csrf ?? document.cookie.split("; ").find((c) => c.startsWith("pq_csrf="))?.split("=")[1] ?? null;
type Listener = () => void;
const unauthListeners = new Set<Listener>();
export const onUnauthenticated = (fn: Listener) => { unauthListeners.add(fn); return () => { unauthListeners.delete(fn); }; };

function detailText(d: unknown): string {
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => (x?.msg ? String(x.msg) : "invalid input")).join("; ");
  return "something went wrong";
}

/** Shared headers: the device's timezone (so "today" matches the phone) and the CSRF token for writes. */
function requestHeaders(method: string, hasBody: boolean): Record<string, string> {
  const headers: Record<string, string> = {};
  const tz = deviceTimeZone();
  if (tz) headers["X-Time-Zone"] = tz;
  if (hasBody) headers["Content-Type"] = "application/json";
  const t = readCsrf();
  if (t && method !== "GET") headers["X-CSRF-Token"] = t;
  return headers;
}

/** POST and consume a Server-Sent-Events reply: `delta` events call onDelta, `done` resolves with the saved pair. */
async function streamReq(path: string, body: unknown, onDelta: (text: string) => void): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method: "POST", headers: requestHeaders("POST", true), credentials: "include", cache: "no-store", body: JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "can't reach the server. check your connection and try again.");
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = detailText(data.detail);
    if (res.status === 401) unauthListeners.forEach((f) => f());
    throw new ApiError(res.status, res.status === 403 && msg === "reauth_required" ? "please confirm your password" : msg, typeof data.detail === "string" ? data.detail : undefined);
  }
  if (!(res.headers.get("content-type") ?? "").includes("text/event-stream") || !res.body) {
    // Fallback if something in front of the API buffers the stream into one JSON body.
    const r = (await res.json()) as SendResult;
    if (r.assistant_message?.content) onDelta(r.assistant_message.content);
    return r;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let done: SendResult | null = null;
  for (;;) {
    const { value, done: eof } = await reader.read();
    if (eof) break;
    buffer += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, cut); buffer = buffer.slice(cut + 2);
      let event = "message"; let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (!data) continue;
      let payload: { text?: string; status?: number; detail?: string } & Partial<SendResult>;
      try { payload = JSON.parse(data); } catch { continue; }
      if (event === "delta" && typeof payload.text === "string") onDelta(payload.text);
      else if (event === "done") done = payload as SendResult;
      else if (event === "error") throw new ApiError(payload.status ?? 502, payload.detail || "the ai service sent something unexpected. your message wasn't saved; please try again.");
    }
  }
  if (!done) throw new ApiError(502, "the reply was cut off before it finished. your message wasn't saved; please try again.");
  return done;
}

async function req<T>(method: string, path: string, body?: unknown, opts: { quiet401?: boolean } = {}): Promise<T> {
  const headers = requestHeaders(method, body !== undefined);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, credentials: "include", cache: "no-store", body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "can't reach the server. check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = detailText(data.detail);
    if (res.status === 401 && !opts.quiet401 && path !== "/auth/login") unauthListeners.forEach((f) => f());
    throw new ApiError(res.status, res.status === 403 && msg === "reauth_required" ? "please confirm your password" : msg, typeof data.detail === "string" ? data.detail : undefined);
  }
  return data as T;
}

export const api = {
  login: async (email: string, password: string) => { const r = await req<{ csrf_token: string }>("POST", "/auth/login", { email, password }); csrf = r.csrf_token; },
  logout: async () => { await req<void>("POST", "/auth/logout"); csrf = null; },
  logoutAll: () => req<{ revoked: number }>("POST", "/auth/logout-all"),
  me: () => req<Me>("GET", "/auth/me", undefined, { quiet401: true }),
  reauth: (password: string) => req<{ ok: boolean }>("POST", "/auth/reauth", { password }),
  changePassword: async (current_password: string, new_password: string) => { const r = await req<{ csrf_token: string }>("POST", "/auth/change-password", { current_password, new_password }); csrf = r.csrf_token; },
  summary: () => req<Summary>("GET", "/cycle/summary"),
  insights: (days = 90) => req<Insights>("GET", `/insights?days=${days}`),
  periods: () => req<Period[]>("GET", "/periods"),
  addPeriod: (p: PeriodInput) => req<Period>("POST", "/periods", p),
  updatePeriod: (id: string, p: PeriodInput) => req<Period>("PUT", `/periods/${id}`, p),
  deletePeriod: (id: string) => req<void>("DELETE", `/periods/${id}`),
  checkin: (day: string) => req<CheckIn>("GET", `/checkins/${day}`),
  checkins: () => req<CheckIn[]>("GET", "/checkins?limit=60"),
  patchCheckin: (day: string, patch: CheckInPatch) => req<CheckIn>("PATCH", `/checkins/${day}`, patch),
  profile: () => req<Profile>("GET", "/profile"),
  saveProfile: (p: Profile) => req<Profile>("PUT", "/profile", p),
  completeOnboarding: () => req<{ ok: boolean }>("POST", "/onboarding/complete"),
  prefs: () => req<Preferences>("GET", "/preferences"),
  savePrefs: (p: Partial<Preferences>) => req<Preferences>("PATCH", "/preferences", p),
  health: () => req<HealthProfile>("GET", "/health-profile"),
  saveHealth: (h: HealthProfile) => req<HealthProfile>("PUT", "/health-profile", h),
  consent: () => req<Consent>("GET", "/consent"),
  setConsent: (purpose: string, granted: boolean) => req<Consent>("POST", "/consent", { purpose, granted }),
  routines: (day?: string) => req<{ day: string; items: RoutineItem[] }>("GET", `/glow/routines${day ? `?day=${day}` : ""}`),
  addRoutine: (r: { kind: string; name: string; note?: string | null }) => req<RoutineItem>("POST", "/glow/routines", r),
  editRoutine: (id: string, r: { name?: string; note?: string | null }) => req<RoutineItem>("PATCH", `/glow/routines/${id}`, r),
  deleteRoutine: (id: string) => req<void>("DELETE", `/glow/routines/${id}`),
  setCompletion: (item_id: string, day: string, done: boolean) => req<unknown>("PUT", "/glow/completions", { item_id, day, done }),
  quranDaily: () => req<{ verse: null | Verse; available: boolean }>("GET", "/quran/daily"),
  companionStatus: () => req<CompanionStatus>("GET", "/companion/status"),
  conversations: () => req<ConversationSummary[]>("GET", "/companion/conversations"),
  createConversation: () => req<ConversationSummary>("POST", "/companion/conversations"),
  conversation: (id: string) => req<{ id: string; title: string; messages: ChatMessage[] }>("GET", `/companion/conversations/${id}`),
  deleteConversation: (id: string) => req<void>("DELETE", `/companion/conversations/${id}`),
  deleteAllConversations: () => req<void>("DELETE", "/companion/conversations"),
  sendMessage: (id: string, content: string) => req<SendResult>("POST", `/companion/conversations/${id}/messages`, { content }),
  sendMessageStream: (id: string, content: string, onDelta: (text: string) => void) => streamReq(`/companion/conversations/${id}/messages/stream`, { content }, onDelta),
  reminders: () => req<{ timezone: string; reminders: Reminder[] }>("GET", "/reminders"),
  addReminder: (r: ReminderInput) => req<Reminder>("POST", "/reminders", r),
  editReminder: (id: string, r: Partial<ReminderInput>) => req<Reminder>("PATCH", `/reminders/${id}`, r),
  deleteReminder: (id: string) => req<void>("DELETE", `/reminders/${id}`),
  pendingReminders: () => req<PendingReminder[]>("GET", "/reminders-pending"),
  ackReminder: (id: string, key: string) => req<{ ok: boolean }>("POST", `/reminders/${id}/ack`, { key }),
  notificationStatus: () => req<NotificationStatus>("GET", "/notifications/status"),
  subscribePush: (sub: { endpoint: string; keys: { p256dh: string; auth: string } }) => req<{ ok: boolean }>("POST", "/notifications/subscribe", { ...sub, user_agent: navigator.userAgent.slice(0, 180) }),
  unsubscribePush: (endpoint: string) => req<{ ok: boolean }>("POST", "/notifications/unsubscribe", { endpoint }),
  testPush: () => req<{ delivered: number; failed: number; removed: number }>("POST", "/notifications/test"),
  exportData: () => req<unknown>("GET", "/account/export"),
  deleteAccount: () => req<{ deleted: boolean; backup_notice: string }>("POST", "/account/delete", { confirm: "DELETE" }),
  nextNote: () => req<{ note: PersonalNote | null }>("GET", "/notes/next"),
  adminNotes: () => req<AdminNote[]>("GET", "/admin/notes"),
  createNote: (content: string, category: NoteCategory) => req<AdminNote>("POST", "/admin/notes", { content, category }),
  editNote: (id: string, patch: { content?: string; category?: NoteCategory; status?: AdminNote["status"] }) => req<AdminNote>("PATCH", `/admin/notes/${id}`, patch),
  deleteNote: (id: string) => req<void>("DELETE", `/admin/notes/${id}`),
};
