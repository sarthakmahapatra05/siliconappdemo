# AttendX — Schema Tracker

> **Purpose:** Living reference for the AttendX demo database schema. Tracks every table, every column, every change across iterations, and records what's under consideration for future features. Updated whenever `db.js` changes.
>
> **Context:** AttendX is a QR-based attendance system built as a demo feature for the Silicon Induction App. The database is `sql.js` (SQLite in WASM, file-persisted). All timestamps are Unix epoch seconds (`unixepoch()`). Changes to this file and to `db.js` should always be committed together.

---

## Table of Contents

1. [Current Schema at a Glance](#1-current-schema-at-a-glance)
2. [Table Definitions](#2-table-definitions)
3. [Relationships](#3-relationships)
4. [Statement Index](#4-statement-index)
5. [Migration History](#5-migration-history)
6. [Open Questions & Pending Changes](#6-open-questions--pending-changes)
7. [Rejected Ideas (with reasons)](#7-rejected-ideas-with-reasons)
8. [How to Apply a Migration](#8-how-to-apply-a-migration)
9. [SiliconInduction v3.7 Schema Comparison Notes](#9-siliconinduction-v37-schema-comparison-notes)
10. [Mechanism Review Notes — Roles, Attendance Types, QR Visibility](#10-mechanism-review-notes--roles-attendance-types-qr-visibility)
11. [Decision Log — Confirmed Decisions](#11-decision-log--confirmed-decisions)

---

## 1. Current Schema at a Glance

| # | Table | Purpose | Rows grow how |
|---|-------|---------|---------------|
| 1 | `users` | Teachers and students | Seeded once; new users added manually |
| 2 | `sessions` | One per class attendance window | One per session start |
| 3 | `attendance` | Canonical present record per student per session | One per successful mark (unique on session+roll) |
| 4 | `scan_log` | Every scan attempt, good or bad | Multiple per student per session |
| 5 | `disputes` | Manual absence dispute per student per session | At most one per student per session |
| 6 | `fallback_challenges` | Server-issued 6-digit codes for camera-failure fallback | At most a few per student per session |
| 7 | `known_devices` | Cross-session device→roll mapping for anomaly detection | One per (device, roll) pair ever seen |
| 8 | `session_feedback` | Pre-scan mandatory rating + comment per student per session | One per (session, roll) — gate before scan |
| 9 | `attendance_overrides` | Immutable audit log of every teacher override action | One per override event |
| 10 | `session_display_grants` | Per-session QR display permission for co-teachers/representatives | One per (session, grantee) |
| 11 | `faculty_advisor_assignments` | Teacher→student cohort assignment per academic year | ~15 per advisor per year |

> **Schema version after confirmed decisions:** 11 tables. Pending implementation in `db.js`: tables 8–11 plus column additions to `users`, `disputes`, `attendance`.

**Current db engine:** sql.js v1.14.x → SQLite 3.45.x
**Persistence:** Debounced `fs.writeFileSync` every 200ms on any mutation. Full flush on `SIGINT`/`SIGTERM`/`exit`.
**Pragmas:** `foreign_keys = ON`, `journal_mode = WAL`

---

## 2. Table Definitions

### 2.1 `users`

Stores both teachers and students. No separate tables — role discriminates them.

```sql
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    UNIQUE NOT NULL,
  password_hash TEXT    NOT NULL,              -- bcrypt, 10 rounds
  role          TEXT    NOT NULL CHECK(role IN ('teacher','student')),
  roll          INTEGER,                        -- NULL for teachers; student roll number
  name          TEXT    NOT NULL,
  department    TEXT    DEFAULT 'CS',
  created_at    INTEGER DEFAULT (unixepoch())
);
```

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `username` | TEXT UNIQUE | Lowercase; used for login |
| `password_hash` | TEXT | bcrypt 10 rounds |
| `role` | TEXT | `'teacher'` or `'student'` — enforced by CHECK |
| `roll` | INTEGER | NULL for teachers. Student roll number (e.g. 3, 6, 10…) — not contiguous |
| `name` | TEXT | Display name (e.g. "Prof. R. Sharma", "Aarav Shah") |
| `department` | TEXT | Default `'CS'`. Unused in current queries — reserved |
| `created_at` | INTEGER | Epoch seconds |

**Demo data (seeded):** 2 teachers (`prof_sharma`, `prof_gupta`), 12 students (rolls 3–63, non-contiguous).

**Known gaps:**
- No `email` column — needed if Silicon Induction App uses email-based identity
- No `student_id` (formal college ID) — roll number is the current stand-in
- No `section` / `batch` / `year` — all students treated as one flat group
- `department` column exists but is never queried or exposed in the UI

---

### 2.2 `sessions`

One row per attendance-taking event. Created when a teacher taps "Start Session", finalised after the dispute window closes.

```sql
CREATE TABLE IF NOT EXISTS sessions (
  id               TEXT    PRIMARY KEY,          -- e.g. "SES_LQFVK4A1B6C"
  teacher_id       INTEGER NOT NULL REFERENCES users(id),
  class_name       TEXT    NOT NULL,             -- e.g. "CS-301" (sanitised, max 40 chars)
  subject          TEXT    NOT NULL,             -- e.g. "Data Structures" (max 80 chars)
  window_duration  INTEGER NOT NULL DEFAULT 120, -- seconds the QR is active
  refresh_rate     INTEGER NOT NULL DEFAULT 10,  -- seconds between QR rotations
  grace_period     INTEGER NOT NULL DEFAULT 3,   -- overlap seconds between old/new nonce
  dispute_window   INTEGER NOT NULL DEFAULT 120, -- seconds disputes are open after session closes
  warn_threshold   INTEGER NOT NULL DEFAULT 10,  -- [C-4] seconds before end to show timer warning
  feedback_enabled INTEGER NOT NULL DEFAULT 1,   -- [E-1] 1 = pre-scan feedback required; 0 = disabled
  started_at       INTEGER NOT NULL DEFAULT (unixepoch()),
  ends_at          INTEGER NOT NULL,             -- started_at + window_duration
  status           TEXT    NOT NULL DEFAULT 'active'
                           CHECK(status IN ('active','dispute','closed'))
);
```

| Column | Type | Notes |
|--------|------|-------|
| `id` | TEXT PK | `SES_` + base36 timestamp + 3 random bytes hex. Collision-resistant. |
| `teacher_id` | INTEGER FK | References `users(id)`. FK enforced. |
| `class_name` | TEXT | Teacher-entered; HTML-stripped on input. Max 40 chars. |
| `subject` | TEXT | Teacher-entered; HTML-stripped. Max 80 chars. |
| `window_duration` | INTEGER | Clamped to 30–900 seconds by `parseBoundedInt`. |
| `refresh_rate` | INTEGER | Clamped to 3–30 seconds. |
| `grace_period` | INTEGER | Clamped to 0–15 seconds. |
| `dispute_window` | INTEGER | Clamped to 30–900 seconds. If 0 → session finalises immediately on close (no dispute phase). |
| `warn_threshold` | INTEGER | **[C-4, Phase 3]** Clamped to 5–60 seconds. When the session countdown reaches this value, the timer UI switches to a warn state (red colour + pulse animation). Default 10. Configurable per session by teacher. |
| `feedback_enabled` | INTEGER | **[E-1, Phase 5]** Boolean stored as integer. `1` = students must submit a star rating before the scan button is enabled. `0` = feedback gate skipped; students go directly to the scanner. Teacher can toggle per session at start time. Default `1`. |
| `started_at` | INTEGER | Set by DB default at INSERT time. |
| `ends_at` | INTEGER | Epoch seconds. Compared against in-memory timer; DB value is source of truth on reconnect. |
| `status` | TEXT | `active` → `dispute` → `closed`. Enforced by CHECK. Transition: closeSession sets `dispute`, finaliseSession sets `closed`. |

**Status lifecycle:**

```
active ──(window expires or teacher ends)──► dispute ──(dispute_window expires)──► closed
  │                                                                                   │
  └──(dispute_window = 0: skip dispute phase)────────────────────────────────────────┘
```

**Known gaps:**
- No `course_code` or formal curriculum link — `class_name` is free text
- No `location` / `room` — useful for multi-room induction scenarios
- No `recurring` flag — each session is one-off
- No explicit `ended_at` timestamp — derivable as `starts_at + window_duration` but not stored directly

---

### 2.3 `attendance`

Canonical presence record. One row per (session, student). Writing is `INSERT OR IGNORE` so the first mark wins and duplicate scans are silently dropped.

```sql
CREATE TABLE IF NOT EXISTS attendance (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id      TEXT    NOT NULL REFERENCES sessions(id),
  roll            INTEGER NOT NULL,
  student_name    TEXT    NOT NULL,             -- denormalised for export convenience
  method          TEXT    NOT NULL DEFAULT 'qr_scan'
                          CHECK(method IN ('qr_scan','override','dispute_approved')),
  override_reason TEXT,                         -- NULL unless method = 'override'
  marked_at       INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(session_id, roll)
);
```

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | |
| `session_id` | TEXT FK | References `sessions(id)` |
| `roll` | INTEGER | Student roll number — matches `users.roll` but is NOT a FK (by design: allows marking students not in `users` table via override) |
| `student_name` | TEXT | Denormalised from `users.name` at insert time. Avoids join on export. |
| `method` | TEXT | How they were marked: `qr_scan` (scanned QR), `override` (teacher manual), `dispute_approved` (teacher approved dispute). |
| `override_reason` | TEXT | Free text reason when method = `override`; also used for `fallback_code:<code>` when a fallback was approved. NULL otherwise. |
| `marked_at` | INTEGER | Epoch seconds of first successful mark. |

**Why `roll` is not a FK to `users`:** Teachers can manually override attendance for a roll that doesn't exist in the demo seed (e.g. a late-added student). This is intentional for the demo.

**Known gaps:**
- No `verified_by` — who approved the override is not stored
- No `location_lat/lon` — GPS presence verification not implemented
- `method` CHECK does not include `fallback_approved` as a distinct value — fallback approval is stored as `method='override'` with `override_reason='fallback_code:XXXXXX'`. This conflates two semantically different events.

---

### 2.4 `scan_log`

Append-only audit log of every scan attempt. Never updated, never deleted during normal operation. Used for the failure analysis report and for gating fallback code requests.

```sql
CREATE TABLE IF NOT EXISTS scan_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id  TEXT    NOT NULL,
  roll        INTEGER NOT NULL,
  result      TEXT    NOT NULL,
  qr_gen      INTEGER DEFAULT 0,
  response_ms INTEGER DEFAULT 0,
  ip_hash     TEXT,                             -- hashed device key (HMAC of device ID or IP)
  logged_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
```

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | |
| `session_id` | TEXT | Not a FK — log entries survive session deletion |
| `roll` | INTEGER | Student roll |
| `result` | TEXT | One of: `success`, `hmac_invalid`, `nonce_invalid`, `qr_expired`, `session_mismatch`, `session_not_found`, `window_closed`, `device_conflict`, `dispute_blocked_device_conflict`, `fallback_approved`, `dispute_approved`, `network_timeout`, `override:<reason>` |
| `qr_gen` | INTEGER | QR generation number at time of scan. 0 for non-scan events (overrides, disputes). |
| `response_ms` | INTEGER | Server-side processing time in milliseconds. |
| `ip_hash` | TEXT | HMAC-derived 16-char hex of the device key (device cookie ID or IP). NOT the raw IP — never stores PII. |
| `logged_at` | INTEGER | Epoch seconds |

**Known gaps:**
- No index on `(session_id, roll, logged_at)` — `countFailedScansRecent` does a full table scan filtered in SQLite. Fine for demo scale, needs an index for production.
- `result` is free-text — no CHECK constraint, so new result codes can be added without migration but typos are silently accepted
- `session_id` has no FK — intentional (log persists past session deletion) but means orphaned rows accumulate

---

### 2.5 `disputes`

One dispute per (session, student). A student who failed to scan during the session window can raise a dispute; the teacher approves or denies from the dashboard.

```sql
CREATE TABLE IF NOT EXISTS disputes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id  TEXT    NOT NULL,
  roll        INTEGER NOT NULL,
  status      TEXT    NOT NULL DEFAULT 'pending'
                      CHECK(status IN ('pending','approved','denied')),
  raised_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(session_id, roll)
);
```

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | |
| `session_id` | TEXT | Not a FK |
| `roll` | INTEGER | Student roll |
| `status` | TEXT | `pending` → `approved` or `denied`. One-way; no re-open. |
| `raised_at` | INTEGER | Epoch seconds when student submitted the dispute. |

**Known gaps:**
- No `resolved_at` timestamp — can't report how quickly disputes are resolved
- No `teacher_note` — teacher can't attach a reason for denial
- No `student_reason` — student can't explain why they couldn't scan
- Re-opening a denied dispute is not possible (UNIQUE constraint prevents a second row)

---

### 2.6 `fallback_challenges`

Server-issued 6-digit codes for students who failed scanning ≥3 times. Teacher approves or denies from dashboard. Expires after 120 seconds.

```sql
CREATE TABLE IF NOT EXISTS fallback_challenges (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id   TEXT    NOT NULL,
  roll         INTEGER NOT NULL,
  code         TEXT    NOT NULL,                -- 6-digit string, server-generated via crypto.randomInt
  status       TEXT    NOT NULL DEFAULT 'pending'
                       CHECK(status IN ('pending','approved','denied','expired')),
  requested_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at   INTEGER NOT NULL,                -- requested_at + 120
  resolved_at  INTEGER                          -- NULL until approved/denied/expired
);
```

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | |
| `session_id` | TEXT | Not a FK |
| `roll` | INTEGER | Student roll |
| `code` | TEXT | 6-digit string `'100000'–'999999'`. Generated server-side; never sent by client. |
| `status` | TEXT | `pending` → `approved`, `denied`, or `expired` |
| `requested_at` | INTEGER | Epoch seconds |
| `expires_at` | INTEGER | `requested_at + 120`. Hard server-side expiry. |
| `resolved_at` | INTEGER | NULL until terminal status set. |

**No UNIQUE(session_id, roll)** — a student can request multiple codes (previous ones are invalidated on each new request via `invalidatePendingFallbackByRoll`). Multiple rows for the same (session, roll) are normal.

**Known gaps:**
- No index on `(session_id, roll, status, expires_at)` — `getActiveFallbackByRoll` scans without index
- The 3-failure gate uses a 10-minute window (`tsNow - 600`). The window resets if the student refreshes the page (failCount is client-side). Server-side failure count is ground truth via `scan_log`.

---

### 2.7 `known_devices`

Cross-session device→roll binding. A row is upserted on every successful QR scan. If the same device key appears against more than one roll across any sessions, it's flagged as a possible proxy attendance signal in the analytics report.

```sql
CREATE TABLE IF NOT EXISTS known_devices (
  device_key   TEXT    NOT NULL,
  roll         INTEGER NOT NULL,
  first_seen   INTEGER NOT NULL DEFAULT (unixepoch()),
  last_seen    INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (device_key, roll)
);
```

| Column | Type | Notes |
|--------|------|-------|
| `device_key` | TEXT PK | 16-char hex — HMAC of the `HttpOnly` device cookie ID. Not the raw cookie. |
| `roll` | INTEGER PK | Student roll number. Composite PK with `device_key`. |
| `first_seen` | INTEGER | Epoch seconds of first scan with this (device, roll) pair. |
| `last_seen` | INTEGER | Updated on every subsequent scan via `ON CONFLICT DO UPDATE`. |

**This is a soft-signal table only.** It never blocks a scan. A row here means "this device was successfully used by this roll at least once." Multiple rows for the same `device_key` with different `roll` values means the device has served multiple students — surfaced as a warning in the teacher report.

**Known gaps:**
- No `session_id` column — can't tell which specific session the conflict occurred in
- No `session_count` — can't tell how many times this (device, roll) pair appeared
- Rows accumulate indefinitely — no cleanup strategy

---

## 3. Relationships

```
users (id) ──────────────────────────────────────── sessions (teacher_id)
                                                          │
                    ┌─────────────────────────────────────┼───────────────────────┐
                    │                                      │                       │
              attendance (session_id)              disputes (session_id)   fallback_challenges (session_id)
              attendance (roll) ─── [soft] ─── users (roll)
                    │
              scan_log (session_id)     [no FK — survives session deletion]
              known_devices             [no session_id — cross-session by design]
```

**Hard FKs (enforced):**
- `sessions.teacher_id → users.id`
- `attendance.session_id → sessions.id`

**Soft references (not enforced by FK):**
- `attendance.roll` matches `users.roll` by convention — not a FK so overrides can reference unlisted rolls
- `scan_log.session_id`, `disputes.session_id`, `fallback_challenges.session_id` — deliberately not FKs so audit data outlives session rows
- `known_devices.roll` matches `users.roll` by convention — not a FK

---

## 4. Statement Index

All queries go through the `stmts` object in `db.js`. Direct `db.run/get/all` is reserved for schema setup and admin resets.

| Statement | Type | SQL summary |
|-----------|------|-------------|
| `getUserByUsername` | get | `SELECT * FROM users WHERE username = ?` |
| `getStudentByRoll` | get | `SELECT * FROM users WHERE roll = ? AND role = ?` |
| `getSessionById` | get | `SELECT * FROM sessions WHERE id = ?` |
| `getActiveSession` | get | Latest session with given status |
| `getActiveSessionForTeacher` | get | Latest session for teacher+status |
| `createSession` | run | INSERT into sessions (11 params: adds `warn_threshold`, `feedback_enabled`) |
| `updateSessionStatus` | run | UPDATE sessions SET status |
| `getAttendance` | all | All attendance rows for a session |
| `markAttendance` | run | INSERT OR IGNORE into attendance |
| `isPresent` | get | SELECT 1 — existence check |
| `logScan` | run | INSERT into scan_log |
| `getScanLog` | all | All scan_log rows for a session |
| `getEnrolledStudents` | all | All students ordered by roll |
| `addDispute` | run | INSERT OR IGNORE into disputes |
| `getDisputes` | all | Disputes for session + status |
| `getDisputeByRoll` | get | One dispute row for session+roll |
| `updateDispute` | run | UPDATE disputes SET status |
| `expireFallbackByRoll` | run | Mark expired codes as expired |
| `invalidatePendingFallbackByRoll` | run | Expire all pending codes for roll |
| `addFallbackChallenge` | run | INSERT new fallback code |
| `getActiveFallbackByRoll` | get | Latest non-expired pending code |
| `getPendingFallbacks` | all | All pending codes for session (teacher view) |
| `resolveFallbackByRoll` | run | UPDATE fallback status + resolved_at |
| `countFailedScansRecent` | get | Count failures in last 10 min (for fallback gate) |
| `upsertKnownDevice` | run | INSERT or UPDATE last_seen in known_devices |
| `getMultiRollDevices` | all | Device keys with >1 distinct roll (fraud signal) |

---

## 5. Migration History

Migrations are applied in `createSchema()` in `db.js` after all `CREATE TABLE IF NOT EXISTS` statements run. Each one is idempotent — safe to run on any existing DB.

| # | When | What | How applied |
|---|------|------|-------------|
| M-001 | Initial build | All 5 original tables: `users`, `sessions`, `attendance`, `scan_log`, `disputes` | `CREATE TABLE IF NOT EXISTS` |
| M-002 | After initial build | Added `dispute_window` column to `sessions` | `ALTER TABLE sessions ADD COLUMN dispute_window INTEGER NOT NULL DEFAULT 120` — conditional on column absence check |
| M-003 | Bug-fix round | Dropped and recreated `scan_log` to remove legacy `ip_hash` column naming inconsistency | `CREATE TABLE scan_log_new → DROP TABLE scan_log → RENAME` — **note: ran without a transaction; data-loss risk on crash** |
| M-004 | Feature: fallback codes | Added `fallback_challenges` table | `CREATE TABLE IF NOT EXISTS` |
| M-005 | Feature: cross-session anomaly | Added `known_devices` table | `CREATE TABLE IF NOT EXISTS` |

> ⚠️ **M-003 Warning:** That migration ran without a `BEGIN`/`COMMIT` transaction. If the process crashed between `DROP TABLE` and `RENAME`, scan log history would have been permanently lost. Future destructive migrations must use explicit transactions (see §8).

| M-006 | Phase 3 (C-4) | Added `warn_threshold INTEGER NOT NULL DEFAULT 10` to `sessions` | `ALTER TABLE sessions ADD COLUMN warn_threshold ...` — conditional on column absence check. Configurable per session (5–60 s). Teacher can set from the setup card. Default 10 s — backwards-compatible with all existing sessions. |
| M-007 | Phase 5 (E-1) | Added `feedback_enabled INTEGER NOT NULL DEFAULT 1` to `sessions` | `ALTER TABLE sessions ADD COLUMN feedback_enabled ...` — conditional on column absence check. Existing sessions default to `1` (gate enabled) — no behaviour change for live or historical sessions. Teacher can disable per-session at start time. |

---

## 6. Open Questions & Pending Changes

These are ideas discovered during testing and development that need a decision before being implemented. Each entry records what triggered the idea, what the options are, and what's blocking a decision.

---

### OQ-001 — `attendance.method` doesn't distinguish fallback approval from manual override

**Triggered by:** Fallback-approved attendance is stored as `method='override'` with `override_reason='fallback_code:XXXXXX'`. This makes the export and report conflate two semantically different events.

**Options:**
- A) Add `'fallback_approved'` to the `method` CHECK constraint. Requires a migration (`ALTER TABLE` in SQLite requires recreating the table to change a CHECK). Clean separation, slightly more complex migration.
- B) Keep current approach but parse `override_reason LIKE 'fallback_code:%'` in report queries. Hacky but no migration.
- C) Add a `source` column (`qr_scan`, `override`, `dispute`, `fallback`) separate from `method`. Most flexible but biggest change.

**Recommended:** Option A. The `method` column is used in the ERP export string — having `fallback_approved` as a distinct value makes exports more auditable.

**Blocking:** Deciding how the Silicon Induction App's ERP import interprets the method field.

> **✅ DECISION (confirmed):** Option A — add `'fallback_approved'` to the `method` CHECK constraint. Silicon v3.7 confirmed this value. Implement in the demo now. Requires table recreation in SQLite (transactional migration). See Decision Log §11, D-002.

---

### OQ-002 — No enrollment table; all students are a flat list

**Triggered by:** Currently every student in `users` is treated as enrolled in every session. In a real induction app, a student may attend only specific sessions (CS-301 but not CS-501).

**Options:**
- A) Add an `enrollments` table: `(student_roll, class_name, teacher_id)`. Teacher sees only their enrolled students as absent. Requires seeding enrollment data.
- B) Keep flat list. Teachers filter manually. Acceptable for a demo where all 12 students attend every session.
- C) Add `section` to `users` and filter by section in attendance queries.

**Recommended for demo:** Keep Option B. Add Option A only when the Silicon Induction App sends real enrollment data.

**Blocking:** Whether Silicon Induction App provides enrollment data at login time or via a separate API.

---

### OQ-003 — `disputes` has no `student_reason` or `teacher_note`

**Triggered by:** Teachers asked why they can't see why the student is raising a dispute. Students can't attach "I was in the back row and QR was too far."

**Proposed addition:**
```sql
ALTER TABLE disputes ADD COLUMN student_reason TEXT;
ALTER TABLE disputes ADD COLUMN teacher_note TEXT;
ALTER TABLE disputes ADD COLUMN resolved_at INTEGER;
```

**Impact:** UI change needed — dispute form needs a text field; teacher dashboard needs to show the reason. Three new columns, all nullable, all `ALTER TABLE ADD COLUMN` safe (no table recreation needed in SQLite when adding nullable columns).

**Status:** Ready to implement. Low risk.

> **✅ DECISION (confirmed):** Add all three columns. Also add `denial_reason TEXT` to match Silicon's `attendx_disputes.denial_reason`. All four are nullable `ALTER TABLE ADD COLUMN` — no table recreation. Implement now. See Decision Log §11, D-003.

---

### OQ-004 — `scan_log.result` is unconstrained free text

**Triggered by:** A typo in a new result code would be silently accepted. The report groups by result code — a typo creates a new unknown bucket.

**Proposed fix:** Add a CHECK constraint enumerating all valid result codes. Requires table recreation in SQLite (can't `ALTER TABLE` to add a CHECK).

**Valid result codes currently:** `success`, `hmac_invalid`, `nonce_invalid`, `qr_expired`, `session_mismatch`, `session_not_found`, `window_closed`, `device_conflict`, `dispute_blocked_device_conflict`, `fallback_approved`, `dispute_approved`, `network_timeout`, plus `override:*` (prefix).

**Complication:** `override:<reason>` uses a variable suffix. CHECK can't validate a prefix pattern cleanly. Either split into `result + result_detail` columns, or accept free text and add a lint check in code instead.

**Status:** Low priority for demo. Note here so it's not forgotten for production.

---

### OQ-005 — No indexes on hot query paths

**Triggered by:** `countFailedScansRecent` runs `SELECT COUNT(*) FROM scan_log WHERE session_id=? AND roll=? AND result<>"success" AND logged_at>=?` on every fallback code request. With 12 students and short sessions this is instant. With 200 students and 2-hour sessions it degrades.

**Proposed indexes:**
```sql
CREATE INDEX IF NOT EXISTS idx_scan_log_session_roll ON scan_log(session_id, roll, logged_at);
CREATE INDEX IF NOT EXISTS idx_attendance_session ON attendance(session_id);
CREATE INDEX IF NOT EXISTS idx_disputes_session ON disputes(session_id, status);
CREATE INDEX IF NOT EXISTS idx_fallback_session_roll ON fallback_challenges(session_id, roll, status, expires_at);
```

**Impact:** `CREATE INDEX IF NOT EXISTS` is safe to add to `createSchema()` — idempotent, no migration needed.

**Status:** Add before scaling beyond demo. Safe to add now, no downside.

> **✅ DECISION (confirmed):** Add all four indexes now. Zero risk, idempotent. See Decision Log §11, D-004.

---

### OQ-006 — `known_devices` grows without bound

**Triggered by:** Every successful scan upserts a row. After a semester of sessions, this table has tens of thousands of rows with no cleanup.

**Options:**
- A) Add a `DELETE FROM known_devices WHERE last_seen < (unixepoch() - 90*86400)` cleanup that runs on startup or periodically.
- B) Add a `session_count` column and only flag devices with >1 roll AND session_count > 1 (reduces false positives from semester breaks where a student changes phone).
- C) Scope `known_devices` to the current academic term by adding a `term_id` or `created_term` column.

**Status:** OQ for now. Fine at demo scale (12 students, handful of sessions).

> **NOTED (from §9 N-009):** Silicon's approach makes this table redundant at integration time — `attendance.device_hash` inline + index covers the same query. Keep for demo; drop on integration.

---

### OQ-007 — Teacher identity not verified against Silicon Induction App

**Triggered by:** In the demo, any user with `role='teacher'` can start sessions. In production, the teacher's identity should be verified against the Silicon Induction App's staff directory. No `employee_id` or `silicon_id` column currently exists.

**Proposed addition to `users`:**
```sql
ALTER TABLE users ADD COLUMN external_id TEXT;  -- Silicon Induction App's staff/student ID
ALTER TABLE users ADD COLUMN verified INTEGER DEFAULT 0; -- 1 = identity confirmed
```

**Status:** Needed before production integration. Not relevant for demo.

> **✅ CLOSED (by §9 N-003):** Silicon's answer is `users.program_id FK→programs(id)` and a `user_profiles` table, not an `external_id` column. For the demo bridge key, `sic_number` on `users` is the confirmed approach. See D-001.

---

### OQ-008 — Sessions have no `subject_code` separate from `class_name`

**Triggered by:** `class_name` is free text (e.g. "CS-301") and `subject` is also free text (e.g. "Data Structures"). Neither maps to a formal curriculum code in Silicon Induction App. When attendance data is exported to ERP, there's no reliable foreign key to the course record.

**Proposed:** Add `course_code TEXT` to `sessions`. Optional for demo, mandatory for ERP integration.

**Status:** Add when Silicon Induction App API schema is finalised.

> **✅ CLOSED (by §9 N-004):** Silicon uses `attendx_sessions.label` (free-form) and `event_id` for event linking. No `course_code` column in v3.7. The ERP bridge will use `sic_number` (D-001), not a course code FK.

---

## 7. Rejected Ideas (with reasons)

| Idea | Rejected because |
|------|-----------------|
| Store raw IP address in `scan_log` | PII. We store an HMAC hash instead (`ip_hash`). Irrecoverable by design. |
| FK from `attendance.roll` to `users.roll` | Teachers need to override attendance for rolls not in the demo seed. Would require creating a ghost user record first. |
| FK from `scan_log.session_id` to `sessions.id` | Audit data must survive admin resets. `DELETE FROM sessions` would cascade-delete all scan history. |
| Hard-block on cross-session device conflict | Too many false positives. A student may use a different browser, incognito mode, or a new phone legitimately. Cross-session data is a soft anomaly signal, not a gate. |
| Store nonces in the database | Nonces are short-lived (≤15s), high-write, and must be deleted atomically. DB writes are debounced 200ms — a nonce could outlive its window before the delete is flushed. In-memory Map is the right structure; `SIGTERM` handler clears them. |
| `dispute_window = 0` skips to `'closed'` directly, never sets `'dispute'` status | Implemented — `closeSession()` skips the `dispute` status phase entirely when `disputeWindow = 0`. The `session_closed` SSE is still emitted so the teacher UI updates correctly. |
| Separate `teachers` and `students` tables | Single `users` table with a `role` column is simpler for the demo. Splitting tables adds JOIN complexity for no benefit at this scale. |
| Storing QR tokens in the DB | QR tokens and nonces are ephemeral in-memory structures. The DB would have to handle hundreds of writes per minute just for nonce lifecycle. No benefit over the in-memory Map approach. |

---

## 8. How to Apply a Migration

All schema changes must follow this procedure. **Never apply ad-hoc SQL directly to the production `.db` file.**

### Step 1 — Write the migration in `db.js`

Add the migration at the bottom of `createSchema()`, after all `CREATE TABLE IF NOT EXISTS` statements. Make it idempotent:

```javascript
// Example: adding a nullable column
const sessionCols = all('PRAGMA table_info(sessions)').map(c => c.name);
if (!sessionCols.includes('course_code')) {
  db.run('ALTER TABLE sessions ADD COLUMN course_code TEXT');
}

// Example: adding an index
db.run('CREATE INDEX IF NOT EXISTS idx_scan_log_session_roll ON scan_log(session_id, roll, logged_at)');
```

For **nullable columns** (`ADD COLUMN <name> TEXT` or `ADD COLUMN <name> INTEGER`): safe, no table recreation needed.

For **non-nullable columns without a default**: SQLite requires a default value or table recreation. Always add a `DEFAULT` or make it nullable.

For **changing a CHECK constraint or adding a NOT NULL column without default**: table recreation is required. Use a transaction:

```javascript
db.run('BEGIN');
try {
  db.run('CREATE TABLE scan_log_v2 (... new schema ...)');
  db.run('INSERT INTO scan_log_v2 SELECT ..., "unknown" AS new_col FROM scan_log');
  db.run('DROP TABLE scan_log');
  db.run('ALTER TABLE scan_log_v2 RENAME TO scan_log');
  db.run('COMMIT');
} catch (e) {
  db.run('ROLLBACK');
  throw e;
}
```

### Step 2 — Add the migration to this file

Add a row to the [Migration History](#5-migration-history) table with the migration number, date, description, and method.

### Step 3 — Update the table definition in this file

Update the relevant section in §2 to reflect the new column/index/constraint.

### Step 4 — Update the Statement Index if needed

If a new `stmts` entry was added or an existing one was changed, update §4.

### Step 5 — Update Open Questions if relevant

If the migration closes an open question, mark it resolved. If it creates new ones, add them to §6.

### Step 6 — Test on a copy of the DB file

```bash
cp attendx.db attendx.db.bak
node server.js   # runs createSchema() which applies migrations
# verify the DB looks right, then delete the backup
```

---

## 9. SiliconInduction v3.7 Schema Comparison Notes

> Compared against: **SiliconInduction DB Schema v3.7** (PostgreSQL 16-alpine, Drizzle ORM, 25 tables, 22 ENUMs, 45 indexes).
> Added after receiving the main app's estimated schema. These notes record what the demo schema needs to reconcile with when AttendX is integrated into the Silicon Induction App.
>
> **Read this as:** things to fix, things to decide, things to keep. Not a migration plan — a decision log.

---

### N-001 — Table name mapping

The demo and Silicon use different names for the same concepts. This is the ground-truth translation table:

| Demo table | Silicon equivalent | Relationship |
|---|---|---|
| `sessions` | `attendx_sessions` | Same concept, heavily modified columns |
| `attendance` | `attendance` | Same table name, but Silicon's is shared with legacy event check-in |
| `disputes` | `attendx_disputes` | Same concept, Silicon adds more columns |
| `scan_log` | `attendx_nonce_log` | **Different purpose** — see N-006 |
| `fallback_challenges` | *(none)* | Demo has a full table; Silicon only has an ENUM value — see N-008 |
| `known_devices` | *(none)* | Demo has a dedicated table; Silicon uses inline `device_hash` — see N-009 |
| *(none)* | `attendx_overrides` | Demo embeds overrides inside `attendance.override_reason`; Silicon has a separate immutable audit table |
| *(none)* | `session_feedback` | Entirely missing from demo — see N-011 |

---

### N-002 — Primary key conflict: INTEGER vs UUID everywhere

**Demo:** All PKs are `INTEGER AUTOINCREMENT`. Students are identified by `roll INTEGER` throughout every table.

**Silicon:** All PKs are UUIDs. `gen_random_uuid()` for AttendX tables; `gen_uuidv7()` for core identity tables. Students are identified by `users.id UUID`. There is no `roll` column in Silicon's `users` table.

**Impact on every table:**
- Demo `attendance.roll` → Silicon `attendance.user_id UUID FK→users(id)`
- Demo `disputes.roll` → Silicon `attendx_disputes.student_id UUID FK→users(id)`
- Demo `scan_log.roll` → Silicon `attendx_nonce_log` doesn't store a student identifier per row at all
- Demo `known_devices.roll` → Silicon: no equivalent table

**What this means for integration:** The demo's `roll INTEGER` is a display identifier (e.g. "Roll #3"). Silicon's identity is UUID-first. If roll numbers matter to faculty (for ERP export), they need to live in `user_profiles` as a display field, not as the join key.

**Status:** Architectural difference. No migration path — a fresh integration would use UUIDs from day one.

---

### N-003 — `users` table column diffs

| Column | Demo | Silicon v3.7 | Action needed |
|---|---|---|---|
| PK | `id INTEGER` | `id UUID` (gen_uuidv7) | Rearchitect on integration |
| `role` | `TEXT CHECK('teacher','student')` | `user_role ENUM ('admin','faculty','student','volunteer')` | `'teacher'` → `'faculty'` rename |
| `roll` | `INTEGER` (student ID) | **Does not exist** | Move to `user_profiles` as display field if needed |
| `department` | `TEXT DEFAULT 'CS'` | **Does not exist** | Replaced by `program_id UUID FK→programs(id)` |
| `name` | `TEXT NOT NULL` | **Does not exist** | Moved to `user_profiles.display_name` |
| `password_hash` | bcrypt 10 rounds | Argon2id | Hash algorithm change needed on integration |
| `is_active` | **Does not exist** | `BOOLEAN NOT NULL DEFAULT TRUE` | Add for soft-delete support |
| `updated_at` | **Does not exist** | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | Add with trigger |
| `username` format | Unconstrained text | 4–30 chars, alphanumeric + underscore only | Add constraint |

**Resolved by this diff:** OQ-007 (external identity column). Silicon's answer is `users.program_id FK→programs(id)` and a separate `user_profiles` table, not an `external_id` column.

---

### N-004 — `sessions` → `attendx_sessions` column diffs

| Concept | Demo | Silicon v3.7 | Notes |
|---|---|---|---|
| Session label | `class_name TEXT` + `subject TEXT` (two columns) | `label VARCHAR` (one column, e.g. "CS301 - Section H") | Demo separates class code and subject; Silicon combines into a single human label |
| Session type | *(implicit — always class mode)* | `mode session_mode ENUM ('class','event')` | Silicon supports event-mode sessions linked to `events` table |
| Window duration | `window_duration INTEGER` **seconds** | `window_minutes SMALLINT` **minutes** | Unit difference — easy to miss, causes silent bugs |
| QR refresh | `refresh_rate INTEGER` **seconds** | `qr_refresh_secs SMALLINT` **seconds** | Same unit, different column name |
| Dispute window | `dispute_window INTEGER` seconds (configurable per-session) | `dispute_deadline GENERATED ALWAYS AS (ended_at + INTERVAL '5 minutes')` — **fixed 5 minutes, not configurable** | Silicon removed configurability; demo allows 30–900s. Decision: does the institute want configurable dispute windows? |
| Session state | `status TEXT CHECK('active','dispute','closed')` | **No status column.** State is derived: `ended_at IS NULL` = active; `ended_at IS NOT NULL AND is_finalised=FALSE AND NOW() <= dispute_deadline` = dispute; `is_finalised=TRUE` = closed | Silicon's stateless approach is more robust but requires computed state on every query |
| Teacher FK | `teacher_id INTEGER FK→users(id)` | `faculty_id UUID FK→users(id) ON DELETE RESTRICT` | Column rename, type change, ON DELETE policy change |
| Session ID | `TEXT` with `'SES_'` prefix | `UUID` (gen_random_uuid()) | Format change |
| Undo window | *(does not exist)* | `undo_deadline TIMESTAMPTZ GENERATED` (started_at + 30s) | Backend must NOT pass this — it's GENERATED |
| Flush lifecycle | *(does not exist)* | `flush_status ENUM (active→report_generated→flushed)`, `flush_scheduled_at`, `flushed_at` | Day 0→Day 7→Day 14 cleanup lifecycle |
| `updated_at` | *(does not exist)* | `TIMESTAMPTZ NOT NULL` with trigger | Auto-updated by `trg_attendx_session_updated` |
| Linked event | *(does not exist)* | `event_id UUID FK→events SET NULL` | NULL = class mode; non-NULL = event mode |

**Closes:** OQ-008 (course_code). Silicon's answer is `attendx_sessions.label` (free-form) and `attendx_sessions.event_id` for event linking. No formal `course_code` column exists in v3.7.

---

### N-005 — `attendance` column diffs

Silicon's `attendance` table is shared between legacy event check-in and AttendX QR sessions. The demo's `attendance` is AttendX-only.

| Column | Demo | Silicon v3.7 | Notes |
|---|---|---|---|
| PK | `id INTEGER` | `id UUID` (gen_uuidv7) surrogate PK | Old composite PK (event_id, user_id) caused bugs — replaced with surrogate |
| Student identifier | `roll INTEGER` (denormalised) | `user_id UUID FK→users(id) CASCADE` | Proper FK; no roll number stored |
| Student name | `student_name TEXT` (denormalised) | **Does not exist** | Join to `user_profiles.display_name` at query time |
| `method` values | `'qr_scan','override','dispute_approved'` | `'qr_scan','manual_override','dispute_approved','pwa_fallback','fallback_approved'` | `'override'` → `'manual_override'`; two new values |
| `override_reason` | `TEXT` (also holds fallback codes as `'fallback_code:XXXXXX'`) | `VARCHAR` (reason only); `is_override BOOLEAN` as separate flag | Silicon separates the flag from the reason; full override detail in `attendx_overrides` table |
| Device tracking | *(stored in `scan_log.ip_hash` / `known_devices`)* | `device_hash VARCHAR` inline on attendance row | SHA-256 of `{android_id or identifierForVendor}:{app_install_uuid}` — see N-010 |
| Feedback gate | *(does not exist)* | `session_feedback_id UUID FK→session_feedback ON DELETE RESTRICT` | NULL for pre-v3.4 rows; non-NULL required for all new AttendX scans |
| Legacy check-in | *(does not exist)* | `checkin_method checkin_method ENUM ('qr','manual','self')` | LEGACY column — do not remove; for pre-AttendX event records |
| `session_id` | `TEXT FK→sessions(id) NOT NULL` | `UUID FK→attendx_sessions(id) SET NULL` | NULL = legacy record; set to session UUID for AttendX records |
| Unique constraint | `UNIQUE(session_id, roll)` | `uq_attendance_session_user` UNIQUE(session_id, user_id) WHERE session_id IS NOT NULL (partial) | Plus a separate legacy partial unique for pre-AttendX rows |

**Closes:** OQ-001 (fallback_approved as distinct method). Silicon's v3.7 answer is `attend_method ENUM` with `'fallback_approved'` added. The demo's `method='override'` with `override_reason='fallback_code:XXXXXX'` pattern is the wrong approach — confirmed.

---

### N-006 — `scan_log` vs `attendx_nonce_log` — fundamentally different tables

These are not equivalent tables. They serve different purposes.

**Demo `scan_log`:** Append-only log of **every scan attempt** — success and failure. Stores result codes (`hmac_invalid`, `qr_expired`, `device_conflict`, etc.), `qr_gen`, `response_ms`. Used for failure rate analysis and as the gate for fallback code eligibility (requires ≥3 recent failures).

**Silicon `attendx_nonce_log`:** Logs only **consumed nonces** (successful scans). Stores the nonce string and `device_hash`. Cleaned up after 30 days. Used for deduplication and the 30-day cleanup job, not for failure analytics.

**Silicon has no equivalent of the demo's failure audit log.** Silicon's five-check pipeline runs in Redis — failures are handled in memory and never persisted to Postgres. The Silicon approach gives faster scans (<300ms) but means there is no DB-level failure history.

**What this means:**
- The demo's fallback code gate (`countFailedScansRecent` query on `scan_log`) has no Silicon equivalent. Silicon would need to track failure counts in Redis if a fallback gate is wanted.
- The demo's failure analysis report (breakdown by `hmac_invalid`, `qr_expired`, `device_conflict` etc.) cannot be replicated in Silicon from existing tables.
- If Silicon wants failure analytics, a separate failure log table would need to be added, or Redis counters exposed via an admin API.

---

### N-007 — `disputes` → `attendx_disputes` column diffs

| Column | Demo | Silicon v3.7 | Action |
|---|---|---|---|
| Student identifier | `roll INTEGER` (not a FK) | `student_id UUID FK→users(id) CASCADE` | Proper FK in Silicon; `UNIQUE(session_id, student_id)` enforced |
| Student reason | **Does not exist** | `reason VARCHAR NOT NULL` | Silicon requires student to write a reason when raising a dispute — **closes OQ-003 partially** |
| `resolved_by` | **Does not exist** | `UUID FK→users SET NULL` | Who acted — closes OQ-003 fully |
| `denial_reason` | **Does not exist** | `VARCHAR NULL` | Teacher can attach a note when denying — closes OQ-003 |
| `resolved_at` | **Does not exist** | `TIMESTAMPTZ NULL` | Closes OQ-003 (response time tracking) |
| `raised_at` | `INTEGER` epoch | `created_at TIMESTAMPTZ` | Type difference |
| `status` | `TEXT CHECK(...)` | `dispute_status ENUM` | Same values, Silicon uses proper ENUM |

**Closes:** OQ-003 (dispute reasons, resolved_at, teacher_note) — Silicon has all three. Demo needs all of these.

---

### N-008 — `fallback_challenges` table has no Silicon equivalent *(open decision)*

The demo's `fallback_challenges` table tracks the full lifecycle of a 6-digit fallback code: request → pending → approved/denied/expired. Silicon v3.7 added `'fallback_approved'` to the `attend_method` ENUM in v3.7, acknowledging that fallback attendance happens, but there is no table tracking the challenge itself.

**Silicon's implicit approach:** The fallback flow is handled at the API/app layer. The outcome (approved or denied) is recorded as `attendance.method = 'fallback_approved'` or simply not recorded if denied. The teacher's act of approval is captured in `attendx_overrides` (since fallback approval is teacher-initiated, `is_override=TRUE`).

**What the demo has that Silicon doesn't:**
- Code expiry (120-second window, server-side)
- Failure gate (≥3 scan failures required before code is issued — but Silicon has no scan_log to count against)
- Pending/approved/denied/expired lifecycle per code request
- Teacher sees a live list of pending fallback codes on the dashboard

**Decision needed:** If the institute wants a structured fallback code system in Silicon (not just a teacher typing a number), a `attendx_fallback_challenges` table would need to be added to the Silicon schema. If the teacher workflow is informal (student walks up, teacher marks override), the ENUM value is sufficient and no table is needed.

---

### N-009 — `known_devices` table has no Silicon equivalent

The demo has a dedicated `known_devices` table (`device_key, roll, first_seen, last_seen`) that tracks every (device, student) pair across all sessions. A device key appearing with more than one roll is flagged as a proxy attendance signal in the teacher's analytics report.

**Silicon's equivalent:** Inline `device_hash` on the `attendance` table. To find multi-student devices in Silicon:
```sql
SELECT device_hash, COUNT(DISTINCT user_id) AS roll_count
FROM attendance
WHERE session_id IS NOT NULL AND device_hash IS NOT NULL
GROUP BY device_hash
HAVING COUNT(DISTINCT user_id) > 1;
```
This query works but runs on the full `attendance` table. Silicon v3.7 added 2 anomaly-flag indexes in v3.7 to support this pattern.

**Conclusion:** The demo's `known_devices` table is redundant in Silicon — the same information is derivable from `attendance.device_hash`. When integrating, drop `known_devices` and use the inline query pattern instead. The two new v3.7 anomaly indexes make this efficient.

---

### N-010 — Device hash construction is fundamentally different *(critical for integration)*

This is the most important technical difference for the proxy-prevention mechanism.

| | Demo | Silicon v3.7 |
|---|---|---|
| **Platform** | Web app (browser) | Flutter native (Android/iOS) |
| **Device ID source** | Server-set `HttpOnly` cookie (`crypto.randomBytes(24)`) | `android_id` or `identifierForVendor` + `app_install_uuid` |
| **Stored hash** | HMAC-SHA256(`device_cookie_id` + `HMAC_SECRET`) truncated to 16 hex chars | SHA-256(`{android_id}:{app_install_uuid}`) — full 64 hex chars |
| **Wire hash** | Not applicable (cookie sent automatically) | HMAC-SHA256(`current_JWT`, `device_string`) — different from stored hash |
| **Who computes** | Server computes and sets the cookie | Client computes, sends wire value; server verifies HMAC, extracts SHA-256, stores SHA-256 only |
| **Cross-session stability** | Stable until cookie clears (incognito/browser switch loses it) | Stable across app reinstalls until android_id changes (factory reset level) |

**Why this matters:** Silicon's wire/store separation (v3.7 documentation fix) prevents cross-session device correlation from breaking silently. If the backend stored the wire value (JWT-bound), the same device would have a different hash per session because the JWT changes. The demo has no such separation — it always stores and uses the same cookie-derived key.

**On integration:** The web demo's cookie-based device binding cannot be used as-is in a native Flutter app. The Silicon approach is the correct target. The demo's mechanism is an acceptable interim for the web-only phase.

---

### N-011 — `session_feedback` table is entirely missing from demo *(required for integration)*

Silicon v3.7 (added in v3.4) requires students to submit a session rating (1–5 stars) **before** the QR scan is enabled. The frontend must collect feedback, POST it to the backend, receive a `session_feedback.id`, and include that ID in the scan request. If `session_feedback_id` is NULL at scan time for a non-legacy, non-override record, the backend returns HTTP 422.

**Demo has none of this.** The demo has no feedback mechanism whatsoever.

**Columns needed (matching Silicon):**

```sql
CREATE TABLE session_feedback (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id   UUID NOT NULL REFERENCES attendx_sessions(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating       SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment      TEXT CHECK (char_length(comment) <= 1000),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, user_id)
);
```

**What also needs to change in `attendance`:**
```sql
ALTER TABLE attendance ADD COLUMN session_feedback_id UUID REFERENCES session_feedback(id) ON DELETE RESTRICT;
```

**Frontend contract:** Feedback card shown → student submits → scan button unlocked. Manual overrides (teacher-initiated) are exempt.

**This is a feature, not just a schema change.** It requires:
1. New `session_feedback` table in `db.js`
2. New POST `/api/sessions/:id/feedback` endpoint in `server.js`
3. `attendance.session_feedback_id` column added
4. Scan route must verify `session_feedback_id` is provided and valid (non-legacy)
5. Student UI: feedback card shown before QR scanner is activated
6. Teacher UI: no change (overrides are exempt)

**Status → OQ-010 (new, see §6).**

> **✅ DECISION (confirmed):** Add `session_feedback` table to demo. Rating (1–5) + comment (optional). Pre-scan gate: student must submit before scan button unlocks. Manual overrides exempt. See Decision Log §11, D-007.

---

### N-012 — `attendx_overrides` — Silicon has a separate immutable audit table; demo does not

**Demo approach:** A teacher override stores `method='override'` and `override_reason TEXT` directly on the `attendance` row. There is no separate record of who performed the override.

**Silicon approach:** A separate `attendx_overrides` table stores every override as an immutable audit row with:
- `session_id`, `student_id`, `faculty_id` (who did it)
- `reason VARCHAR`
- `attendance_id FK→attendance(id) ON DELETE RESTRICT`
- All three FKs are `ON DELETE RESTRICT` — override records cannot be deleted

**Why Silicon's approach is better:** The `attendance` row only says *what* happened. The `attendx_overrides` row says *who did it* and *when* — and that record cannot be erased even if session or attendance data is cleaned up. The demo's approach conflates "what" and "who" in one row and has no protection against deletion.

**For the demo:** Adding `faculty_id` to the override log in `attendance` and a separate `overrides` audit table would close this gap. Low priority for the demo phase, required for production.

---

### N-013 — Session state machine: explicit `status` column vs derived state

**Demo:** `sessions.status TEXT` is explicitly set to `'active'`, `'dispute'`, or `'closed'` by the server. State transitions happen via `UPDATE sessions SET status = ?`.

**Silicon:** No `status` column on `attendx_sessions`. State is **derived** at query time:
- `ACTIVE`: `ended_at IS NULL`
- `DISPUTE`: `ended_at IS NOT NULL AND is_finalised = FALSE AND NOW() <= dispute_deadline`
- `CLOSED`: `is_finalised = TRUE`

`flush_status` (active → report_generated → flushed) is a **separate axis** that tracks data lifecycle independently of the session state machine.

**Demo OQ closed:** The demo's `status` column approach is simpler but less robust — it requires the server to correctly call `UPDATE sessions SET status='dispute'` and `status='closed'` at the right moments. If the process crashes between these calls, state is corrupted. Silicon's derived approach means state is always consistent with the timestamps, which are set atomically.

**For integration:** Remove the `status` column from `sessions`. Add `is_finalised BOOLEAN DEFAULT FALSE` and compute state from `ended_at` and `dispute_deadline`. The `closeSession()` function in `server.js` would set `ended_at = NOW()` instead of updating a status column.

---

### N-014 — v3.7 patch items that directly affect the demo

These are the changes in the latest Silicon patch that the demo should be aware of:

| v3.7 change | Demo impact |
|---|---|
| `attend_method` ENUM gains `'fallback_approved'` | Demo's `attendance.method` CHECK should add `'fallback_approved'`. Closes OQ-001. |
| `device_hash` wire vs store protocol documented | Demo uses a simpler single-hash approach (cookie-derived HMAC). No immediate action but documents the target when migrating to native. |
| Session state machine column mapping documented | Confirms that Silicon's stateless approach (N-013) is intentional, not an oversight. |
| 2 new anomaly-flag indexes | Equivalent of the demo's `known_devices` query — no action needed for demo, confirms N-009 approach is correct for Silicon. |

---

### Updated §6 entries triggered by this comparison

The following open questions are **now closed** by the Silicon v3.7 schema:

| OQ | Was | Now |
|---|---|---|
| OQ-001 | Should `fallback_approved` be a distinct `method` value? | **Closed: YES.** Silicon v3.7 adds it to `attend_method` ENUM. Demo should add `'fallback_approved'` to its `method` CHECK constraint. |
| OQ-003 | Should disputes have `student_reason`, `teacher_note`, `resolved_at`? | **Closed: YES, all three.** Silicon has `reason` (student), `denial_reason` (teacher), `resolved_by`, `resolved_at`. Demo is missing all four. |
| OQ-007 | Should `users` have an `external_id` column for Silicon integration? | **Closed: NO external_id.** Silicon's answer is `program_id UUID FK→programs(id)` and a `user_profiles` table. No single `external_id` column. |
| OQ-008 | Should sessions have a `course_code` column? | **Closed: NO formal course_code.** Silicon uses `attendx_sessions.label` (free-form) and `event_id` for event linking. |

The following open question is **updated** by this comparison:

| OQ | Update |
|---|---|
| OQ-002 | Enrollment table question confirmed. Silicon has `programs` table and `users.program_id FK`. The flat user list in the demo should eventually become program-scoped. Remains open — depends on Silicon Induction App sending program data. |
| OQ-006 | `known_devices` cleanup: Silicon's inline `device_hash` approach (N-009) makes the `known_devices` table redundant for integration. Keep it for the demo; drop it when integrating with Silicon. |

New open questions added by this comparison:

**OQ-010 — Feedback gate: session_feedback table needs to be added to demo**
Triggered by N-011. Silicon requires mandatory pre-scan feedback. If the demo is to test this feature for the main app, the `session_feedback` table, the `/api/sessions/:id/feedback` endpoint, and the student UI feedback card need to be added. See N-011 for full spec.

**OQ-011 — `attendx_overrides` separate audit table**
Triggered by N-012. Silicon has an immutable override audit table. The demo embeds override data in `attendance.override_reason`. Decision: add a separate `overrides` table to the demo to test this pattern before production.

> **✅ DECISION (confirmed):** Add `attendance_overrides` audit table to demo. Tests the Silicon pattern before production. See Decision Log §11, D-008.

**OQ-012 — Configurable dispute window vs Silicon's fixed 5-minute GENERATED column**
The demo allows `dispute_window` of 30–900 seconds, configurable per session. Silicon fixes it at 5 minutes via a GENERATED column. Decision: does the institute want configurable dispute windows, or is 5 minutes always right? This affects whether the demo's configurable approach should be carried forward or simplified to match Silicon.

> **✅ DECISION (confirmed):** Keep dynamic / configurable per session. The institute needs to vary the dispute window based on event type and context. The demo's existing approach is correct — do NOT align with Silicon's fixed 5-minute GENERATED column. Silicon schema should be updated to support a configurable `dispute_window_secs` column when integrating. See Decision Log §11, D-005.

**OQ-013 — Failure audit log: does Silicon need one?**
Triggered by N-006. The demo's `scan_log` captures every failed scan attempt with error codes. Silicon has no equivalent — failures are handled in Redis and never persisted. If the institute wants failure analytics (how often QRs expire, how many device conflicts, etc.), Silicon needs either a new table or Redis counters exposed via an admin API. Decision needed before production.

---

### OQ-020 — API response shape changes from Phases 3–5 *(documentation only)*

The following fields were added to existing API responses as part of the Phase 3–5 implementation. Documented here so the schema tracker stays current with the wire format.

**`POST /api/sessions/start` (teacher) — response body:**

| Field | Added | Type | Notes |
|-------|-------|------|-------|
| `sessionId` | pre-existing | string | Session identifier |
| `endsAt` | pre-existing | number | Unix epoch seconds |
| `disputeWindow` | pre-existing | number | Seconds of dispute phase |
| `warnThreshold` | Phase 3 (C-4) | number | Seconds-before-end for warn state. Echoed from request; default 10. |
| `feedbackEnabled` | Phase 5 (E-1) | number | `1` or `0`. Echoed from request; default `1`. |

**`GET /api/sessions/current/student` — response body:**

| Field | Added | Notes |
|-------|-------|-------|
| `session.warn_threshold` | Phase 3 (C-4) | Propagated from DB row to in-memory session object and into this response. Student countdown uses it for warn state threshold instead of hardcoded 15. |
| `session.feedback_enabled` | Phase 5 (E-1) | Propagated from DB row. Student `sync()` checks this flag before deciding whether to show the feedback card or go straight to scanner. |
| `openSessions[]` | Phase 1 (A-1, pre-existing) | Array of sessions in `dispute` status when student device has multiple open dispute windows. Used by the Phase 4 (D-1) multi-session picker. Each entry contains: `{ id, class_name, subject, teacherName, status }`. |
| `alreadyFeedback` | Phase 2 / D-007 (pre-existing) | Boolean. True if student already submitted feedback for this session. Controls whether feedback card or scanner is shown. Now conditionally checked against `feedback_enabled`. |

> **✅ DECISION (confirmed):** Failure data IS required for report generation. Approach: use **Valkey** (Silicon's in-memory store) to accumulate per-session failure counters during the live session, then flush a summary row to a lightweight `attendx_scan_summary` Postgres table on session close. Do NOT log every individual failure to Postgres (too high write volume). The summary (total attempts, per-result-code counts, avg response_ms) is sufficient for the teacher report. Demo keeps full `scan_log` (appropriate for SQLite scale). See Decision Log §11, D-006.

---

## 10. Mechanism Review Notes — Roles, Attendance Types, QR Visibility

> Added after a full walkthrough of the intended system mechanics. These notes record corrections, design decisions, open questions, and architecture plans that emerged from the discussion. Each note is self-contained so it can be acted on independently.

---

### M-001 — Role model: corrections and recommended design

**What was described:**
- Roles: Admin, Teacher (upgradeable to Club_Incharge), Student (upgradeable to Representative / Mentor)

**Correction — upgrades are role overlays, not role replacements.**

Silicon's `users.role` is a single ENUM (`admin`, `faculty`, `student`, `volunteer`). This is the *base identity* — it controls what API endpoints a user can access and never changes during normal app lifecycle. "Club_Incharge", "Representative", and "Mentor" are *responsibilities layered on top of the base role*, not separate identity states.

If you change the ENUM to include these values, you immediately have to answer: can a student who is also a Representative access faculty endpoints? Can a Club_Incharge change another user's attendance? The answer is almost always no — they keep their base permissions and gain a small set of specific new permissions. The right pattern is a separate assignment table, not ENUM expansion.

**Recommended design:**

```
role_assignments
  id              UUID PK
  user_id         UUID FK→users(id) ON DELETE CASCADE
  role_type       role_type ENUM  ← new ENUM separate from user_role
  scope_type      VARCHAR          ← 'club', 'program', 'cohort', 'global'
  scope_id        UUID  NULL       ← which club/program/cohort this applies to
  assigned_by     UUID FK→users(id) ON DELETE SET NULL
  assigned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
  expires_at      TIMESTAMPTZ NULL   ← NULL = permanent until manually removed
  UNIQUE (user_id, role_type, scope_id)
```

```sql
CREATE TYPE role_type AS ENUM (
  'club_incharge',    -- teacher managing a specific club
  'faculty_advisor',  -- teacher assigned to a cohort of 15 students (see M-002)
  'representative',   -- student rep for their cohort/program
  'mentor'            -- senior student mentoring a cohort
);
```

**How it works:**
- A teacher is `role=faculty` in `users`. They also have a `role_assignments` row with `role_type=club_incharge` and `scope_id=<club UUID>`. The auth middleware checks `role_assignments` only for club-specific operations.
- A student is `role=student`. They also have `role_type=representative` with `scope_id=<program UUID>`. They can post announcements scoped to their program but cannot touch attendance.
- A mentor has `role_type=mentor` with `scope_id=<cohort UUID>`. They can view their cohort's attendance report but cannot modify it.
- `expires_at` handles year-end role rotation without deleting records (audit trail preserved).

**Why not just add columns like `is_club_incharge BOOLEAN` to `users`?**  
Because the same teacher can be incharge of Club A this year and Club B next year, or incharge of two clubs simultaneously. A boolean flag can't express scope. A boolean flag also can't expire automatically.

**Status → OQ-014 (role_assignments table — design agreed, not yet implemented).**

---

### M-002 — Faculty Advisor relationship: needs its own table

**What was described:** Every year, one teacher is appointed as Faculty Advisor to a set of ~15 students. This relationship is important for the event attendance report — absent students should be grouped by their Faculty Advisor.

**Why this can't live in `users` or `programs`:**
- It's a many-to-one relationship (15 students → 1 faculty). Not a property of either individual.
- It changes every academic year. Historical assignments need to be preserved (a student's attendance from last year belongs to their Faculty Advisor from last year, not this year's).
- A faculty member can be advisor to multiple cohorts simultaneously (unlikely but possible at smaller institutes).

**Recommended table:**

```sql
CREATE TABLE faculty_advisor_assignments (
  id              UUID PRIMARY KEY DEFAULT gen_uuidv7(),
  faculty_id      UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  student_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  academic_year   SMALLINT NOT NULL,              -- e.g. 2024 for AY 2024-25
  program_id      UUID REFERENCES programs(id) ON DELETE SET NULL,
  assigned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at      TIMESTAMPTZ NULL,               -- NULL = currently active
  UNIQUE (student_id, academic_year)              -- one advisor per student per year
);

-- Indexes
CREATE INDEX idx_faa_faculty_year ON faculty_advisor_assignments(faculty_id, academic_year);
CREATE INDEX idx_faa_student ON faculty_advisor_assignments(student_id);
CREATE INDEX idx_faa_active ON faculty_advisor_assignments(academic_year) WHERE revoked_at IS NULL;
```

**Why `academic_year` is a SMALLINT, not a date range:**  
Academic years at Indian universities run August–July. A single integer (e.g. 2024 = AY 2024-25) is unambiguous, compact, and easy to query. Date ranges require range-overlap checks which are more complex and error-prone.

**Why `ON DELETE RESTRICT` on `faculty_id`:**  
A faculty account cannot be deleted while it has active advisor assignments. This is intentional — deleting a faculty account mid-year would orphan 15 students in the attendance report. The admin must first reassign the cohort, then delete the user.

**How it feeds into the attendance report:**  
When generating an event attendance report, the query joins `attendance` → `users` (students) → `faculty_advisor_assignments` (for the current academic year) → `users` (faculty). The report groups absent students by `faculty_id` with the faculty member's name. This is the key insight from your description — the report's primary organizational axis is the Faculty Advisor, not the program or section.

**Example report query shape:**
```sql
SELECT
  fa.faculty_id,
  u_faculty.display_name AS advisor_name,
  COUNT(*) FILTER (WHERE a.user_id IS NULL) AS absent_count,
  array_agg(u_student.display_name) FILTER (WHERE a.user_id IS NULL) AS absent_students
FROM faculty_advisor_assignments fa
JOIN users u_faculty ON u_faculty.id = fa.faculty_id
JOIN users u_student ON u_student.id = fa.student_id
LEFT JOIN attendance a ON a.user_id = fa.student_id AND a.session_id = :session_id
WHERE fa.academic_year = :year AND fa.revoked_at IS NULL
GROUP BY fa.faculty_id, u_faculty.display_name;
```

**Status → OQ-015 (`faculty_advisor_assignments` table — design agreed, needs implementation in both demo db.js and Silicon schema).**

---

### M-003 — Event attendance: mechanism and report requirements

**What the report needs to contain (from your description):**
1. Which students are absent
2. Which Faculty Advisor each absent student belongs to
3. For present students: which room they scanned from (if location data is captured)
4. All other scan metadata (time, method, device)

**Current gap — room/location at scan time:**  
The demo has no location data on the scan. Silicon's `attendx_sessions` has `event_id → events.location_id`, which gives the event's *planned* location. But for large events spread across multiple rooms (e.g. orientation split across three lecture halls), the session is in one room and different sessions cover different rooms. The `attendx_sessions.mode = 'event'` row already links to `events`, which links to `locations`. If each room runs a *separate* `attendx_session` (which is the correct model for multi-room events), then `attendance.session_id → attendx_sessions.id → events.location_id` gives you the room automatically.

**Recommended architecture for multi-room events:**
- One `events` row per event (e.g. "Welcome Day Morning")
- Multiple `attendx_sessions` rows, each with `event_id = <event UUID>` and each started by the teacher/monitor in that room
- Each session has its own QR rotation — students in Room A scan Session A's QR
- Report query: group attendance by `attendx_sessions.id`, join to `locations` via the session's event, then cross-join with `faculty_advisor_assignments` to get the Faculty Advisor grouping

**This means:** the existing Silicon schema already supports multi-room event attendance correctly via the `event_id` FK on `attendx_sessions`. No new columns needed for room tracking — the session itself IS the room identifier.

**What the report query needs (not yet in demo):**
- Faculty Advisor grouping (requires M-002 table)
- Location name per session (join exists, just not used in demo report)
- Present student room info (session → event → location chain)
- Absent student advisor grouping (M-002 query above)

**Status → OQ-016 (event attendance report query spec — design clear, needs implementation in teacher report route).**

---

### M-004 — Regular class attendance: architecture plan (not implementing now)

**What was described:** Regular class attendance is a different problem. Student lists change per class, per subject, per semester. You cannot manage it with a static seeded user list. The proposed approach is real-time extraction/scraping from the official campus website (ERP/portal).

**Fields to extract per class session:** total students, valid roll numbers, student names, SIC (Silicon Institute Code — student ID), subject name, room number, teacher name, time.

**Corrections and clarifications:**

1. **"Web scraping" vs "API integration" — terminology matters for architecture.** If the campus portal has a documented API (even internal), use that. If it genuinely requires HTML parsing of a portal page, that's web scraping — brittle, breaks on UI updates, legally grey. The right term to use in planning documents is "ERP data extraction" which covers both.

2. **Real-time extraction at scan time is high-risk.** If the campus portal is slow or down, the attendance session cannot start. The safer architecture is a **cached sync** — pull enrollment data into Silicon's own DB ahead of time (e.g. on schedule at semester start + on-demand refresh), not at the moment a teacher opens the scanner.

3. **The SIC / roll number question.** Your demo uses roll numbers as student identifiers. Silicon uses UUIDs. For class attendance, roll numbers from the ERP need to be mapped to Silicon user UUIDs. This requires a `sic_number VARCHAR` column on `user_profiles` (or `users`) that is populated during onboarding.

**Proposed architecture (plan only — not implementing):**

```
[Campus ERP / Portal]
        │
        │  (Scheduled ETL job OR on-demand admin trigger)
        ▼
[class_enrollment_cache table in Silicon DB]
  session_key TEXT     ← "{subject_code}:{teacher_sic}:{room}:{time_slot}"
  subject_name TEXT
  room_no TEXT
  teacher_sic VARCHAR  ← maps to users via user_profiles.sic_number
  time_slot TIMESTAMPTZ
  enrolled_rolls JSONB ← [{roll, name, sic}]
  synced_at TIMESTAMPTZ
  semester SMALLINT
  academic_year SMALLINT

[AttendX Session Start]
  teacher selects class from cached enrollment list
  system pre-populates expected_students from enrolled_rolls
  QR session starts with expected student list

[Attendance Report]
  absent = enrolled_rolls - attendance
  grouped by faculty_advisor_assignments
```

**Key decisions needed before implementing:**
- Does the campus portal have a documented API or is it scraping only?
- What is the sync frequency — every semester start, weekly, or on-demand per teacher?
- Who triggers the sync — admin only, or any faculty?
- What happens if a student is in the ERP but not yet in Silicon (new enrollment, late joiner)? Auto-create a provisional user account, or skip and flag?

**Status → OQ-017 (class attendance via ERP extraction — architecture planned, not implementing. Revisit when ERP access details are confirmed).**

---

### M-005 — QR visibility problem: three distinct sub-problems, different solutions

**What was described:** "If QR is not visible at long distance, a user with a specified role can share/show the QR for ease of use."

This conflates three separate problems. They have different causes and different solutions. Do not design one feature that tries to solve all three — each needs its own answer.

---

**Sub-problem A — Projection distance (lecture hall / auditorium)**

A QR code on a laptop screen is unreadable beyond 3–4 metres. In a 300-seat auditorium, 80% of students cannot scan.

**Solution: Full-screen projector mode.**  
A separate, minimal URL (`/session/:id/project`) serves a full-screen auto-refreshing QR optimised for projection:
- White background, maximum contrast, no UI chrome
- QR regenerates automatically via SSE (same rotation logic as teacher dashboard)
- Requires `role=faculty` or `role_type=representative` to open (prevents random students from projecting the QR from their own phone)
- No auth cookie sent by the projector browser — token passed as a read-only URL param that the server validates and issues a short-lived (session-duration) projection token for

This does NOT require any schema changes. It is a new route and a new HTML page. The QR data comes from the existing `attendx_sessions` SSE endpoint.

---

**Sub-problem B — Screen brightness / glare (outdoor or bright classroom)**

The QR is visible in distance but unreadable due to glare on the projector/screen, or the teacher's phone screen is too dim.

**Solution: Delegate display to a trusted second device.**  
A second device (another teacher's phone, or a Representative's phone) can be granted "display-only" access to the live QR for a session. This is different from Sub-problem A — it's a trusted person holding up their bright phone screen in the middle of a row.

**This does require a schema change** — a display delegation token per session:

```sql
-- Add to attendx_sessions or as a separate table:
CREATE TABLE session_display_grants (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id     UUID NOT NULL REFERENCES attendx_sessions(id) ON DELETE CASCADE,
  granted_to     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  granted_by     UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
  granted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at     TIMESTAMPTZ NULL,
  UNIQUE (session_id, granted_to)
);
```

The grantee (Representative or another teacher) opens the QR display URL. The server checks `session_display_grants`. They see the live rotating QR but cannot start/stop sessions, approve disputes, or see the attendance list. Read-only QR display, scoped to one session.

**Who can grant:** Faculty running the session only. Not admin, not students.  
**Who can receive:** Users with `role_type=representative` in the session's program, or other faculty. Not arbitrary students.

---

**Sub-problem C — Student distribution problem (a student relaying the QR to others)**

"Sharing the QR" to absent students via WhatsApp/screenshot. This is a proxy attendance attack, not a visibility problem. The existing nonce system already prevents screenshot replay. A shared live QR still only allows the device that scans it first to mark attendance — subsequent scans from other devices get `device_conflict`.

**Conclusion: Sub-problem C is already solved. Do not design any feature that "allows students to share the QR" — that is the attack vector, not a feature.**

**What to build:**
- Sub-problem A: `/session/:id/project` route — no schema changes, medium frontend effort
- Sub-problem B: `session_display_grants` table — small schema change, small backend + frontend effort
- Sub-problem C: nothing. Already handled.

**Status → OQ-018 (projector mode route — no schema needed, implement when events go multi-room). OQ-019 (session_display_grants table — schema design above, implement before large events).**

---

### M-006 — Consolidated new open questions from this discussion

These are added to the existing OQ list (continuing from OQ-013):

**OQ-014 — `role_assignments` table for overlay roles**
Design agreed (see M-001). New ENUM `role_type` with values `club_incharge`, `faculty_advisor`, `representative`, `mentor`. Scoped assignments with expiry. Needs to be added to both the demo `db.js` and the Silicon schema before role-based features (club management, QR display delegation) are built.

> **SCOPED (confirmed):** For the current phase, Representative only needs QR display permission (granted per-session by host). Full `role_assignments` table deferred — `session_display_grants` (D-009) handles the immediate need. `role_assignments` remains in roadmap for club management and mentor features.

**OQ-015 — `faculty_advisor_assignments` table**
Design agreed (see M-002). `UNIQUE(student_id, academic_year)` constraint ensures one advisor per student per year. `ON DELETE RESTRICT` on `faculty_id` prevents accidental faculty deletion mid-year. Needed before the event attendance report can group absent students by their advisor. **High priority — required for the report feature you described.**

> **✅ DECISION (confirmed):** Implement in Phase 1. Design in M-002 is final. See Decision Log §11, D-010.

**OQ-016 — Event attendance report query spec**
Multi-room event model is clear (one `attendx_session` per room, all linked to one `events` row). Report query needs `faculty_advisor_assignments` join. No schema changes needed beyond OQ-015 — this is an implementation task for the report route in `server.js` and the teacher report UI.

**OQ-017 — Regular class attendance via ERP extraction**
Architecture planned (see M-004). Not implementing. Revisit when: (a) ERP API access is confirmed or scraping approach is accepted, (b) `user_profiles.sic_number` column is added for roll→UUID mapping, (c) decision on sync frequency and provisional account creation is made.

> **✅ DECISION (confirmed):** Use HTML scraping for now. API access to be discussed with institute administration separately. Architecture plan in M-004 stands. `sic_number` column (D-001) is the prerequisite bridge key. ERP discussion with institute is a blocker before implementation. See Decision Log §11, D-011.

**OQ-018 — Projector mode route (`/session/:id/project`)**
No schema changes needed. New HTML page + route in `server.js`. Auth via short-lived read-only projection token derived from session. Implement before the first large multi-room event.

> **CONFIRMED for Phase 3.** No schema changes needed. Route + HTML page only.

**OQ-019 — `session_display_grants` table for display delegation**
Schema design in M-005 Sub-problem B. Small table, clean FK structure. Implement alongside OQ-018. Required before Representatives or co-teachers can hold up a second phone as a display device.

> **✅ DECISION (confirmed):** Implement in Phase 3. Both co-teachers and Representatives (any user the host grants) can receive a display grant for a specific session. Display-only — no attendance controls. See Decision Log §11, D-009.

---

### M-007 — Sequence for resolving issues in priority order

Based on everything above, this is the recommended sequence:

```
Phase 1 — Foundation (do before any new features)
  ├── OQ-001 closed: add 'fallback_approved' to attendance.method CHECK in demo
  ├── OQ-003 closed: add reason, denial_reason, resolved_by, resolved_at to disputes table
  ├── OQ-014: role_assignments table (needed by everything else)
  └── OQ-015: faculty_advisor_assignments table (needed for report)

Phase 2 — Event attendance report (the primary use case described)
  ├── OQ-016: implement Faculty Advisor grouping in report route
  ├── OQ-010: session_feedback table (mandatory pre-scan feedback gate)
  └── OQ-011: attendx_overrides audit table

Phase 3 — QR access improvements
  ├── OQ-018: projector mode route
  └── OQ-019: session_display_grants table

Phase 4 — Architecture planning (no code yet)
  └── OQ-017: class attendance ERP extraction architecture doc

Phase 5 — Silicon integration (after demo proves the features work)
  ├── N-002: UUID migration
  ├── N-003: users column alignment
  ├── N-004: sessions column alignment
  ├── N-013: stateless session state machine
  └── N-010: device hash wire/store protocol
```

---

*Mechanism review added. New OQs: OQ-014 through OQ-019. OQ-001, OQ-003, OQ-007, OQ-008 closed by Silicon v3.7 comparison (§9).*

---

## 11. Decision Log — Confirmed Decisions

> These decisions emerged from the mechanism walkthrough and OQ review session. Each entry records what was decided, why, what it changes in the schema, and what it unblocks. Ordered by implementation priority (Phase 1 first).

---

### Implementation Status — AttendX Phase 1–6

| Series | Items | Status | Phase completed |
|--------|-------|--------|-----------------|
| A-series (bug fixes) | A-1 multi-session, A-2 duplicate polling, A-3 timer metadata, A-4 reset guard, A-5 teacherName on scan | ✅ Implemented | Phase 1 |
| B-series (backend features) | B-2 PDF report (`/api/sessions/:id/report.pdf`), B-3 device conflicts endpoint | ✅ Implemented | Phase 2 |
| C-series (design system) | C-2 Manrope + JetBrains Mono fonts, C-3 `ax-*` CSS namespace + compat aliases, C-4 `warn_threshold` per-session | ✅ Implemented | Phase 3 |
| D-series (UI/UX) | D-1 multi-session picker (bottom sheet / side panel), D-2 four-mode scan button (`ready`/`scanning`/`closed`/`blocked`), D-3+D-4 motion tokens + `ax-enter` stagger + `ax-timer--warn` pulse, D-5 focus-visible ring + 44px touch targets + aria-labels | ✅ Implemented | Phase 4 |
| E-series (Phase 1 adjustments) | E-1 `feedback_enabled` per-session toggle — teacher checkbox, DB column, backend gate, student `sync()` condition | ✅ Implemented | Phase 5 |

**All phases complete.** Next work would be Phase 1 of the Silicon integration sequence (D-001 through D-004 column migrations listed below).

---

### D-001 — SIC number as the ERP bridge key

**Decision:** Add `sic_number TEXT UNIQUE` to `users`. This is the Silicon Institute Code — the student/faculty identifier used in the campus ERP/portal. It is the bridge between Silicon Induction App UUIDs and the ERP's roll/employee records.

**Why SIC, not roll number:**
Roll numbers are display identifiers — they are not unique across years or programs (Roll #3 in CS-2023 is a different person from Roll #3 in EC-2024). SIC is the institute's own persistent unique identifier for a person. It is what the ERP scraper will match against when importing class enrollment data (OQ-017).

**Schema change:**
```sql
-- users table — two new columns
ALTER TABLE users ADD COLUMN sic_number TEXT;
ALTER TABLE users ADD COLUMN is_active  INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_sic ON users(sic_number) WHERE sic_number IS NOT NULL;
```
`sic_number` is nullable — demo seed users won't have one. The unique partial index allows NULLs (multiple rows can have NULL) while enforcing uniqueness for non-NULL values.

`is_active` replaces the pattern of deleting user accounts — soft-delete instead. A deactivated user cannot log in but their historical attendance records remain intact.

**Unblocks:** OQ-017 (ERP scraping — roll→SIC→UUID mapping), Silicon integration (N-003).

**Migration safety:** `ALTER TABLE ADD COLUMN` with nullable — no table recreation needed.

---

### D-002 — `fallback_approved` as distinct method value in `attendance`

**Decision:** Add `'fallback_approved'` to the `attendance.method` CHECK constraint.

**Why:** A fallback-approved attendance (teacher accepted a student's 6-digit code after ≥3 scan failures) is semantically different from a teacher manual override. The export string, the report breakdown, and the audit trail all benefit from the distinction. Silicon v3.7 confirmed this is the correct approach.

**Schema change:** Requires table recreation (SQLite cannot `ALTER TABLE` to modify a CHECK constraint). Must use transactional CREATE→INSERT→DROP→RENAME pattern.

```sql
-- New attendance table definition (method CHECK updated):
CHECK(method IN ('qr_scan','override','dispute_approved','fallback_approved'))
```

**Also:** The `override_reason` column for `fallback_approved` rows will store the 6-digit code used (for audit), but is no longer abusing the `'fallback_code:XXXXXX'` prefix format — the `method` value itself identifies the row type.

**Unblocks:** Report accuracy, ERP export clarity, Silicon alignment.

**Migration:** Transactional. See §8 for the pattern.

---

### D-003 — Dispute fields: student reason, teacher note, denial reason, resolved_at

**Decision:** Add four columns to `disputes`:

```sql
ALTER TABLE disputes ADD COLUMN student_reason TEXT;    -- why student couldn't scan
ALTER TABLE disputes ADD COLUMN teacher_note   TEXT;    -- teacher's note on resolution
ALTER TABLE disputes ADD COLUMN denial_reason  TEXT;    -- specific reason if denied
ALTER TABLE disputes ADD COLUMN resolved_at    INTEGER; -- epoch seconds of resolution
```

**Why four, not three:** Silicon's `attendx_disputes` has both a general `teacher_note` and a specific `denial_reason`. The distinction matters: `teacher_note` can be set on approval ("student confirmed present by three classmates") as well as denial. `denial_reason` is denial-specific ("student arrived 20 minutes after session ended"). Having both means the approval path also gets a note, not just the denial path.

**UI changes needed:**
- Student dispute form: add optional text field "Why couldn't you scan?" → `student_reason`
- Teacher dashboard dispute row: show `student_reason` when reviewing; text field for `teacher_note`; on denial specifically, prompt for `denial_reason`
- `resolved_at` set by server at the moment `updateDispute.run()` is called

**Migration safety:** All four are nullable `ALTER TABLE ADD COLUMN` — no table recreation.

---

### D-004 — Add indexes to hot query paths

**Decision:** Add four indexes to `db.js` `createSchema()`:

```sql
CREATE INDEX IF NOT EXISTS idx_scan_log_session_roll   ON scan_log(session_id, roll, logged_at);
CREATE INDEX IF NOT EXISTS idx_attendance_session       ON attendance(session_id);
CREATE INDEX IF NOT EXISTS idx_disputes_session         ON disputes(session_id, status);
CREATE INDEX IF NOT EXISTS idx_fallback_session_roll    ON fallback_challenges(session_id, roll, status, expires_at);
```

**Why each one:**
- `idx_scan_log_session_roll` — `countFailedScansRecent` query (fallback gate) and report generation both filter on this composite. Without it, every fallback request does a full `scan_log` table scan.
- `idx_attendance_session` — `getAttendance` and `isPresent` filter on `session_id`. Covered by the existing UNIQUE constraint but an explicit index makes the query planner's job unambiguous.
- `idx_disputes_session` — `getDisputes` filters on `session_id + status`. Teacher dashboard dispute list.
- `idx_fallback_session_roll` — `getActiveFallbackByRoll` filters on all four columns. Most selective on `(session_id, roll, status)`.

**Migration safety:** `CREATE INDEX IF NOT EXISTS` is idempotent. No table changes. Add directly to `createSchema()`.

---

### D-005 — Configurable dispute window: keep dynamic, don't align with Silicon's fixed 5 minutes

**Decision:** The demo's existing `dispute_window INTEGER` per-session column is correct and intentional. Do NOT replace it with Silicon's `GENERATED ALWAYS AS (ended_at + INTERVAL '5 minutes')` approach.

**Rationale:** Different events require different dispute windows. A 300-person orientation event with students filing in from multiple buildings needs 10–15 minutes. A regular 40-person class session with good connectivity is fine with 2 minutes. A system-test session might want 0 (no disputes). A fixed 5-minute generated column cannot express this.

**Implication for Silicon integration:** When AttendX is integrated into the main app, the Silicon schema should be updated to add a configurable `dispute_window_secs SMALLINT NOT NULL DEFAULT 300` column to `attendx_sessions`, replacing (or supplementing) the GENERATED `dispute_deadline` column. This is a schema change request for the Silicon team.

**No change needed in demo** — already implemented correctly.

---

### D-006 — Failure audit log: Valkey counters → `attendx_scan_summary` table in Silicon; full `scan_log` in demo

**Decision (split by layer):**

**Demo (SQLite):** Keep the full `scan_log` table as-is. At demo scale (12 students, handful of sessions), logging every individual failure to SQLite is fast and provides rich data for testing and report development.

**Silicon (PostgreSQL + Valkey):** Do NOT log every individual scan failure to Postgres — at 300 students with 10s QR rotation and retry attempts, that's thousands of rows per session and a write bottleneck. Instead:

1. During a live session, Valkey accumulates per-result-code counters: `HINCRBY attendx:session:{id}:failures qr_expired 1`, `HINCRBY ... device_conflict 1`, etc. Also accumulate `total_attempts`, `success_count`, `sum_response_ms`.
2. On `closeSession()`, flush the Valkey hash to a single `attendx_scan_summary` Postgres row:

```sql
CREATE TABLE attendx_scan_summary (
  session_id         UUID PRIMARY KEY REFERENCES attendx_sessions(id) ON DELETE CASCADE,
  total_attempts     INTEGER NOT NULL DEFAULT 0,
  success_count      INTEGER NOT NULL DEFAULT 0,
  qr_expired         INTEGER NOT NULL DEFAULT 0,
  nonce_invalid      INTEGER NOT NULL DEFAULT 0,
  device_conflict    INTEGER NOT NULL DEFAULT 0,
  hmac_invalid       INTEGER NOT NULL DEFAULT 0,
  window_closed      INTEGER NOT NULL DEFAULT 0,
  network_timeout    INTEGER NOT NULL DEFAULT 0,
  other_failures     INTEGER NOT NULL DEFAULT 0,
  avg_response_ms    NUMERIC(8,2),
  flushed_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

One row per session. The teacher report reads from this table — same data, no per-row scan overhead. Valkey key is deleted after flush.

**Why this is better than a full failure log in Postgres:** The teacher report only needs aggregate counts, not individual failure events. Individual failures are ephemeral debugging data. If a specific incident needs investigation, the app-layer logs (structured logging to stdout, collected by the infrastructure) provide the individual events.

---

### D-007 — Pre-scan feedback gate: `session_feedback` table

**Decision:** Add `session_feedback` table. Rating (1–5 integer) + optional comment (max 500 chars). Student must submit feedback before the scan button is enabled. Teacher manual overrides are exempt from the gate.

**Schema:**
```sql
CREATE TABLE IF NOT EXISTS session_feedback (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id   TEXT    NOT NULL,
  roll         INTEGER NOT NULL,
  rating       INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  comment      TEXT    CHECK(length(comment) <= 500),
  submitted_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(session_id, roll)
);
```

**Flow:**
1. Student opens `/student` — `sync()` fetches session state
2. If `alreadyFeedback = false` AND session is active → show feedback card first (star rating + optional comment)
3. Student submits → `POST /api/sessions/:id/feedback` → server validates, inserts, returns `{ ok: true }`
4. Client receives ok → feedback card hides → scan button appears
5. Teacher dashboard: feedback summary visible in session info panel (avg rating, count)

**`/api/sessions/current/student` response needs one new field:** `alreadyFeedback: boolean`

**`attendance.session_feedback_id`:** For the demo, add a nullable `feedback_id INTEGER REFERENCES session_feedback(id)` to `attendance`. Matches Silicon's `session_feedback_id FK ON DELETE RESTRICT` pattern but kept nullable so existing attendance rows are unaffected.

```sql
ALTER TABLE attendance ADD COLUMN feedback_id INTEGER REFERENCES session_feedback(id);
```

**Unblocks:** Silicon alignment (N-011), testing the feedback UX before production.

---

### D-008 — Separate `attendance_overrides` audit table

**Decision:** Add `attendance_overrides` as an immutable append-only audit table. Every teacher override action (manual mark, fallback approval, dispute approval) gets a row. The `attendance` table row captures *what* happened; the `attendance_overrides` row captures *who did it, when, and why* — permanently.

**Schema:**
```sql
CREATE TABLE IF NOT EXISTS attendance_overrides (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id        TEXT    NOT NULL,
  roll              INTEGER NOT NULL,
  action            TEXT    NOT NULL
                    CHECK(action IN ('manual_override','fallback_approved','dispute_approved')),
  performed_by_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  performed_by_name TEXT    NOT NULL,          -- denormalised; user name at time of action
  reason            TEXT,
  attendance_id     INTEGER REFERENCES attendance(id) ON DELETE RESTRICT,
  performed_at      INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_overrides_session ON attendance_overrides(session_id);
```

**`ON DELETE RESTRICT` on both FKs:** An override record cannot be deleted while the user account or attendance record it references still exists. This makes the audit trail tamper-resistant — you cannot erase evidence of an override by deleting the teacher's account.

**What writes to this table:**
- Teacher manual override → `action='manual_override'`
- Teacher approves fallback code → `action='fallback_approved'`
- Teacher approves dispute → `action='dispute_approved'`

**The `attendance` table does NOT change its `method` column values** — `'override'` and `'dispute_approved'` stay. The override table is additive audit context, not a replacement.

---

### D-009 — `session_display_grants` table for QR display delegation

**Decision:** Add `session_display_grants` table. The session host (teacher) can grant any user (co-teacher or representative) display-only access to the live rotating QR for a specific session. Grantee sees the QR on their device but has no attendance controls.

**Schema:**
```sql
CREATE TABLE IF NOT EXISTS session_display_grants (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id   TEXT    NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  granted_to   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  granted_by   INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  granted_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  revoked_at   INTEGER,                        -- NULL = active; set by teacher to revoke
  UNIQUE(session_id, granted_to)
);
CREATE INDEX IF NOT EXISTS idx_display_grants_session ON session_display_grants(session_id);
```

**Access rules:**
- Only the session's teacher can grant or revoke
- Any user can be granted (co-teacher, representative, volunteer — role is not checked)
- A grantee opens `/session/:id/display` — server checks `session_display_grants` for a non-revoked row
- The display page shows the live rotating QR (full-screen, auto-refresh via SSE) and nothing else
- Grantee cannot start/stop session, view attendance list, approve disputes, or do anything else

**New route needed:** `GET /session/:id/display` — auth required (any role), checks display grant, serves full-screen QR page.

**New API:** `POST /api/sessions/:id/display-grants` (teacher only — grant a user), `DELETE /api/sessions/:id/display-grants/:userId` (teacher only — revoke).

**Relationship to OQ-014 (role_assignments):** A Representative doesn't need a role_assignments row to receive a display grant. The grant is per-session and explicit — the teacher decides in the moment. This keeps the immediate need simple without requiring the full role infrastructure.

---

### D-010 — `faculty_advisor_assignments` table

**Decision:** Implement as designed in M-002. Final schema:

```sql
CREATE TABLE IF NOT EXISTS faculty_advisor_assignments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  student_roll   INTEGER NOT NULL,             -- matches users.roll
  academic_year  INTEGER NOT NULL,             -- e.g. 2024 for AY 2024-25
  assigned_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  revoked_at     INTEGER,                      -- NULL = currently active
  UNIQUE(student_roll, academic_year)          -- one advisor per student per year
);
CREATE INDEX IF NOT EXISTS idx_faa_faculty_year  ON faculty_advisor_assignments(faculty_id, academic_year);
CREATE INDEX IF NOT EXISTS idx_faa_active        ON faculty_advisor_assignments(academic_year) WHERE revoked_at IS NULL;
```

**Note on `student_roll` vs `student_id`:** The demo uses roll numbers as student identifiers throughout. `faculty_advisor_assignments.student_roll` is consistent with this. When integrating with Silicon, this becomes `student_id UUID FK→users(id)`.

**`ON DELETE RESTRICT` on `faculty_id`:** A faculty account cannot be deleted while active advisor assignments exist. Admin must revoke assignments first. This prevents orphaning 15 students from the event attendance report.

**Seeding for demo:** The demo seed should create one `faculty_advisor_assignments` batch — assign `prof_sharma` as advisor to rolls 3–33 (the first 6 students) and `prof_gupta` to rolls 36–63 (the remaining 6) for `academic_year = 2024`. This gives the event attendance report something meaningful to group by.

**Unblocks:** OQ-016 (event attendance report by Faculty Advisor grouping).

---

### D-011 — ERP class attendance: HTML scraping, architecture only, not implementing

**Decision:** Use HTML scraping as the extraction method for now. API access to be discussed with institute administration after current demo phase is complete.

**What must be true before implementation can begin:**
1. `sic_number` column (D-001) must be populated for all users
2. A test scrape of the campus portal must confirm the field names and page structure
3. Institute administration must be consulted — scraping without permission has legal and policy risk even for internal tools
4. Decision on sync strategy: full re-sync at semester start, delta sync weekly, or on-demand per teacher

**Architecture plan remains in M-004.** No code to write in this phase.

**Prerequisite added to tracker:** Before any ERP work begins, confirm whether the campus portal has rate limiting, login session requirements, or CSRF tokens that would affect scraping reliability.

---

### Implementation Sequence (confirmed from M-007)

```
Phase 1 — Foundation  ← CURRENT PHASE
  ├── D-001: sic_number + is_active columns on users
  ├── D-002: fallback_approved in attendance.method (table recreation)
  ├── D-003: student_reason, teacher_note, denial_reason, resolved_at on disputes
  ├── D-004: four indexes
  ├── D-008: attendance_overrides table
  ├── D-010: faculty_advisor_assignments table + demo seed
  └── Update demo-data.js with faculty advisor seed rows

Phase 2 — Event report + Feedback gate
  ├── D-007: session_feedback table + feedback_id on attendance
  ├── D-007: POST /api/sessions/:id/feedback endpoint
  ├── D-007: student.html feedback card (pre-scan gate)
  ├── OQ-016: teacher report updated to group absent students by Faculty Advisor
  └── OQ-016: teacher report shows present student room (session→event chain)

Phase 3 — QR display
  ├── D-009: session_display_grants table
  ├── OQ-018: GET /session/:id/project (projector fullscreen, no auth needed beyond session token)
  ├── OQ-018: GET /session/:id/display (authenticated display for grantees)
  └── D-009: teacher dashboard grant/revoke UI

Phase 4 — Architecture doc
  └── D-011: ERP scraping architecture document (no code)

Phase 5 — Silicon integration
  └── N-series items from §9, using D-001 SIC bridge and confirmed decisions above
```


---

*Comparison added: SiliconInduction DB Schema v3.7 · 25 tables · 22 ENUMs · 45 indexes · PostgreSQL 16.*

---

*Last updated: Phase 6 — schema tracker updated to reflect Phase 1–6 implementation. Two new columns on `sessions` (`warn_threshold`, `feedback_enabled`), two new migrations (M-006, M-007), API response fields documented (OQ-020), and implementation status table added to §11.*
*Compared against: SiliconInduction DB Schema v3.7 (PostgreSQL 16, 25 tables, 22 ENUMs, 45 indexes).*
*Next review trigger: when D-001 through D-004 migrations are applied (Silicon integration Phase 1), or when ERP access discussion with institute concludes.*
