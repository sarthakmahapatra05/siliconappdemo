# Quiz Schema Integration Tracker
## Live Quiz Demo → SiliconInduction Main App (v3.7 → v3.8)

**Source schema:** SiliconInduction DB Schema v3.7 CLEAN (PostgreSQL 16 · 25 tables · 22 ENUMs · 45 indexes)
**Target schema:** v3.8 (25 + 5 = 30 tables · 22 + 4 = 26 ENUMs · 45 + 16 = 61 indexes)
**Migration file:** `migration_v3_7_to_v3_8.sql`

---

## Quick Reference — What Changes

| Metric | v3.7 | v3.8 | Delta |
|--------|------|------|-------|
| Tables | 25 | 30 | +5 new quiz tables |
| ENUMs | 22 | 26 | +4 new, 1 altered (`point_reason`) |
| Indexes | 45 | 61 | +16 |
| Altered tables | — | 1 | `user_profiles` gets `role_type` column |
| Altered ENUMs | — | 1 | `point_reason` gets `quiz_completed` value |

---

## Section 1 — The 6 Locked Decisions

### Decision 1 — `role_type` column location

**Question:** Where does the semantic subtype for faculty/student roles live?

**Chosen: `user_profiles.role_type` — nullable ENUM column**

**Rationale:** `user_profiles` already holds all display/semantic data (`display_name`, `bio`, `batch_year`, `program_code`, `gender`, etc.). Keeps `users` lean — it is the Argon2id + JWT hot-path. 1-to-1 relationship means no join complexity.

**Confirmed against v3.7 CLEAN:**
- `user_profiles` columns confirmed: `user_id` PK+FK, `display_name`, `bio` (CHECK len≤500), `fcm_token` (WRITE-ONLY), `last_login_at`, `last_seen_at`, `batch_year`, `program_code` FK→programs, `gender` (CHECK enum), `is_hostelier`, `mobile_number`, `is_profile_completed`, `profile_completed_at`, `updated_at`
- `avatar_url` **DROPPED in v3.7** — not present in target schema
- Adding `role_type` here is safe — nullable column, no backfill needed

**Role system:**
```
users.role (auth tier)     user_profiles.role_type (display/filter only)
──────────────────────     ──────────────────────────────────────────────
admin                      NULL (no subtype needed)
faculty                    teacher, club_incharge, cell_incharge,
                           faculty_advisor, hod  (extensible)
student                    volunteer, representative  (extensible)
volunteer                  NULL (maps to student subtype in practice)
```

**Key rule:** `role` controls access. `role_type` is display/filter only.
Quiz permission check: `can_host_quiz = users.role IN ('admin', 'faculty')`

**DDL:**
```sql
CREATE TYPE role_type AS ENUM (
  'teacher', 'club_incharge', 'cell_incharge',
  'faculty_advisor', 'hod',
  'volunteer', 'representative'
);

ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS role_type role_type NULL;
```

**Note on `volunteer` role:** `user_role` ENUM includes `volunteer` as a distinct value. In the quiz system, volunteers are treated as students (cannot host). The `role_type` ENUM includes `volunteer` and `representative` as student subtypes for display purposes.

---

### Decision 2 — `options` column type

**Chosen: JSONB**

**Rationale:** Table is empty at integration time. JSONB returns parsed JS objects natively from Drizzle — no `JSON.parse` in application layer on reads. Enables `@>` containment queries and GIN index if needed.

**JSONB shape:** `[{"id": "a", "text": "Option text"}, ...]` — minimum 2 items.

**DDL:** Column defined as `JSONB NOT NULL` with CHECK constraint. No ALTER needed (new table).

---

### Decision 3 — `host_id` ON DELETE behaviour

**Chosen: RESTRICT**

**Rationale:** Faculty accounts are deactivated (`is_active = FALSE`), never hard-deleted. Consistent with `events.created_by RESTRICT` and `announcements.created_by RESTRICT` confirmed in v3.7 FK map. Hard delete blocked loudly — forces explicit resolution.

