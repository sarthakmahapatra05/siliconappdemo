-- Live Quiz Demo — SQLite Schema
-- Simplified from the production PostgreSQL spec:
--   UUIDs → TEXT (SQLite has no UUID type)
--   TIMESTAMPTZ → TEXT (ISO-8601 strings)
--   ENUM → TEXT with CHECK constraints
--   gen_random_uuid() handled in application layer

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ─── USERS (minimal — demo only) ─────────────────────────────────────────────
-- M1: role values updated to match production user_role ENUM: admin | faculty | student.
-- club_cell_incharge and teacher both map to faculty in production.
-- role_type added to mirror production user_profiles.role_type (semantic subtype).
-- In production role_type lives on user_profiles (Decision 1) — kept on users
-- here for demo simplicity (single table stub).
CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  role        TEXT NOT NULL CHECK(role IN ('admin','faculty','student')),
  role_type   TEXT NULL,   -- semantic subtype: teacher, club_incharge, hod, volunteer, etc.
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed demo users
-- M1: host-002 and host-003 now use faculty role with role_type for distinction.
INSERT OR IGNORE INTO users (id, name, role, role_type) VALUES
  ('host-001', 'Dr. Sharma (Admin)',          'admin',   NULL),
  ('host-002', 'Prof. Das (Club Incharge)',   'faculty', 'club_incharge'),
  ('host-003', 'Mr. Panda (Teacher)',         'faculty', 'teacher'),
  ('stu-001',  'Debansu',                    'student', NULL),
  ('stu-002',  'Arunanshu',                  'student', NULL),
  ('stu-003',  'Sarthak',                    'student', NULL),
  ('stu-004',  'Priya',                      'student', NULL),
  ('stu-005',  'Rahul',                      'student', NULL);

-- ─── QUIZ QUESTIONS (host library) ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS quiz_questions (
  id                TEXT PRIMARY KEY,
  host_id           TEXT NOT NULL REFERENCES users(id),
  category          TEXT NOT NULL,
  event_id          TEXT,                          -- nullable, no FK in demo
  body              TEXT NOT NULL,
  options           TEXT NOT NULL,                 -- JSON string: [{id,text}]
  correct_option_id TEXT NOT NULL,
  explanation       TEXT,
  is_deleted        INTEGER NOT NULL DEFAULT 0,    -- 0=false, 1=true
  source            TEXT NOT NULL DEFAULT 'library'
                    CHECK(source IN ('library','injected')),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed sample library questions
INSERT OR IGNORE INTO quiz_questions (id, host_id, category, body, options, correct_option_id, explanation) VALUES
  ('q-001', 'host-001', 'Campus Rules',
   'What is the minimum attendance required to be eligible for exams at Silicon University?',
   '[{"id":"a","text":"60%"},{"id":"b","text":"75%"},{"id":"c","text":"80%"},{"id":"d","text":"90%"}]',
   'b', '75% attendance is mandatory as per the Student Handbook.'),

  ('q-002', 'host-001', 'Campus Rules',
   'Which office should students report to for ID card issues?',
   '[{"id":"a","text":"Library"},{"id":"b","text":"Accounts"},{"id":"c","text":"Administrative Office"},{"id":"d","text":"IT Cell"}]',
   'c', 'The Administrative Office handles all ID card requests and replacements.'),

  ('q-003', 'host-002', 'Technical',
   'What does API stand for?',
   '[{"id":"a","text":"Application Programming Interface"},{"id":"b","text":"Automated Program Installer"},{"id":"c","text":"Applied Processing Input"},{"id":"d","text":"Application Protocol Integration"}]',
   'a', 'API stands for Application Programming Interface — a contract between software components.'),

  ('q-004', 'host-002', 'Technical',
   'Which data structure does a queue follow?',
   '[{"id":"a","text":"LIFO"},{"id":"b","text":"FIFO"},{"id":"c","text":"Random"},{"id":"d","text":"Priority"}]',
   'b', 'Queue follows First In First Out (FIFO) — first element added is first to be removed.'),

  ('q-005', 'host-003', 'General',
   'In which year was Silicon University established?',
   '[{"id":"a","text":"1999"},{"id":"b","text":"2004"},{"id":"c","text":"2007"},{"id":"d","text":"2010"}]',
   'c', 'Silicon University, Bhubaneswar was established in 2007.'),

  ('q-006', 'host-003', 'General',
   'What is the full form of ED Cell?',
   '[{"id":"a","text":"Education Department Cell"},{"id":"b","text":"Entrepreneurship Development Cell"},{"id":"c","text":"Electronic Design Cell"},{"id":"d","text":"Engineering Division Cell"}]',
   'b', 'ED Cell stands for Entrepreneurship Development Cell — promotes startup culture on campus.');

-- ─── QUIZ SESSIONS ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS quiz_sessions (
  id                      TEXT PRIMARY KEY,
  host_id                 TEXT NOT NULL REFERENCES users(id),
  event_id                TEXT,             -- nullable FK→events in production (SET NULL)
  -- M3/Decision 5: class-mode quiz. Both event_id and attendx_session_id nullable.
  -- Modes: standalone (both null), event-scoped, class-scoped.
  -- In production: UUID FK→attendx_sessions(id) ON DELETE SET NULL.
  attendx_session_id      TEXT,
  title                   TEXT NOT NULL,
  category                TEXT NOT NULL,
  session_code            TEXT UNIQUE NOT NULL,
  -- F2: optional cohort filter. Comma-separated program_ids (TEXT in demo).
  -- In production: JSONB array or quiz_session_cohorts join table.
  -- NULL = open to all students (default behaviour).
  allowed_program_ids     TEXT,
  status                  TEXT NOT NULL DEFAULT 'waiting'
                          CHECK(status IN ('waiting','active','ended')),
  leaderboard_reveal_top_n INTEGER NOT NULL DEFAULT 5,
  started_at              TEXT,
  ended_at                TEXT,
  created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ─── QUIZ SESSION QUESTIONS (ordered queue) ───────────────────────────────────
CREATE TABLE IF NOT EXISTS quiz_session_questions (
  id           TEXT PRIMARY KEY,
  session_id   TEXT NOT NULL REFERENCES quiz_sessions(id),
  question_id  TEXT NOT NULL REFERENCES quiz_questions(id),
  position     INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'queued'
               CHECK(status IN ('queued','active','locked','revealed','skipped')),
  activated_at TEXT,
  locked_at    TEXT,
  revealed_at  TEXT,
  UNIQUE(session_id, position)
);

-- ─── QUIZ PARTICIPANTS ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS quiz_participants (
  id          TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL REFERENCES quiz_sessions(id),
  student_id  TEXT NOT NULL REFERENCES users(id),
  joined_at   TEXT NOT NULL DEFAULT (datetime('now')),
  final_score INTEGER,
  final_rank  INTEGER,
  UNIQUE(session_id, student_id)
);

-- ─── QUIZ ANSWERS ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS quiz_answers (
  id                  TEXT PRIMARY KEY,
  session_id          TEXT NOT NULL REFERENCES quiz_sessions(id),
  session_question_id TEXT NOT NULL REFERENCES quiz_session_questions(id),
  student_id          TEXT NOT NULL REFERENCES users(id),
  selected_option_id  TEXT NOT NULL,
  is_correct          INTEGER NOT NULL,   -- 0/1
  time_taken_ms       INTEGER NOT NULL,
  submitted_at        TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(session_question_id, student_id)
);
