# Database schema (migrations 0001, 0002)
```mermaid
erDiagram
  users ||--|| user_profiles : has
  users ||--|| user_preferences : has
  users ||--o| health_profiles : has
  users ||--o{ consent_records : appends
  users ||--o{ sessions : has
  users ||--o{ period_entries : logs
  users ||--o{ daily_checkins : logs
  users ||--o{ routine_items : keeps
  routine_items ||--o{ routine_completions : ticked
```
`login_attempts` is standalone (HMAC keys, no user FK). All ids are UUIDs except `login_attempts.id`. User-owned rows cascade on delete (enforced in PostgreSQL; SQLite tests enable foreign keys).
Constraints: unique (user, period start), unique (user, check-in day), unique (item, day); CHECK ranges on pain, mood, energy, skin, sleep 0–24, water 0–30; `end_date >= start_date`; `*_status IN ('unanswered','none','reported')`; theme and skin-type enums. `NULL` means skipped/unknown; `none` is an explicit answer.
Encrypted columns (Fernet, stored as `enc:v1:…`): period notes, check-in symptoms, health text fields, skin concerns, routine notes.
Added in 0004-0005: conversations, messages, reminders, push_subscriptions. Not implemented: long-term AI memory, Quran favourites.