**Confirmed FK pattern from v3.7:**
- `events.created_by → users(id) ON DELETE RESTRICT` ✓
- `announcements.created_by → users(id) ON DELETE RESTRICT` ✓
- Quiz follows the same creator-RESTRICT pattern.

---

### Decision 4 — `session_code` generation

**Chosen: App-side generation — intentional**

**Rationale:** PgBouncer transaction-mode compatible (no DB sequence needed). Collision retry loop in `src/lib/utils.ts generateSessionCode()`.

**Note:** Main app uses PgBouncer in transaction mode with 500 clients → 20 real connections (confirmed in v3.7 schema header). App-side generation is the correct approach.

---

### Decision 5 — Session scope (event / class / standalone)

**Chosen: Both `event_id` and `attendx_session_id` FKs, both nullable**

**Rationale:** Covers all three modes — standalone (both null), event-scoped, class-scoped. Consistent with how `attendx_sessions.event_id` itself is nullable (NULL = class mode).

**Confirmed against v3.7 CLEAN — `attendx_sessions` table:**
```
id              UUID PK gen_random_uuid()   ← NOTE: gen_random_uuid(), not gen_uuidv7()
event_id        UUID NULL FK→events SET NULL  ← nullable, NULL = class mode
faculty_id      UUID NOT NULL FK→users RESTRICT
mode            session_mode ENUM ('class','event')
label           VARCHAR NOT NULL
qr_refresh_secs SMALLINT NOT NULL DEFAULT 10
window_minutes  SMALLINT NOT NULL
grace_secs      SMALLINT NOT NULL DEFAULT 3
started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
ended_at        TIMESTAMPTZ NULL
undo_deadline   TIMESTAMPTZ GENERATED (started_at + 30s) — DO NOT PASS IN INSERT
dispute_deadline TIMESTAMPTZ GENERATED (ended_at + 5min) — DO NOT PASS IN INSERT
is_finalised    BOOLEAN NOT NULL DEFAULT FALSE
flush_status    flush_status ENUM ('active','report_generated','flushed')
flush_scheduled_at TIMESTAMPTZ NULL
flushed_at      TIMESTAMPTZ NULL
updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
```

**Open prerequisite: CLOSED ✅**
`attendx_sessions` is confirmed to exist in v3.7. The FK `quiz_sessions.attendx_session_id → attendx_sessions(id) ON DELETE SET NULL` is safe to add in the v3.8 migration.

**Important:** `attendx_sessions.id` uses `gen_random_uuid()` (not `gen_uuidv7()`). The FK reference is valid regardless of UUID generation function.

---

### Decision 6 — `point_reason` ENUM extension

**Chosen: Add `quiz_completed` now**

**Confirmed against v3.7 CLEAN — current `point_reason` values:**
```
module_completed, event_attended, question_answered,
club_joined, admin_grant, admin_deduct
```
→ Adding: `quiz_completed`

**DDL:** `ALTER TYPE point_reason ADD VALUE IF NOT EXISTS 'quiz_completed';`
Must run **outside a transaction** in PG16. `point_events` table is schema-ready, not wired — zero risk.

---

## Section 2 — Existing Tables Affected

### `users` (no schema change)

No columns added or changed on `users`. Quiz tables reference the existing table directly.

**Confirmed v3.7 columns:**
```
id              UUID PK gen_uuidv7()
username        VARCHAR(30) NOT NULL UNIQUE
password_hash   TEXT NOT NULL
role            user_role ENUM NOT NULL DEFAULT 'student'
program_id      UUID NULL FK→programs(id) SET NULL
is_active       BOOLEAN NOT NULL DEFAULT TRUE
created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
```

**Quiz integration action:** Reference `users(id)` in all quiz FK columns. Demo stub dropped entirely.

