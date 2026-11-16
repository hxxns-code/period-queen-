import type { CheckIn, Period, PeriodInput, Preferences, Profile, Summary } from "../types";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

let csrf: string | null = null;
const readCsrf = () => csrf ?? document.cookie.split("; ").find((c) => c.startsWith("pq_csrf="))?.split("=")[1] ?? null;

function detailText(d: unknown): string {
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => (x?.msg ? String(x.msg).replace(/^Value error, /, "") : "invalid input")).join("; ");
  return "something went wrong";
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const t = readCsrf();
  if (t && method !== "GET") headers["X-CSRF-Token"] = t;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, credentials: "include", body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "can't reach the server. check your connection.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, detailText(data.detail));
  return data as T;
}

export const api = {
  login: async (email: string, password: string) => { const r = await req<{ csrf_token: string }>("POST", "/auth/login", { email, password }); csrf = r.csrf_token; },
  logout: () => req<void>("POST", "/auth/logout"),
  me: () => req<{ email: string; display_name: string | null }>("GET", "/auth/me"),
  summary: () => req<Summary>("GET", "/cycle/summary"),
  periods: () => req<Period[]>("GET", "/periods"),
  addPeriod: (p: PeriodInput) => req<Period>("POST", "/periods", p),
  updatePeriod: (id: string, p: PeriodInput) => req<Period>("PUT", `/periods/${id}`, p),
  deletePeriod: (id: string) => req<void>("DELETE", `/periods/${id}`),
  checkins: () => req<CheckIn[]>("GET", "/checkins"),
  saveCheckin: (c: CheckIn) => req<CheckIn>("PUT", "/checkins", c),
  profile: () => req<Profile>("GET", "/profile"),
  saveProfile: (p: Profile) => req<Profile>("PUT", "/profile", p),
  prefs: () => req<Preferences>("GET", "/preferences"),
  savePrefs: (p: Partial<Preferences>) => req<Preferences>("PATCH", "/preferences", p),
  quranDaily: () => req<{ verse: null | { arabic: string; translation: string; surah_name: string; ayah: number }; available: boolean }>("GET", "/quran/daily"),
  companionStatus: () => req<{ enabled: boolean; message: string }>("GET", "/companion/status"),
  exportData: () => req<unknown>("GET", "/account/export"),
  deleteAccount: () => req<void>("DELETE", "/account"),
};
