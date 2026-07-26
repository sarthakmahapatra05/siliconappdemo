# QnA Schema Tracker
## Silicon Induction App — v3.7 Integration Analysis

**Reference schema:** SiliconInduction_DB_Schema_v3_7_CLEAN.md  
**QnA demo version:** silicon-qna (Bun + Hono + SQLite)  
**Main app stack:** PostgreSQL 16 · Drizzle ORM · PgBouncer · Valkey 8 · Oracle Cloud ARM

---

## 1. Relevant Tables Extracted from Main Schema

The main schema has **25 tables**. The following are directly relevant to or touched by the QnA feature:

| Table | Group | Relevance to QnA |
|---|---|---|
| `users` | Identity & Auth | Question asker identity, answer author identity, role checks |
| `user_profiles` | Identity & Auth | `display_name` used as answer broadcast name |
| `events` | Induction Events | Questions are scoped to an event via `event_id` FK |
| `questions` | Induction Events | **Core QnA table** — the primary entity |
| `question_votes` | Induction Events | **Core QnA table** — upvote tracking |

All other tables (locations, attendx, clubs, modules, announcements, etc.) have no direct QnA relationship.

---

## 2. Main Schema — `questions` Table (v3.7)

```
questions
├── id              UUID        PK, NOT NULL, gen_uuidv7()
├── event_id        UUID        NOT NULL, FK→events(id) ON DELETE CASCADE
├── student_id      UUID        NULL,     FK→users(id)  ON DELETE SET NULL  ← v3.5 change
├── content         TEXT        NOT NULL, CHECK char_length BETWEEN 5 AND 500
├── status          q_status    NOT NULL, DEFAULT 'pending'  (pending→approved→answered|rejected)
├── upvote_count    INT         NOT NULL, DEFAULT 0, CHECK >= 0  ← Redis-first, synced 10s
├── is_anonymous    BOOLEAN     NOT NULL, DEFAULT FALSE
├── is_live_session BOOLEAN     NOT NULL, DEFAULT FALSE
├── answer          TEXT        NULL      ← written by faculty via PATCH
├── answered_by     UUID        NULL,     FK→users(id) ON DELETE SET NULL
├── answered_at     TIMESTAMPTZ NULL
└── created_at      TIMESTAMPTZ NOT NULL, DEFAULT NOW()
```