**Role mapping (confirmed `user_role` values):**
| Demo role | Production role | Action |
|-----------|----------------|--------|
| `admin` | `admin` | Direct match |
| `club_cell_incharge` | `faculty` | Map to faculty + role_type='club_incharge' |
| `teacher` | `faculty` | Map to faculty + role_type='teacher' |
| `student` | `student` | Direct match |

---

### `user_profiles` (one column added)

**Only existing table requiring a DDL change.** One nullable column added — no backfill, safe migration.

**v3.7 confirmed columns (complete list):**
```
user_id              UUID PK FK→users CASCADE (1-to-1)
display_name         VARCHAR(100) NOT NULL
-- avatar_url        DROPPED v3.7
bio                  TEXT NULL CHECK(len≤500)
fcm_token            TEXT NULL (WRITE-ONLY — column-level privilege)
last_login_at        TIMESTAMPTZ NULL
last_seen_at         TIMESTAMPTZ NULL
batch_year           SMALLINT NULL
program_code         VARCHAR(20) NULL FK→programs(program_code) SET NULL
gender               VARCHAR(20) NULL CHECK(IN 'male','female','other','prefer_not_to_say')
is_hostelier         BOOLEAN NULL
mobile_number        VARCHAR(15) NULL
is_profile_completed BOOLEAN NOT NULL DEFAULT FALSE
profile_completed_at TIMESTAMPTZ NULL
updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
```

**New column (Decision 1):**
```
role_type            role_type ENUM NULL  ← ADD in v3.8 migration
```

**Note on `fcm_token`:** Column-level privilege is set on this column (`REVOKE SELECT FROM app_role; GRANT SELECT to notif_service_role only`). The quiz FCM push must use `notif_service_role` when reading FCM tokens — same as all other push notifications in the app.

---

### `point_events` (one ENUM value added)

**Confirmed v3.7 columns:**
```
id          UUID PK gen_uuidv7()
user_id     UUID NOT NULL FK→users CASCADE
points_delta INT NOT NULL
reason      point_reason ENUM NOT NULL
created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
```

**Action:** `ALTER TYPE point_reason ADD VALUE IF NOT EXISTS 'quiz_completed';`

**Gamification follow-on (Option C):** When gamification tables are wired, `handleSessionEnd` in `src/realtime/quiz/room.ts` inserts a `point_events` row with `reason = 'quiz_completed'`. The ENUM value is ready — no further migration needed.

---

## Section 3 — New Tables (v3.8)

### `quiz_questions`

Host personal question library. Scoped per host.

| Column | Type | Nullable | Default | Key | Notes |
|--------|------|----------|---------|-----|-------|
| `id` | UUID | NOT NULL | gen_random_uuid() | PK | |
| `host_id` | UUID | NOT NULL | — | FK→users RESTRICT | Decision 3. Faculty soft-deleted (is_active=FALSE). Hard delete blocked. |
| `category` | TEXT | NOT NULL | — | — | Free-text. GIN trigram index. |
| `event_id` | UUID | NULL | NULL | FK→events SET NULL | Decision 5. Question survives event deletion. |
| `body` | TEXT | NOT NULL | — | CHECK len≥10 | |
| `options` | JSONB | NOT NULL | — | CHECK array, len≥2 | Decision 2. Shape: `[{"id":"a","text":"..."}]` |
| `correct_option_id` | TEXT | NOT NULL | — | — | References `id` field inside `options` |
| `explanation` | TEXT | NULL | NULL | — | |
| `is_deleted` | BOOLEAN | NOT NULL | FALSE | — | Soft-delete. RESTRICT on question_id blocks hard DELETE if used in a session. |
| `source` | quiz_source | NOT NULL | 'library' | — | 'library' or 'injected' |
| `created_at` | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| `updated_at` | TIMESTAMPTZ | NOT NULL | NOW() | — | Updated by trigger. |

---

### `quiz_sessions`

Session-level metadata for one live quiz run.

