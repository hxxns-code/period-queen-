/** Remembers a MANUALLY chosen theme on this device so the right colours show before the server answers (no flash).
 *  Only the theme name is stored, never the cycle phase or any health data. */
import type { ThemeMode } from "../types";

const KEY = "pq-theme";
export const MANUAL_THEMES = ["menstrual", "follicular", "ovulatory", "luteal", "ivory"] as const;
const ok = (v: string | null): v is (typeof MANUAL_THEMES)[number] => !!v && (MANUAL_THEMES as readonly string[]).includes(v);

export function readStoredTheme(): string | null {
  try { const v = localStorage.getItem(KEY); return ok(v) ? v : null; } catch { return null; }
}
export function storeTheme(mode: ThemeMode | null) {
  try { if (mode && mode !== "auto") localStorage.setItem(KEY, mode); else localStorage.removeItem(KEY); } catch { /* storage unavailable: fine */ }
}
export function applyStoredTheme() {
  const t = readStoredTheme();
  if (t) document.documentElement.dataset.phase = t;
}
