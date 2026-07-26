-- =============================================================================
-- SiliconInduction — Live Quiz Integration Migration
-- Schema: v3.7 → v3.8
-- Applies to: PostgreSQL 16
--
-- DECISIONS LOCKED (all 6):
--   1. role_type        → user_profiles.role_type nullable ENUM
--   2. options          → JSONB (not TEXT)
--   3. host_id FK       → ON DELETE RESTRICT (faculty soft-deleted in practice)
--   4. session_code     → app-side generated, VARCHAR(6), documented
--   5. session scope    → both event_id + attendx_session_id FKs, both nullable
--   6. point_reason     → ADD VALUE 'quiz_completed'
--
-- EXECUTION ORDER (dependencies respected):
--   Step 1  — ALTER point_reason ENUM        (no dependencies)
--   Step 2  — CREATE new ENUMs               (no dependencies)
--   Step 3  — ALTER user_profiles            (depends on role_type ENUM)
--   Step 4  — CREATE quiz_questions          (depends on users, events)
--   Step 5  — CREATE quiz_sessions           (depends on users, events, attendx_sessions)
--   Step 6  — CREATE quiz_session_questions  (depends on quiz_sessions, quiz_questions)
--   Step 7  — CREATE quiz_participants       (depends on quiz_sessions, users)
--   Step 8  — CREATE quiz_answers            (depends on quiz_sessions, quiz_session_questions, users)
--   Step 9  — CREATE all indexes             (depends on all tables above)
--
-- NOTES:
--   • ALTER TYPE ... ADD VALUE must run OUTSIDE a transaction in PG16.
--     All other steps run inside a single transaction for atomicity.
--   • All CREATE INDEX use CONCURRENTLY — no table locks on live DB.
--     CONCURRENTLY cannot run inside a transaction block.
--     Run Step 9 separately after committing Steps 1–8.
--   • session_code is app-generated (not a DB DEFAULT).
--     Intentional — PgBouncer transaction-mode compatibility.
--     Collision retry loop lives in application utils layer.
-- =============================================================================


-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 1: ALTER existing ENUM — must run OUTSIDE transaction
-- Run this statement alone, then commit, before running the transaction below.
-- ─────────────────────────────────────────────────────────────────────────────

-- Decision 6: add quiz_completed to point_reason
-- Safe in PG16 outside a transaction. Gamification table currently empty.
ALTER TYPE point_reason ADD VALUE IF NOT EXISTS 'quiz_completed';


-- ─────────────────────────────────────────────────────────────────────────────
-- STEPS 2–8: run inside a single transaction
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

-- ── STEP 2: New ENUMs ─────────────────────────────────────────────────────────

-- Decision 1: role_type — semantic subtype within faculty and student tiers.
-- NULL = no subtype (plain faculty, plain student).
-- faculty subtypes: teacher, club_incharge, cell_incharge, faculty_advisor, hod
-- student subtypes: volunteer, representative
-- Extensible: ALTER TYPE role_type ADD VALUE '...' outside a transaction.
CREATE TYPE role_type AS ENUM (
  'teacher',
  'club_incharge',
  'cell_incharge',
  'faculty_advisor',
  'hod',
  'volunteer',
  'representative'
);

-- Decision 2 (via): quiz_source enum
CREATE TYPE quiz_source AS ENUM (
  'library',    -- added manually to host's question bank
  'injected'    -- typed live during a session; flushed to library on session end
);

-- quiz_session_status enum
CREATE TYPE quiz_session_status AS ENUM (
  'waiting',    -- created, session code issued, students can join lobby
  'active',     -- host has started, questions being served
  'ended'       -- session closed, scores written, leaderboard final
);

-- quiz_question_status enum
CREATE TYPE quiz_question_status AS ENUM (
  'queued',     -- in queue, not yet pushed to students
  'active',     -- timer running, students answering
  'locked',     -- timer expired or host locked; no more answers accepted
  'revealed',   -- correct answer shown to all clients
  'skipped'     -- host skipped; no answers collected; kept for analytics
);