| Column | Type | Nullable | Default | Key | Notes |
|--------|------|----------|---------|-----|-------|
| `id` | UUID | NOT NULL | gen_random_uuid() | PK | |
| `host_id` | UUID | NOT NULL | — | FK→users RESTRICT | Decision 3. |
| `event_id` | UUID | NULL | NULL | FK→events SET NULL | Decision 5. Event-scoped mode. |
| `attendx_session_id` | UUID | NULL | NULL | FK→attendx_sessions SET NULL | Decision 5. Class-scoped mode. ✅ `attendx_sessions` confirmed in v3.7. |
| `title` | TEXT | NOT NULL | — | — | |
| `category` | TEXT | NOT NULL | — | — | |
| `session_code` | VARCHAR(6) | NOT NULL | — | UNIQUE | Decision 4. App-generated, not DB default. |
| `allowed_program_ids` | TEXT | NULL | NULL | — | F2 cohort filter. Comma-separated in demo; JSONB array or join table in production. |
| `status` | quiz_session_status | NOT NULL | 'waiting' | — | waiting→active (REST)→ended (WS only). |
| `leaderboard_reveal_top_n` | SMALLINT | NOT NULL | 5 | CHECK 1–50 | |
| `started_at` | TIMESTAMPTZ | NULL | NULL | — | |
| `ended_at` | TIMESTAMPTZ | NULL | NULL | — | |
| `created_at` | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| `updated_at` | TIMESTAMPTZ | NOT NULL | NOW() | — | Updated by trigger. |

**Status transition rule:** `active → ended` must go through WebSocket `END_SESSION` only. REST PATCH endpoint blocks this transition to ensure the scoring pipeline always runs.

---

### `quiz_session_questions`

Ordered question queue per session.

| Column | Type | Nullable | Default | Key | Notes |
|--------|------|----------|---------|-----|-------|
| `id` | UUID | NOT NULL | gen_random_uuid() | PK | |
| `session_id` | UUID | NOT NULL | — | FK→quiz_sessions CASCADE | |
| `question_id` | UUID | NOT NULL | — | FK→quiz_questions RESTRICT | Soft-delete (is_deleted=TRUE) unaffected. Hard DELETE blocked if used in session. |
| `position` | SMALLINT | NOT NULL | — | — | |
| `status` | quiz_question_status | NOT NULL | 'queued' | — | queued→active→locked→revealed/skipped |
| `activated_at` | TIMESTAMPTZ | NULL | NULL | — | |
| `locked_at` | TIMESTAMPTZ | NULL | NULL | — | |
| `revealed_at` | TIMESTAMPTZ | NULL | NULL | — | |
| UNIQUE(session_id, position) | — | — | — | CONSTRAINT | |

---

### `quiz_participants`

One row per student per session. Scores written on SESSION_END.

| Column | Type | Nullable | Default | Key | Notes |
|--------|------|----------|---------|-----|-------|
| `id` | UUID | NOT NULL | gen_random_uuid() | PK | |
| `session_id` | UUID | NOT NULL | — | FK→quiz_sessions CASCADE | |
| `student_id` | UUID | NULL | NULL | FK→users SET NULL | v3.5 pattern. Participation preserved after student deletion. UI renders '[deleted user]'. |
| `joined_at` | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| `final_score` | SMALLINT | NULL | NULL | — | NULL until SESSION_END scoring pipeline runs. |
| `final_rank` | SMALLINT | NULL | NULL | — | NULL until SESSION_END scoring pipeline runs. |
| UNIQUE(session_id, student_id) | — | — | — | CONSTRAINT | Prevents double-join. |

