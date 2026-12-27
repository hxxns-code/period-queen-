export type Phase = "menstrual" | "follicular" | "ovulatory" | "luteal" | "unknown";
export type ThemeMode = "auto" | "menstrual" | "follicular" | "ovulatory" | "luteal" | "ivory";
export type Intensity = "spotting" | "light" | "medium" | "heavy";
export type AnswerStatus = "unanswered" | "none" | "reported";

export interface Me { email: string; display_name: string | null; onboarding_completed: boolean; needs_consent: boolean; consent_version: string; is_admin?: boolean }
export interface PredictionOutcome { expected: string; actual_start: string; difference_days: number; timing: "early" | "on_time" | "late"; cycle_length: number | null; average_cycle_length: number | null }
export interface Period { id: string; start_date: string; end_date: string | null; intensity: Intensity | null; pain: number | null; notes: string | null; version: number; prediction_outcome?: PredictionOutcome | null }
export type PeriodInput = Omit<Period, "id" | "version"> & { version?: number };
export interface NextPeriod { earliest: string; expected: string; latest: string; confidence: "low" | "medium" | "high"; basis: string; days_until_expected: number }
export interface Summary {
  recorded_periods: number; cycle_lengths: { start: string; days: number }[]; average_cycle_length: number | null; cycle_length_std: number | null;
  cycle_length_range: [number, number] | null; consistency: string; average_period_duration: number | null;
  last_period_start: string | null; last_period_end: string | null; cycle_day: number | null; status: string; phase: Phase;
  next_period: NextPeriod | null; ovulation_estimate: { earliest: string; latest: string; note: string } | null;
  trend: "earlier" | "later" | "steady" | null; prediction_status: "no_data" | "insufficient" | "upcoming" | "approaching" | "expected" | "passed";
  notes: string[]; disclaimer: string;
}
export interface CheckIn { day: string; mood: number | null; energy: number | null; pain: number | null; skin: number | null; sleep_hours: number | null; hydration_glasses: number | null; symptoms: string[] }
export type CheckInPatch = Partial<Omit<CheckIn, "day">>;
export interface Profile { display_name: string | null; typical_cycle_length: number | null; typical_period_length: number | null }
export interface Verse { surah: number; surah_name: string; surah_name_arabic: string | null; reference: string; arabic: string; translation: string; translation_name: string; attribution: { arabic: string | null; translation: string | null; licence: string | null; review_status: string | null } }
export interface Preferences { theme_mode: ThemeMode; reduce_motion: boolean; timezone: string; ai_share_context: boolean; notification_detail: "private" | "detailed" }
export interface HealthProfile {
  conditions_status: AnswerStatus; conditions_text: string | null; medications_status: AnswerStatus; medications_text: string | null;
  allergies_status: AnswerStatus; allergies_text: string | null; skin_type: "dry" | "oily" | "combination" | "normal" | "sensitive" | null; skin_concerns: string | null;
}
export interface Consent { version: string; purposes: { purpose: string; required: boolean; granted: boolean; current_version: boolean; recorded_at: string | null }[]; history: { purpose: string; granted: boolean; version: string; at: string }[] }
export interface RoutineItem { id: string; kind: "morning" | "evening" | "wellness"; name: string; note: string | null; done: boolean }
export interface Insights {
  window_days: number; cycle_lengths: { start: string; days: number }[]; period_durations: { start: string; days: number }[];
  series: { day: string; mood: number | null; energy: number | null; pain: number | null; skin: number | null; sleep_hours: number | null; hydration_glasses: number | null }[];
  checkin_days: number; symptoms: { name: string; days: number }[];
  phase_patterns: { available: boolean; reason: string; caveat?: string; by_phase?: Record<string, Record<string, { mean: number; n: number }>> };
}

export interface CompanionStatus { configured: boolean; provider: string | null; setup_hint: string | null; consent: boolean; share_context: boolean; messages_per_hour: number; ready: boolean }
export interface ChatMessage { id: string; role: "user" | "assistant"; content: string; safety: "none" | "concern" | "urgent" | "crisis"; created_at: string }
export interface ConversationSummary { id: string; title: string; updated_at: string }
export interface SendResult { user_message: ChatMessage; assistant_message: ChatMessage; escalation: "see_clinician" | "urgent" | "crisis" | null }
export type ReminderKind = "period_upcoming" | "period_check" | "prediction_updated" | "daily_checkin" | "custom";
export interface Reminder { id: string; kind: ReminderKind; title: string | null; body: string | null; time_local: string; recurrence: "once" | "daily" | "weekly" | "event"; weekdays: number[]; once_date: string | null; offset_days: number; enabled: boolean; next: string | null; last_sent_at: string | null }
export type ReminderInput = { kind: ReminderKind; title?: string | null; body?: string | null; time_local: string; recurrence?: "once" | "daily" | "weekly"; weekdays?: number[]; once_date?: string | null; offset_days?: number | null; enabled?: boolean };
export interface NotificationStatus { push_available: boolean; public_key: string | null; subscriptions: number; detail: "private" | "detailed"; setup_hint: string | null }
export interface PendingReminder { id: string; key: string; title: string; body: string; tag: string }
export interface PersonalNote { id: string; content: string }
export type NoteCategory = "bad_day" | "feeling_low" | "need_laugh" | "overthinking" | "just_because";
export type NoteStatus = "draft" | "approved" | "active" | "archived";
export interface AdminNote { id: string; content: string; category: NoteCategory; status: NoteStatus; is_active: boolean; approved_at: string | null; created_at: string | null; updated_at: string | null; view_count: number }