-- ── STEP 3: Alter user_profiles — add role_type column ───────────────────────
-- Decision 1: role_type lives on user_profiles (not users) — keeps auth
-- hot-path lean. Nullable: NULL means no subtype designation.
-- Access control uses only users.role; role_type is display/filter only.

ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS role_type role_type NULL;

COMMENT ON COLUMN user_profiles.role_type IS
  'Semantic subtype within the user''s auth tier. NULL = plain role (no designation).
   Faculty subtypes: teacher, club_incharge, cell_incharge, faculty_advisor, hod.
   Student subtypes: volunteer, representative.
   Access control uses users.role only — role_type is display/filter only.
   Extensible: ALTER TYPE role_type ADD VALUE outside a transaction.';


-- ── STEP 4: quiz_questions ────────────────────────────────────────────────────
-- Host question library. Scoped per host, per category, optionally per event.
-- Decision 2: options is JSONB (not TEXT). Shape: [{id: text, text: text}, ...]
-- Decision 3: host_id RESTRICT — faculty accounts are soft-deleted (is_active=FALSE)
--             in practice. Hard delete blocked loudly by constraint.
-- session_code: app-generated (see file header note).

CREATE TABLE quiz_questions (
  id                UUID          PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Decision 3: RESTRICT — can't hard-delete a host with library questions.
  -- Soft-delete path (users.is_active = FALSE) is unaffected.
  host_id           UUID          NOT NULL
                                  REFERENCES users(id)
                                  ON DELETE RESTRICT,

  category          TEXT          NOT NULL,

  -- Decision 5 (partial): questions can be tagged to an event for filtering.
  -- SET NULL: question survives event deletion — library record preserved.
  event_id          UUID          NULL
                                  REFERENCES events(id)
                                  ON DELETE SET NULL,

  body              TEXT          NOT NULL
                                  CHECK(char_length(body) >= 10),

  -- Decision 2: JSONB. Shape: [{"id": "a", "text": "Option text"}, ...]
  -- Minimum 2 options enforced at application layer (demo: validated in WS handler).
  -- DB-level: CHECK ensures it is a non-empty JSON array.
  options           JSONB         NOT NULL
                                  CHECK(jsonb_typeof(options) = 'array'
                                        AND jsonb_array_length(options) >= 2),

  correct_option_id TEXT          NOT NULL,

  explanation       TEXT          NULL,

  -- Soft-delete: hidden from library browser. RESTRICT on question_id in
  -- quiz_session_questions means hard DELETE is blocked if question was used.
  is_deleted        BOOLEAN       NOT NULL DEFAULT FALSE,

  source            quiz_source   NOT NULL DEFAULT 'library',

  created_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE quiz_questions IS
  'Host question library. Each host owns their questions.
   injected questions (typed live mid-session) are flushed to library (source=library)
   by the post-session pipeline after SESSION_END.';

COMMENT ON COLUMN quiz_questions.options IS
  'JSONB array of answer options. Shape: [{"id": "a", "text": "..."}, ...].
   Minimum 2 options. correct_option_id references one of the id values here.
   Decision 2: JSONB (not TEXT) — no JSON.parse needed in application reads.';

COMMENT ON COLUMN quiz_questions.source IS
  'library = manually added by host outside a session.
   injected = typed live during a session; flushed to library on session end.
   After flush, source is updated to library by the post-session pipeline.';


-- ── STEP 5: quiz_sessions ─────────────────────────────────────────────────────
-- Session-level metadata for a single live quiz run.
-- Decision 3: host_id RESTRICT (same rationale as quiz_questions).
-- Decision 5: both event_id and attendx_session_id FKs, both nullable.
--   Modes: standalone (both null), event-scoped, class-scoped.
--   All app features (quiz, attendance, Q&A) can live under events,
--   regular class (attendx_session), or independently.

CREATE TABLE quiz_sessions (
  id                       UUID                PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Decision 3: RESTRICT on host.
  host_id                  UUID                NOT NULL
                                               REFERENCES users(id)
                                               ON DELETE RESTRICT,

  -- Decision 5: event-scoped quiz. SET NULL if event deleted — session survives.
  event_id                 UUID                NULL
                                               REFERENCES events(id)
                                               ON DELETE SET NULL,

  -- Decision 5: class-scoped quiz. SET NULL if attendx_session deleted — session survives.
  -- NULL when quiz is event-scoped or standalone.
  attendx_session_id       UUID                NULL
                                               REFERENCES attendx_sessions(id)
                                               ON DELETE SET NULL,

  title                    TEXT                NOT NULL,
  category                 TEXT                NOT NULL,

  -- Decision 4: app-side generated. VARCHAR(6) explicit constraint.
  -- 6-char alphanumeric (ambiguous chars removed). Collision retry in utils.ts.
  -- NOT a DB DEFAULT — intentional for PgBouncer transaction-mode compatibility.
  session_code             VARCHAR(6)          NOT NULL UNIQUE,

  status                   quiz_session_status NOT NULL DEFAULT 'waiting',

  -- How many top students are shown on the leaderboard broadcast after each reveal.
  leaderboard_reveal_top_n SMALLINT            NOT NULL DEFAULT 5
                                               CHECK(leaderboard_reveal_top_n BETWEEN 1 AND 50),

  started_at               TIMESTAMPTZ         NULL,
  ended_at                 TIMESTAMPTZ         NULL,

  created_at               TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ         NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE quiz_sessions IS
  'One live quiz session run by a host. Session code is app-generated (see utils.ts —
   intentional, PgBouncer transaction-mode compatible). Status transitions:
   waiting → active (via REST PATCH) → ended (via WebSocket END_SESSION only).
   Ending via REST is blocked — WebSocket path runs scoring pipeline.';

COMMENT ON COLUMN quiz_sessions.session_code IS
  'App-side generated 6-char alphanumeric code. NOT a DB DEFAULT.
   Decision 4: intentional — PgBouncer transaction-mode compatibility.
   Collision retry loop in src/lib/utils.ts generateSessionCode().';

COMMENT ON COLUMN quiz_sessions.event_id IS
  'Decision 5: optional FK to events. NULL = standalone or class-scoped.
   SET NULL if event deleted — session historical record preserved.';

COMMENT ON COLUMN quiz_sessions.attendx_session_id IS
  'Decision 5: optional FK to attendx_sessions (regular class sessions).
   NULL = standalone or event-scoped.
   SET NULL if attendx_session deleted — quiz session record preserved.
   All app features (quiz, attendance, Q&A) can exist under events,
   regular classes, or independently.';


-- ── STEP 6: quiz_session_questions ────────────────────────────────────────────
-- Ordered question queue for a live session.
-- question_id RESTRICT: questions that appeared in any session cannot be
-- hard-deleted — preserves audit trail. Soft-delete (is_deleted=TRUE) is fine.

CREATE TABLE quiz_session_questions (
  id           UUID                  PRIMARY KEY DEFAULT gen_random_uuid(),

  session_id   UUID                  NOT NULL
                                     REFERENCES quiz_sessions(id)
                                     ON DELETE CASCADE,

  -- RESTRICT: can't hard-delete a library question that was used in a session.
  -- Soft-delete (quiz_questions.is_deleted = TRUE) is unaffected by this constraint.
  question_id  UUID                  NOT NULL
                                     REFERENCES quiz_questions(id)
                                     ON DELETE RESTRICT,

  position     SMALLINT              NOT NULL,
  status       quiz_question_status  NOT NULL DEFAULT 'queued',

  activated_at TIMESTAMPTZ           NULL,   -- set when status → active
  locked_at    TIMESTAMPTZ           NULL,   -- set when status → locked
  revealed_at  TIMESTAMPTZ           NULL,   -- set when status → revealed

  UNIQUE(session_id, position)
);

COMMENT ON TABLE quiz_session_questions IS
  'Ordered question queue for a quiz session. position drives display order.
   Skipped questions are kept (status=skipped) for post-session analytics.
   question_id RESTRICT prevents hard-deleting a library question that appeared
   in any session. Soft-delete the question instead (is_deleted=TRUE).';


-- ── STEP 7: quiz_participants ─────────────────────────────────────────────────
-- Participation record per student per session.
-- student_id SET NULL: follows v3.5 pattern — deleted student account
-- preserves their participation history (student_id=NULL, UI: '[deleted user]').

CREATE TABLE quiz_participants (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  session_id   UUID        NOT NULL
                           REFERENCES quiz_sessions(id)
                           ON DELETE CASCADE,

  -- v3.5 pattern: SET NULL on student deletion preserves session analytics.
  student_id   UUID        NULL
                           REFERENCES users(id)
                           ON DELETE SET NULL,

  joined_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- NULL until SESSION_END fires the scoring pipeline.
  final_score  SMALLINT    NULL,
  final_rank   SMALLINT    NULL,

  UNIQUE(session_id, student_id)
);

COMMENT ON TABLE quiz_participants IS
  'One row per student per session. final_score and final_rank are NULL until
   the post-session scoring pipeline runs (triggered by WebSocket SESSION_END).
   student_id SET NULL follows v3.5 pattern — participation history preserved
   after student account deletion.';


-- ── STEP 8: quiz_answers ──────────────────────────────────────────────────────
-- Per-answer record — source of truth for scoring and post-session breakdown.
-- session_id is redundant (reachable via session_question_id join) but kept
-- for query performance in analytics (avoids join for all answers in a session).

CREATE TABLE quiz_answers (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Redundant but kept for analytics query performance (avoids join).
  session_id           UUID        NOT NULL
                                   REFERENCES quiz_sessions(id)
                                   ON DELETE CASCADE,

  session_question_id  UUID        NOT NULL
                                   REFERENCES quiz_session_questions(id)
                                   ON DELETE CASCADE,

  -- v3.5 pattern: SET NULL on student deletion. Answer record preserved.
  student_id           UUID        NULL
                                   REFERENCES users(id)
                                   ON DELETE SET NULL,

  selected_option_id   TEXT        NOT NULL,

  -- Decision: BOOLEAN (not INTEGER 0/1 from SQLite demo).
  is_correct           BOOLEAN     NOT NULL,

  -- Server-side elapsed ms from question activation to answer receipt.
  -- Used for speed-scoring bonus. Computed from server timestamps (not client clock).
  time_taken_ms        INT         NOT NULL CHECK(time_taken_ms >= 0),

  submitted_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- DB-level answer deduplication: one answer per student per question.
  -- Mirrors the Valkey HSETNX dedup in the WebSocket layer — DB is the final guard.
  UNIQUE(session_question_id, student_id)
);

COMMENT ON TABLE quiz_answers IS
  'One row per student answer. UNIQUE(session_question_id, student_id) is the
   DB-level dedup guard (mirrors Valkey HSETNX in the WS layer).
   time_taken_ms is server-computed from quiz_session_questions.activated_at —
   not from client clock — to prevent clock-skew score manipulation.
   session_id is denormalised for analytics query performance.';


COMMIT;


-- =============================================================================
-- STEP 9: Indexes — run SEPARATELY after the transaction above is committed.
-- CREATE INDEX CONCURRENTLY cannot run inside a transaction block.
-- These are safe to run on a live DB with no table locks.
-- =============================================================================

-- ── user_profiles ─────────────────────────────────────────────────────────────
-- Filter users by role subtype (e.g. show all HODs, all volunteers).
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_user_profiles_role_type
  ON user_profiles(role_type)
  WHERE role_type IS NOT NULL;


-- ── quiz_questions ─────────────────────────────────────────────────────────────
-- Library browser: all non-deleted questions by host, newest first.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_quiz_questions_host
  ON quiz_questions(host_id, created_at DESC)
  WHERE is_deleted = FALSE;

-- ILIKE category search in library browser.
-- Requires pg_trgm extension (already enabled in main app for other searches).
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_quiz_questions_category_trgm
  ON quiz_questions USING GIN(category gin_trgm_ops)
  WHERE is_deleted = FALSE;

-- Filter library by event.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_quiz_questions_event
  ON quiz_questions(event_id)
  WHERE event_id IS NOT NULL AND is_deleted = FALSE;


-- ── quiz_sessions ──────────────────────────────────────────────────────────────
-- Host session history, newest first.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_quiz_sessions_host
  ON quiz_sessions(host_id, created_at DESC);

-- All quizzes for an event (event detail page, analytics).
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_quiz_sessions_event
  ON quiz_sessions(event_id)
  WHERE event_id IS NOT NULL;

-- All quizzes for an attendx (class) session.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_quiz_sessions_attendx
  ON quiz_sessions(attendx_session_id)
  WHERE attendx_session_id IS NOT NULL;

-- session_code lookup is the hot path for student joins.
-- Already covered by the UNIQUE constraint (auto-creates a unique index).
-- Explicit name for clarity in pg_indexes:
-- (UNIQUE constraint on session_code already creates this index — no duplicate needed)


-- ── quiz_session_questions ─────────────────────────────────────────────────────
-- Load ordered question queue for a session.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_session_questions_session
  ON quiz_session_questions(session_id, position ASC);

-- Look up a specific question within a session (WS handlers query by id).
-- Covered by the PK index on id — no additional index needed.


-- ── quiz_participants ──────────────────────────────────────────────────────────
-- All participants for a session (leaderboard write on session end).
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_quiz_participants_session
  ON quiz_participants(session_id);

-- Student quiz history screen.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_quiz_participants_student
  ON quiz_participants(student_id)
  WHERE student_id IS NOT NULL;

-- UNIQUE(session_id, student_id) already creates a unique index — no duplicate.


-- ── quiz_answers ───────────────────────────────────────────────────────────────
-- Analytics: all answers for a session.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_quiz_answers_session
  ON quiz_answers(session_id);

-- Student answer history / breakdown view.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_quiz_answers_student
  ON quiz_answers(student_id)
  WHERE student_id IS NOT NULL;

-- UNIQUE(session_question_id, student_id) already creates a unique index — no duplicate.


-- =============================================================================
-- STEP 10: updated_at triggers
-- Apply to tables with updated_at columns (quiz_questions, quiz_sessions).
-- Assumes the main app already has a set_updated_at() trigger function defined.
-- If not, create it first:
--
--   CREATE OR REPLACE FUNCTION set_updated_at()
--   RETURNS TRIGGER LANGUAGE plpgsql AS $$
--   BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$;
--
-- =============================================================================

CREATE TRIGGER quiz_questions_set_updated_at
  BEFORE UPDATE ON quiz_questions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER quiz_sessions_set_updated_at
  BEFORE UPDATE ON quiz_sessions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- =============================================================================
-- VERIFICATION QUERIES
-- Run after migration to confirm expected state.
-- =============================================================================

-- Should return 5 new tables:
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN (
    'quiz_questions','quiz_sessions','quiz_session_questions',
    'quiz_participants','quiz_answers'
  )
ORDER BY table_name;

-- Should return 4 new types + 1 altered:
SELECT typname, array_agg(enumlabel ORDER BY enumsortorder) AS values
FROM pg_type t
JOIN pg_enum e ON e.enumtypid = t.oid
WHERE typname IN ('role_type','quiz_source','quiz_session_status','quiz_question_status','point_reason')
GROUP BY typname
ORDER BY typname;

-- Should show role_type column on user_profiles:
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'user_profiles' AND column_name = 'role_type';

-- Should return 16 new indexes:
SELECT indexname, tablename
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname LIKE ANY (ARRAY[
    'idx_user_profiles_role_type',
    'idx_quiz_questions_%',
    'idx_quiz_sessions_%',
    'idx_session_questions_session',
    'idx_quiz_participants_%',
    'idx_quiz_answers_%'
  ])
ORDER BY tablename, indexname;