**Pattern confirmation:** `questions.student_id → users(id) ON DELETE SET NULL` (v3.5 fix #R3) establishes this exact pattern. Quiz follows the same approach.

---

### `quiz_answers`

Per-answer record. Source of truth for scoring and breakdown.

| Column | Type | Nullable | Default | Key | Notes |
|--------|------|----------|---------|-----|-------|
| `id` | UUID | NOT NULL | gen_random_uuid() | PK | |
| `session_id` | UUID | NOT NULL | — | FK→quiz_sessions CASCADE | Denormalised for analytics performance. |
| `session_question_id` | UUID | NOT NULL | — | FK→quiz_session_questions CASCADE | |
| `student_id` | UUID | NULL | NULL | FK→users SET NULL | v3.5 pattern. Answer preserved after student deletion. |
| `selected_option_id` | TEXT | NOT NULL | — | — | References `id` field in `options` JSONB. |
| `is_correct` | BOOLEAN | NOT NULL | — | — | Not NULL — BOOLEAN, not INTEGER 0/1. |
| `time_taken_ms` | INT | NOT NULL | — | CHECK ≥0 | Server-computed from `activated_at`. Not client clock. |
| `submitted_at` | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| UNIQUE(session_question_id, student_id) | — | — | — | CONSTRAINT | DB-level answer dedup (mirrors Valkey HSETNX). |

---

## Section 4 — New ENUMs (v3.8)

**v3.7 total: 22 ENUMs. v3.8 total: 26 ENUMs (+4 new, 1 altered).**

### New ENUMs (CREATE TYPE)

| ENUM | Values | Used On | Notes |
|------|--------|---------|-------|
| `role_type` | `teacher, club_incharge, cell_incharge, faculty_advisor, hod, volunteer, representative` | `user_profiles.role_type` | Decision 1. NULL = no subtype. |
| `quiz_source` | `library, injected` | `quiz_questions.source` | `injected` → flushed to `library` on SESSION_END. |
| `quiz_session_status` | `waiting, active, ended` | `quiz_sessions.status` | |
| `quiz_question_status` | `queued, active, locked, revealed, skipped` | `quiz_session_questions.status` | |

### Altered ENUM (ALTER TYPE — outside transaction)

| ENUM | Change | Current values | Safe? |
|------|--------|----------------|-------|
| `point_reason` | ADD VALUE `quiz_completed` | `module_completed, event_attended, question_answered, club_joined, admin_grant, admin_deduct` | ✅ PG16 outside transaction. Table currently empty/unwired. |

---

## Section 5 — Foreign Key ON DELETE Map

**Quiz-specific FKs only. All main app FKs unchanged.**

| FK Column | References | ON DELETE | Rationale |
|-----------|-----------|-----------|-----------|
| `quiz_questions.host_id` | `users(id)` | RESTRICT | Consistent with `events.created_by` RESTRICT pattern in v3.7. Faculty soft-deleted in practice. |
| `quiz_questions.event_id` | `events(id)` | SET NULL | Question survives event deletion. |
| `quiz_sessions.host_id` | `users(id)` | RESTRICT | Same as above. |
| `quiz_sessions.event_id` | `events(id)` | SET NULL | Session survives event deletion. |
| `quiz_sessions.attendx_session_id` | `attendx_sessions(id)` | SET NULL | Session survives class session deletion. Mirrors `attendance.session_id → attendx_sessions SET NULL`. |
| `quiz_session_questions.session_id` | `quiz_sessions(id)` | CASCADE | Queue deleted with session. |
| `quiz_session_questions.question_id` | `quiz_questions(id)` | RESTRICT | Hard DELETE of used question blocked. Soft-delete (is_deleted=TRUE) unaffected. |
| `quiz_participants.session_id` | `quiz_sessions(id)` | CASCADE | Participants deleted with session. |
| `quiz_participants.student_id` | `users(id)` | SET NULL | v3.5 pattern (#R3). Mirrors `questions.student_id SET NULL`. |
| `quiz_answers.session_id` | `quiz_sessions(id)` | CASCADE | Answers deleted with session. |
| `quiz_answers.session_question_id` | `quiz_session_questions(id)` | CASCADE | Answers deleted with queue entry. |
| `quiz_answers.student_id` | `users(id)` | SET NULL | v3.5 pattern (#R3). Answer preserved after student deletion. |

---

## Section 6 — New Indexes (v3.8)

**v3.7 total: 45 indexes. v3.8 total: 61 indexes (+16).**

All new indexes use `CREATE INDEX CONCURRENTLY IF NOT EXISTS` — no table locks. Must run **outside a transaction** after the main migration commits.

`idx_quiz_questions_category_trgm` requires `pg_trgm` extension.
Check: `SELECT * FROM pg_extension WHERE extname = 'pg_trgm';`
If missing: `CREATE EXTENSION IF NOT EXISTS pg_trgm;`

| Index | Type | Definition | Reason |
|-------|------|-----------|--------|
| `idx_user_profiles_role_type` | PARTIAL B-tree | `(role_type) WHERE role_type IS NOT NULL` | Filter users by subtype |
| `idx_quiz_questions_host` | PARTIAL B-tree | `(host_id, created_at DESC) WHERE is_deleted=FALSE` | Library browser, newest first |
| `idx_quiz_questions_category_trgm` | PARTIAL GIN trgm | `USING GIN(category gin_trgm_ops) WHERE is_deleted=FALSE` | ILIKE category search |
| `idx_quiz_questions_event` | PARTIAL B-tree | `(event_id) WHERE event_id IS NOT NULL AND is_deleted=FALSE` | Questions by event |
| `idx_quiz_sessions_host` | B-tree | `(host_id, created_at DESC)` | Host session history |
| `idx_quiz_sessions_event` | PARTIAL B-tree | `(event_id) WHERE event_id IS NOT NULL` | Quizzes for an event |
| `idx_quiz_sessions_attendx` | PARTIAL B-tree | `(attendx_session_id) WHERE attendx_session_id IS NOT NULL` | Quizzes for a class session |
| `idx_session_questions_session` | B-tree | `(session_id, position ASC)` | Load ordered queue |
| `idx_quiz_participants_session` | B-tree | `(session_id)` | Leaderboard write on session end |
| `idx_quiz_participants_student` | PARTIAL B-tree | `(student_id) WHERE student_id IS NOT NULL` | Student quiz history |
| `idx_quiz_answers_session` | B-tree | `(session_id)` | Session analytics |
| `idx_quiz_answers_student` | PARTIAL B-tree | `(student_id) WHERE student_id IS NOT NULL` | Student answer breakdown |

**Already covered by UNIQUE constraints (no separate index needed):**
- `session_code` — covered by `UNIQUE NOT NULL` on `quiz_sessions.session_code`
- `UNIQUE(session_id, position)` — covered by constraint on `quiz_session_questions`
- `UNIQUE(session_id, student_id)` — covered by constraint on `quiz_participants`
- `UNIQUE(session_question_id, student_id)` — covered by constraint on `quiz_answers`

---

## Section 7 — Migration Execution Order

Migration file: `migration_v3_7_to_v3_8.sql`

### Pass 1 — Outside transaction (run alone, commit before Pass 2)

```sql
-- Decision 6
ALTER TYPE point_reason ADD VALUE IF NOT EXISTS 'quiz_completed';
```

### Pass 2 — Transaction block (Steps 2–8 atomic)

```sql
BEGIN;

-- Step 2: New ENUMs
CREATE TYPE role_type AS ENUM (...);
CREATE TYPE quiz_source AS ENUM ('library','injected');
CREATE TYPE quiz_session_status AS ENUM ('waiting','active','ended');
CREATE TYPE quiz_question_status AS ENUM ('queued','active','locked','revealed','skipped');

-- Step 3: Alter user_profiles
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS role_type role_type NULL;

-- Step 4: quiz_questions
CREATE TABLE quiz_questions (...);

-- Step 5: quiz_sessions
-- NOTE: attendx_session_id FK confirmed safe — attendx_sessions exists in v3.7
CREATE TABLE quiz_sessions (...);

-- Step 6: quiz_session_questions
CREATE TABLE quiz_session_questions (...);

-- Step 7: quiz_participants
CREATE TABLE quiz_participants (...);

-- Step 8: quiz_answers
CREATE TABLE quiz_answers (...);

-- Triggers
CREATE TRIGGER quiz_questions_set_updated_at ...;
CREATE TRIGGER quiz_sessions_set_updated_at ...;

COMMIT;
```

### Pass 3 — CONCURRENTLY indexes (after Pass 2 committed, outside transaction)

Run all 12 `CREATE INDEX CONCURRENTLY IF NOT EXISTS` statements from Step 9 of the migration file.

### Pass 4 — Verification

```sql
-- Expect 5 rows
SELECT table_name FROM information_schema.tables
WHERE table_name IN ('quiz_questions','quiz_sessions',
  'quiz_session_questions','quiz_participants','quiz_answers');

-- Expect 5 types including altered point_reason
SELECT typname, array_agg(enumlabel ORDER BY enumsortorder)
FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
WHERE typname IN ('role_type','quiz_source','quiz_session_status',
                  'quiz_question_status','point_reason')
GROUP BY typname;

-- Expect role_type column on user_profiles
SELECT column_name, is_nullable
FROM information_schema.columns
WHERE table_name='user_profiles' AND column_name='role_type';
```

---

## Section 8 — Open Prerequisites

### ✅ CLOSED — `attendx_sessions` confirmed in v3.7

**Previously:** Marked as open — needed to confirm `attendx_sessions` exists before writing `quiz_sessions.attendx_session_id` FK.

**Now confirmed from v3.7 CLEAN schema:**
- `attendx_sessions` exists (Group 6 — AttendX)
- `id UUID NOT NULL gen_random_uuid() PK` — note: uses `gen_random_uuid()`, not `gen_uuidv7()`
- The FK `quiz_sessions.attendx_session_id → attendx_sessions(id) ON DELETE SET NULL` is safe to include in the v3.8 migration

**No remaining open prerequisites.**

---

## Section 9 — App Layer Integration Checklist

### Schema changes to existing tables/types

- [ ] `ALTER TYPE point_reason ADD VALUE IF NOT EXISTS 'quiz_completed'` *(outside transaction)*
- [ ] `CREATE TYPE role_type AS ENUM (...)`
- [ ] `CREATE TYPE quiz_source AS ENUM ('library','injected')`
- [ ] `CREATE TYPE quiz_session_status AS ENUM ('waiting','active','ended')`
- [ ] `CREATE TYPE quiz_question_status AS ENUM ('queued','active','locked','revealed','skipped')`
- [ ] `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS role_type role_type NULL`

### New tables

- [ ] `CREATE TABLE quiz_questions`
- [ ] `CREATE TABLE quiz_sessions` *(includes attendx_session_id FK — confirmed safe)*
- [ ] `CREATE TABLE quiz_session_questions`
- [ ] `CREATE TABLE quiz_participants`
- [ ] `CREATE TABLE quiz_answers`

### Triggers

- [ ] `CREATE TRIGGER quiz_questions_set_updated_at` *(uses existing `set_updated_at()` function)*
- [ ] `CREATE TRIGGER quiz_sessions_set_updated_at`

### Indexes

- [ ] Confirm `pg_trgm` extension enabled before running GIN trigram index
- [ ] Run all 12 `CREATE INDEX CONCURRENTLY IF NOT EXISTS` statements *(outside transaction)*

### Drizzle schema (feature-sliced — Decision 4/integration)

- [ ] Add `role_type` ENUM + column to `user_profiles` Drizzle schema slice
- [ ] Create `src/db/schema/quiz.ts` with all 5 new tables
- [ ] Mark `session_code` as app-generated in Drizzle schema comment *(not a DB default)*
- [ ] Mark `undo_deadline` and `dispute_deadline` in `attendx_sessions` as GENERATED — DO NOT PASS in payloads *(already in main schema, note for quiz team)*
- [ ] Write Drizzle migration file for v3.8

### App layer

- [ ] Replace demo `x-user-id` auth with JWT middleware
- [ ] Update permission check: `can_host_quiz = role IN ('admin', 'faculty')`
- [ ] Use `notif_service_role` when reading `fcm_token` for quiz session invite push
- [ ] Remove `JSON.parse` on `options` reads — Drizzle returns parsed JSONB natively
- [ ] Add `attendx_session_id` to session creation payload when class-mode quiz
- [ ] Wire FCM push via `notifications.ts` wrapper (shared with attendance, Q&A)
- [ ] Wire `point_events` INSERT in `handleSessionEnd` when gamification tables are activated

### Realtime module

- [ ] Port `src/realtime/index.ts` (router) to main repo
- [ ] Port `src/realtime/quiz/room.ts` to main repo
- [ ] Register quiz in `FEATURE_DISPATCHERS`
- [ ] Confirm all WS events carry `feature: 'quiz'` field

### Cleanup

- [ ] Delete `public/` HTML clients (Flutter replaces them)
- [ ] Delete demo `users` stub table and seed data from migration

---

## Section 10 — Demo vs Production Differences

| Concern | Demo | Production |
|---------|------|-----------|
| Auth | `x-user-id` header | JWT middleware (Hono) + `verifyJwt()` for WS |
| Database | SQLite `bun:sqlite` | PostgreSQL 16 via Drizzle |
| UUID generation | `gen_random_uuid()` app-side | Mix: `gen_uuidv7()` for original tables, `gen_random_uuid()` for quiz/attendx tables |
| `options` type | TEXT (JSON string) | JSONB — Drizzle returns parsed object |
| `is_correct` type | INTEGER 0/1 | BOOLEAN |
| `is_deleted` type | INTEGER 0/1 | BOOLEAN |
| Timestamps | TEXT ISO-8601 | TIMESTAMPTZ |
| Role values | admin, faculty, student (updated) | admin, faculty, student, volunteer |
| Role subtypes | `role_type` on demo `users` table | `role_type` on `user_profiles` |
| Session scope | `event_id` + `attendx_session_id` nullable | Same — both FKs confirmed |
| `session_code` | App-generated (same) | App-generated — intentional |
| WS feature field | `feature: 'quiz'` on all messages | Same |
| FCM push | Not wired | Via `notifications.ts` + `notif_service_role` for `fcm_token` reads |
| Realtime router | `src/realtime/index.ts` (demo) | Same structure, main repo |
| Frontend | HTML/JS | Flutter Android |
| Deployment | localhost | Oracle Ampere A1 + Cloudflare Tunnel |

---

## Section 11 — Key v3.7 Schema Facts for Integration

These are specific v3.7 facts confirmed from the CLEAN schema that directly affect quiz integration:

**UUID generation convention:**
- Original tables (users, events, etc.): `gen_uuidv7()` (time-ordered)
- AttendX tables: `gen_random_uuid()`
- Quiz tables (new): `gen_random_uuid()` — consistent with AttendX pattern since quiz is a new feature group

**`fcm_token` privilege:**
Column-level REVOKE/GRANT is active on `user_profiles.fcm_token`. The quiz FCM session invite must use `notif_service_role` to read tokens. App role (`app_role`) cannot SELECT `fcm_token`.

**PgBouncer transaction mode:**
500 client connections → 20 real PostgreSQL connections. All quiz DB operations must be compatible with transaction-mode pooling. No prepared statements that persist across transactions. Session-level features (advisory locks, `SET` per-session config) are unavailable.

**`attendx_sessions` GENERATED columns:**
`undo_deadline` and `dispute_deadline` are GENERATED ALWAYS — backend must NOT pass them in INSERT/UPDATE payloads. Quiz code touching `attendx_sessions` (e.g. for class-mode scope lookup) must never include these columns in write operations.

**`point_events` is currently unwired:**
Schema-ready, not active. No triggers, no application code writes to it yet. Adding `quiz_completed` value to `point_reason` ENUM is safe and zero-risk.

**Two AI tables added in v3.7 (FUTURE/deferred):**
`ai_query_log` and `ai_conversations` are schema-ready but not wired. No quiz interaction with these tables.
