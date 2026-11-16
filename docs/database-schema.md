# Database schema (implemented in migration 0001)
```mermaid
erDiagram
  users ||--|| user_profiles : has
  users ||--|| user_preferences : has
  users ||--o{ consent_records : grants
  users ||--o{ period_entries : logs
  users ||--o{ daily_checkins : logs
```
All ids are UUIDs; all tables have created_at/updated_at; user-owned rows cascade on delete. Constraints: unique (user, period start), unique (user, check-in day), CHECK ranges on pain/mood/energy/etc., end_date >= start_date. NULL means "skipped/unknown", never "no".
**Not yet implemented** (planned): conversations, messages, memories, skin_profiles, skincare_products/routines, wellness_routines, routine_completions, quran favourites. `consent_records` exists but no endpoint writes it yet.
