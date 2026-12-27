import axe from "axe-core";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ReactElement } from "react";
import { vi } from "vitest";
import { AppProvider } from "../app/AppContext";
import type { Consent, HealthProfile, Me, Preferences, Summary } from "../types";

export const ME: Me = { email: "synthetic@example.com", display_name: "Synthetic", onboarding_completed: true, needs_consent: false, consent_version: "v1" };
export const PREFS: Preferences = { theme_mode: "auto", reduce_motion: false, timezone: "Europe/Berlin", ai_share_context: false, notification_detail: "private" };
export const SUMMARY: Summary = {
  recorded_periods: 3, cycle_lengths: [{ start: "2026-01-01", days: 28 }, { start: "2026-01-29", days: 28 }], average_cycle_length: 28, cycle_length_std: 0, cycle_length_range: [28, 28], consistency: "consistent",
  average_period_duration: 5, last_period_start: "2026-02-26", last_period_end: "2026-03-02", cycle_day: 10, status: "between_periods", phase: "follicular",
  next_period: { earliest: "2026-03-24", expected: "2026-03-26", latest: "2026-03-28", confidence: "medium", basis: "logged_cycles", days_until_expected: 16 },
  ovulation_estimate: { earliest: "2026-03-10", latest: "2026-03-14", note: "rough estimate only." },
  trend: "steady", prediction_status: "upcoming", notes: [], disclaimer: "estimates",
};
export const HEALTH: HealthProfile = { conditions_status: "unanswered", conditions_text: null, medications_status: "unanswered", medications_text: null, allergies_status: "unanswered", allergies_text: null, skin_type: null, skin_concerns: null };
export const CONSENT: Consent = { version: "v1", purposes: [{ purpose: "health_data_processing", required: true, granted: true, current_version: true, recorded_at: null }, { purpose: "external_ai", required: false, granted: false, current_version: false, recorded_at: null }], history: [] };

export const renderApp = (ui: ReactElement) => render(<MemoryRouter><AppProvider>{ui}</AppProvider></MemoryRouter>);

export async function a11y(container: HTMLElement) {
  // jsdom can't compute colours, so contrast is checked from the palette (see docs) rather than here.
  const r = await axe.run(container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  return r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
}
export const noop = vi.fn();