**Column-level privilege (v3.3 Patch #P2):**
```sql
REVOKE SELECT ON questions FROM app_role;
GRANT SELECT (id, event_id, content, status, upvote_count, is_anonymous,
              is_live_session, answer, answered_by, answered_at, created_at)
  ON questions TO app_role;
GRANT SELECT ON questions TO admin_role;  -- full access including student_id
```

---

## 3. Main Schema — `question_votes` Table (v3.7)

```
question_votes
├── question_id  UUID         PK + FK→questions(id) ON DELETE CASCADE
├── user_id      UUID         PK + FK→users(id)     ON DELETE CASCADE
└── created_at   TIMESTAMPTZ  NOT NULL, DEFAULT NOW()
```

Composite PK `(question_id, user_id)` enforces one vote per user per question at DB level.

---

## 4. Compare & Contrast: Demo vs Main Schema

### 4.1 `questions` table

| Aspect | Demo (SQLite) | Main (PostgreSQL v3.7) | Gap |
|---|---|---|---|
| **Primary key** | `TEXT` via `genId()` — custom prefix + UUID fragment | `UUID NOT NULL gen_uuidv7()` — time-ordered UUIDv7 | Medium — format differs; functionally equivalent but ordering semantics differ |
| **Scoping** | Global — questions have no `event_id` | `event_id UUID NOT NULL FK→events(id)` — every question belongs to an event | **Critical** — demo questions float freely; main app scopes Q&A to a live event session |
| **Anonymity field** | `anon_id TEXT NOT NULL` — a generated display token stored on the question row | `is_anonymous BOOLEAN NOT NULL DEFAULT FALSE` — a flag only; display name derived from `user_profiles.display_name` or rendered as 'Anonymous' | **Critical** — architecturally different. Demo stores an opaque token. Main app uses a boolean + column-level DB privilege on `student_id` |
| **`student_id` protection** | Frontend gating — `askedBy` excluded from API response for non-admins; no DB-level enforcement | PostgreSQL column-level `REVOKE/GRANT` — `app_role` literally cannot `SELECT student_id`; `admin_role` only | **Critical security gap** — demo anonymity is API-layer only; main app enforces at DB layer |
| **Answer structure** | Separate `answers` table — multiple answers per question, each by a named user | Single `answer TEXT` column + `answered_by UUID` + `answered_at` — one answer per question, written by faculty | **Architectural difference** — demo is a community Q&A (many answers). Main schema is a moderated Q&A (one official answer per question written by faculty) |
| **Question status** | No status field — all questions visible immediately | `q_status ENUM: pending → approved → answered | rejected` — moderation pipeline | **Critical** — demo has no moderation. Main app requires admin/faculty approval before a question is visible |
| **`is_live_session`** | Not present | `BOOLEAN NOT NULL DEFAULT FALSE` — mirrors `events.is_live_session` at submission time | Medium — main app distinguishes live-session Q&A from async Q&A |
| **Content length** | Server-side cap: 2000 chars; no DB CHECK | DB-level `CHECK char_length BETWEEN 5 AND 500` | Medium — demo allows 4× longer questions; main app enforces at DB level with a minimum too |
| **Upvote count** | Derived on read from `question_upvotes` table; no denormalised counter | `upvote_count INT` denormalised column — Redis-first, synced every 10s | Medium — demo recomputes on every read; main app uses Redis cache + periodic sync |
| **Deleted user handling** | `asked_by` stored in demo DB for admin lookup only; no cascade defined | v3.5: `ON DELETE SET NULL` — deleted student questions preserved with `student_id=NULL`; UI renders '[deleted user]' | Minor — demo has no account deletion flow to worry about for now |
| **Transport** | SSE (Server-Sent Events) | WebSocket — `events.is_live_session=TRUE` enables a WS endpoint | Medium — demo uses SSE intentionally; main app uses WebSocket for live Q&A |

---

### 4.2 `question_votes` / upvotes

| Aspect | Demo | Main | Gap |
|---|---|---|---|
| **Table name** | `question_upvotes` | `question_votes` | Trivial — rename on integration |
| **PK structure** | `PRIMARY KEY (question_id, user_id)` | `PRIMARY KEY (question_id, user_id)` | ✅ Identical |
| **Cascade** | `ON DELETE CASCADE` both FKs | `ON DELETE CASCADE` both FKs | ✅ Identical |
| **Vote direction** | Upvote only | Upvote only | ✅ Identical |
| **Counter sync** | Transactional recompute on every toggle | Denormalised `upvote_count` on `questions` — Redis-first, synced 10s | Demo is slower but simpler; acceptable for demo scale |
| **Rate limiting** | In-memory sliding window: 15/10s | Not documented in schema — presumably API-layer | Demo has this; main app should inherit or reimplement it |

---

### 4.3 Auth & Roles

| Aspect | Demo | Main | Gap |
|---|---|---|---|
| **User roles** | `student`, `teacher`, `club`, `admin` — custom to demo | `user_role ENUM: admin, faculty, student, volunteer` | **Critical** — `teacher` → `faculty`; `club` doesn't exist as a top-level role in main schema |
| **Auth mechanism** | Plain-text password in SQLite, session stored in Valkey | Argon2id hash in PostgreSQL, JWT + refresh tokens, Redis role cache (60s TTL) | **Critical** — entire auth layer must be replaced |
| **Session storage** | Valkey key-value: `silicon:session:{token}` | JWT (stateless) + Valkey role cache | Demo sessions incompatible; must switch to JWT validation middleware |
| **`is_anonymous` enforcement** | API layer + response shaping in `shapeQuestion()` | PostgreSQL column-level privilege on `student_id` | **Critical security gap** — see 4.1 above |

---

### 4.4 Tags / Categories

| Aspect | Demo | Main | Gap |
|---|---|---|---|
| **Tag system** | Free-form tag per question: Academics, Hostel, Clubs, Events, Fees, General, Tech | Not present — questions are scoped by `event_id` which already provides context | **Architectural** — tags made sense for a global board; in the main app, questions inherit context from the event. Tags may be dropped or repurposed as optional sub-categories within an event |

---

### 4.5 Multiple Answers vs Single Answer

This is the biggest **architectural divergence**:

| | Demo | Main Schema |
|---|---|---|
| Model | Community Q&A — any user can post an answer; multiple answers per question; sorted by upvotes; one can be marked official | Moderated Q&A — faculty writes a single `answer TEXT` column directly on the `questions` row via `PATCH /questions/:id/answer` |
| Answer table | Separate `answers` table with `id, question_id, body, answered_by, is_official, upvotes` | No separate answers table — answer is a column on `questions` |
| Multi-answer support | ✅ Yes | ❌ No |
| Upvotable answers | ✅ Yes (`answer_upvotes` table) | ❌ No |
| "Official" marking | ✅ Yes (`is_official` boolean on each answer) | Implicit — `answered_by` is the faculty author |

---

## 5. Gaps Classified by Severity

### 🔴 Critical — Must resolve before integration

**G-01: Question scoping to events**
Demo questions are global. Main app requires `event_id NOT NULL FK→events(id)`. Every question creation flow must accept and validate an `event_id`. The frontend must know which event's Q&A board it is rendering.

**G-02: Anonymity enforcement at DB layer**
Demo enforces anonymity only in the API response shape (`shapeQuestion()` excludes `askedBy` for non-admins). Main app enforces it at PostgreSQL column-level privilege — `app_role` cannot physically `SELECT student_id`. On integration, the `student_id` column must have `REVOKE/GRANT` applied, and the API must never attempt to read it except via `admin_role`.

**G-03: Role mapping mismatch**
Demo roles `teacher` and `club` do not exist in `user_role ENUM`. On integration:
- `teacher` → `faculty`
- `club` (club incharge) → not a separate role; incharges are `faculty` or `student` with `club_members.role = 'lead'`
- The "mark official" permission currently checks `role IN ('teacher','club','admin')` — must become `role IN ('faculty','admin')` or include a club-lead check via `club_members`

**G-04: Auth layer replacement**
The entire `auth.ts` and `users` SQLite table must be discarded. The QnA module must accept a JWT from the main app's auth service, validate it, and extract `user_id` and `role`. No local session storage.

**G-05: Answer model divergence**
Demo has a full separate `answers` table. Main schema has `answer TEXT` as a column on `questions`. A decision must be made before integration: adopt the main schema's single-answer model, or propose extending the schema with a separate `question_answers` table (which would be a v3.8 schema change). See Section 8 for the proposal.

---

### 🟡 Medium — Needs resolution, manageable

**G-06: Question moderation pipeline (`q_status`)**
Demo shows all questions immediately. Main app has `pending → approved → answered | rejected` pipeline. The demo UI has no moderation queue and no approve/reject controls for admin/faculty. These screens must be built.

**G-07: Question content length mismatch**
Demo allows 2000 chars. Main schema enforces `CHECK char_length BETWEEN 5 AND 500` at DB level. Demo's 2000-char limit must be reduced to 500. A minimum of 5 chars (absent in demo) must also be enforced.

**G-08: Upvote counter denormalisation**
Demo recomputes `upvotes` from `question_upvotes` on every toggle transaction. Main app maintains a denormalised `upvote_count` column on `questions`, updated Redis-first and synced every 10 seconds. The transactional approach is correct for SQLite at demo scale; on PostgreSQL under concurrent load, the Redis-first pattern is needed.

**G-09: Tag system relevance**
Demo's tag filter has no equivalent in the main schema — event context replaces it. Tags may be dropped entirely, or kept as optional metadata per question within an event. Requires a product decision.

**G-10: `is_live_session` awareness**
Demo has no concept of a live session. Main schema's `events.is_live_session = TRUE` gates the WebSocket Q&A endpoint. The demo must become aware of session state and conditionally enable/disable question submission.

**G-11: SSE → WebSocket migration**
Demo uses SSE (correct for its unidirectional broadcast pattern). Main app uses WebSocket for live-session Q&A (bidirectional, lower latency). SSE remains valid as a fallback or for async Q&A outside live sessions, but the live-session path needs WS.

---

### 🟢 Minor — Small adaptations, low effort

**G-12: Table/column name alignment**
- `question_upvotes` → `question_votes`
- `body` → `content` (on the questions/answers tables)
- `answered_by` already matches

**G-13: UUID format**
Demo uses `prefix_${randomUUID slice}`. Main app uses PostgreSQL's `gen_uuidv7()`. On integration, the DB handles ID generation — no application-level ID generation needed.

**G-14: `anon_id TEXT` → `is_anonymous BOOLEAN`**
Demo stores a generated display token as `anon_id`. Main schema uses `is_anonymous BOOLEAN`. The token is unnecessary once DB-level privilege enforces anonymity — replace with the boolean flag.

**G-15: Timestamp format**
Demo stores Unix timestamps as `INTEGER` milliseconds. Main app uses `TIMESTAMPTZ`. Handled automatically when moving to PostgreSQL + Drizzle ORM.

**G-16: Deleted user handling**
Demo has no account deletion flow. Main schema v3.5 changed `ON DELETE CASCADE → SET NULL` on `questions.student_id` so deleted accounts don't purge Q&A contributions. Demo should adopt `ON DELETE SET NULL` when integrated; the question remains and `student_id` becomes `NULL`; UI renders '[deleted user]'.

---

## 6. What the Demo Gets Right (Carry Forward)

These patterns from the demo are architecturally sound and should survive integration unchanged:

| Pattern | Why it carries forward |
|---|---|
| `shapeQuestion()` response shaping — never exposes `student_id` in non-admin responses | Correct; complements the DB-level privilege rather than replacing it |
| Upvote toggle as a DB transaction (check → insert/delete → count update) | Correct for write safety; PostgreSQL benefits even more from this |
| Rate limiting on upvote endpoints (15/10s, shared bucket across Q and A upvotes) | Not in main schema — this should be adopted by the main app |
| Dead writer sweep on SSE/WS broadcast | Correct pattern regardless of transport |
| `publishEvent` non-fatal (Valkey outage doesn't fail the HTTP response) | Correct; keep this |
| Body size limits at two layers (Content-Length header + field-level character cap) | Correct; field-level 500-char cap already matches main schema's CHECK constraint |
| `pointer-events:none` on upvote count to prevent accidental expand trigger | Frontend UX detail worth preserving |
| `aria-live` region for real-time notifications | Accessibility pattern; should be in the main app too |

---

## 7. Recommended Integration Path

### Phase A — Schema alignment (before writing integration code)
1. **Decide single-answer vs multi-answer** (G-05). This is the biggest fork. Recommendation: propose `question_answers` table for v3.8 (see Section 8). The current single-column model doesn't support the demo's richer interaction pattern.
2. Add `event_id FK→events(id)` to question creation flow (G-01).
3. Replace `anon_id TEXT` with `is_anonymous BOOLEAN` (G-14).
4. Reduce question body cap: 2000 → 500 chars; add minimum 5 chars (G-07).
5. Rename `question_upvotes` → `question_votes` (G-12).
6. Apply column-level `REVOKE/GRANT` on `questions.student_id` (G-02).

### Phase B — Auth integration
1. Strip `auth.ts`, `users` SQLite table, and all Valkey session logic.
2. Replace `requireAuth` middleware with JWT validation against the main app's auth service.
3. Map `faculty` from JWT to what was `teacher` in demo; handle club-lead via `club_members` (G-03).

### Phase C — Feature gaps
1. Build moderation queue UI — question status transitions `pending → approved → answered | rejected` (G-06).
2. Wire `event_id` — frontend must pass the current event's ID; Q&A board becomes event-scoped (G-01).
3. Add `is_live_session` awareness — disable question submission when `events.is_live_session = FALSE` (G-10).
4. Migrate live-session path to WebSocket; keep SSE for async/non-live boards (G-11).

### Phase D — Performance alignment
1. Add Redis-first `upvote_count` denormalisation with 10s sync (G-08).
2. Drop or repurpose the tag filter UI (G-09).

---

## 8. Schema Extension Proposal (v3.8 candidate)

If the **multi-answer model** (G-05) is approved, the following tables should be proposed for the main schema v3.8:

```sql
-- Proposed: question_answers
CREATE TABLE question_answers (
  id            UUID        PRIMARY KEY DEFAULT gen_uuidv7(),
  question_id   UUID        NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  answered_by   UUID        NOT NULL REFERENCES users(id)     ON DELETE SET NULL,
  content       TEXT        NOT NULL CHECK (char_length(content) BETWEEN 1 AND 2000),
  is_official   BOOLEAN     NOT NULL DEFAULT FALSE,
  upvote_count  INT         NOT NULL DEFAULT 0 CHECK (upvote_count >= 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Corresponding votes table
CREATE TABLE question_answer_votes (
  answer_id   UUID NOT NULL REFERENCES question_answers(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id)            ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (answer_id, user_id)
);

-- Indexes
CREATE INDEX idx_question_answers_question ON question_answers(question_id);
CREATE INDEX idx_question_answers_official
  ON question_answers(question_id) WHERE is_official = TRUE;
```

This preserves `questions.answer` (faculty quick-answer column) for backward compatibility while enabling the richer community answer model. The main schema gains 2 tables and 2 indexes; total would be 27 tables, 47 indexes.

---

## 9. Valkey — Already Aligned ✅

The main app uses **Valkey 8** (v3.7 decision — binary-compatible Redis replacement, Linux Foundation maintained, zero cost). The demo also uses Valkey. Zero migration needed on the pub/sub and session infrastructure layer. The only change: update the demo's `silicon:session:` key namespace and `silicon:qna` pub/sub channel to whatever the main app's naming convention uses.

---

## 10. Quick Reference — All Gaps

| ID | Gap | Severity | Effort |
|---|---|---|---|
| G-01 | Questions must be scoped to `event_id` | 🔴 Critical | Medium |
| G-02 | Anonymity must be enforced at DB column-privilege level | 🔴 Critical | Low |
| G-03 | Role names: `teacher`/`club` vs `faculty` | 🔴 Critical | Low |
| G-04 | Auth layer must be replaced with JWT from main app | 🔴 Critical | High |
| G-05 | Single-answer vs multi-answer model — needs decision | 🔴 Critical | High (schema change) |
| G-06 | No moderation pipeline (`q_status`) in demo | 🟡 Medium | Medium |
| G-07 | Question length cap: 2000 → 500; add min 5 | 🟡 Medium | Low |
| G-08 | Upvote counter: transactional vs Redis-first denormalised | 🟡 Medium | Medium |
| G-09 | Tag system has no equivalent in main schema | 🟡 Medium | Low |
| G-10 | No `is_live_session` awareness in demo | 🟡 Medium | Medium |
| G-11 | SSE → WebSocket for live-session path | 🟡 Medium | Medium |
| G-12 | Table/column name alignment (`question_upvotes`, `body`) | 🟢 Minor | Low |
| G-13 | UUID format (app-generated vs `gen_uuidv7()`) | 🟢 Minor | Trivial |
| G-14 | `anon_id TEXT` → `is_anonymous BOOLEAN` | 🟢 Minor | Low |
| G-15 | Timestamp format (ms INTEGER → TIMESTAMPTZ) | 🟢 Minor | Trivial |
| G-16 | Deleted user: adopt `ON DELETE SET NULL` on `student_id` | 🟢 Minor | Low |

---

*Generated from SiliconInduction_DB_Schema_v3_7_CLEAN.md · silicon-qna demo codebase · June 2026*
