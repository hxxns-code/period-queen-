export type Phase = "menstrual" | "follicular" | "ovulatory" | "luteal" | "unknown";
export type ThemeMode = "auto" | "menstrual" | "follicular" | "ovulatory" | "luteal";
export type Intensity = "spotting" | "light" | "medium" | "heavy";

export interface Period { id: string; start_date: string; end_date: string | null; intensity: Intensity | null; pain: number | null; notes: string | null }
export type PeriodInput = Omit<Period, "id">;
export interface Summary {
  recorded_periods: number; cycle_lengths: number[]; average_cycle_length: number | null; cycle_length_std: number | null;
  cycle_length_range: [number, number] | null; average_period_duration: number | null; last_period_start: string | null;
  cycle_day: number | null; phase: Phase; next_period_estimate: string | null; days_until_next_estimate: number | null;
  prediction_basis: string; is_estimate: boolean; notes: string[];
}
export interface CheckIn { day: string; mood: number | null; energy: number | null; pain: number | null; skin: number | null; sleep_hours: number | null; hydration_glasses: number | null; symptoms: string[] }
export interface Profile { display_name: string | null; typical_cycle_length: number | null; typical_period_length: number | null }
export interface Preferences { theme_mode: ThemeMode; reduce_motion: boolean }
