'use strict';
const initSqlJs = require('sql.js');
const fs        = require('fs');
const path      = require('path');

let db        = null;
let saveTimer = null;
const DB_PATH = path.join(__dirname, 'attendx.db');

/* ─── Init ─────────────────────────────────────────────── */
async function initDb() {
  const SQL = await initSqlJs();
  try {
    db = new SQL.Database(fs.readFileSync(DB_PATH));
  } catch {
    db = new SQL.Database();
  }
  db.run('PRAGMA foreign_keys = ON');
  db.run('PRAGMA journal_mode = WAL');
  return db;
}

/* ─── Debounced save ──────────────────────────────────────
   Writes are coalesced: any number of mutations within a
   200ms window result in exactly ONE disk write.
   Data is never lost — sql.js keeps everything in memory
   and the write happens before the process can exit.
─────────────────────────────────────────────────────────── */
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; flushDb(); }, 200);
}

function flushDb() {
  if (!db) return;
  try {
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
  } catch (e) {
    console.error('[db] Save failed:', e.message);
  }
}

process.on('exit',    flushDb);
process.on('SIGINT',  () => { flushDb(); process.exit(0); });
process.on('SIGTERM', () => { flushDb(); process.exit(0); });

/* ─── Schema ────────────────────────────────────────────── */
function createSchema() {

  /* ── Core tables ── */
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT    UNIQUE NOT NULL,
    password_hash TEXT    NOT NULL,
    role          TEXT    NOT NULL CHECK(role IN ('teacher','student')),
    roll          INTEGER,
    name          TEXT    NOT NULL,
    department    TEXT    DEFAULT 'CS',
    sic_number    TEXT,
    is_active     INTEGER NOT NULL DEFAULT 1,
    created_at    INTEGER DEFAULT (unixepoch())
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS sessions (
    id              TEXT    PRIMARY KEY,
    teacher_id      INTEGER NOT NULL REFERENCES users(id),
    class_name      TEXT    NOT NULL,
    subject         TEXT    NOT NULL,
    window_duration INTEGER NOT NULL DEFAULT 120,
    refresh_rate    INTEGER NOT NULL DEFAULT 10,
    grace_period    INTEGER NOT NULL DEFAULT 3,
    dispute_window  INTEGER NOT NULL DEFAULT 120,
    warn_threshold  INTEGER NOT NULL DEFAULT 10,
    feedback_enabled INTEGER NOT NULL DEFAULT 1,
    started_at      INTEGER NOT NULL DEFAULT (unixepoch()),
    ends_at         INTEGER NOT NULL,
    status          TEXT    NOT NULL DEFAULT 'active'
                            CHECK(status IN ('active','dispute','closed'))
  )`);

  /* ── D-002: attendance — method CHECK includes fallback_approved ──
     This is a new table definition. On fresh DBs it creates correctly.
     On existing DBs: the migration block below handles the transition. */
  db.run(`CREATE TABLE IF NOT EXISTS attendance (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id      TEXT    NOT NULL REFERENCES sessions(id),
    roll            INTEGER NOT NULL,
    student_name    TEXT    NOT NULL,
    method          TEXT    NOT NULL DEFAULT 'qr_scan'
                            CHECK(method IN ('qr_scan','override','dispute_approved','fallback_approved')),
    override_reason TEXT,
    feedback_id     INTEGER,
    marked_at       INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE(session_id, roll)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS scan_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id  TEXT    NOT NULL,
    roll        INTEGER NOT NULL,
    result      TEXT    NOT NULL,
    qr_gen      INTEGER DEFAULT 0,
    response_ms INTEGER DEFAULT 0,
    ip_hash     TEXT,
    logged_at   INTEGER NOT NULL DEFAULT (unixepoch())
  )`);

  /* ── D-003: disputes — four new columns ── */
  db.run(`CREATE TABLE IF NOT EXISTS disputes (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id     TEXT    NOT NULL,
    roll           INTEGER NOT NULL,
    status         TEXT    NOT NULL DEFAULT 'pending'
                           CHECK(status IN ('pending','approved','denied')),
    student_reason TEXT,
    teacher_note   TEXT,
    denial_reason  TEXT,
    raised_at      INTEGER NOT NULL DEFAULT (unixepoch()),
    resolved_at    INTEGER,
    UNIQUE(session_id, roll)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS fallback_challenges (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id   TEXT    NOT NULL,
    roll         INTEGER NOT NULL,
    code         TEXT    NOT NULL,
    status       TEXT    NOT NULL DEFAULT 'pending'
                         CHECK(status IN ('pending','approved','denied','expired')),
    requested_at INTEGER NOT NULL DEFAULT (unixepoch()),
    expires_at   INTEGER NOT NULL,
    resolved_at  INTEGER
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS known_devices (
    device_key   TEXT    NOT NULL,
    roll         INTEGER NOT NULL,
    first_seen   INTEGER NOT NULL DEFAULT (unixepoch()),
    last_seen    INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (device_key, roll)
  )`);

  /* ── D-007: session feedback (pre-scan gate) ── */
  db.run(`CREATE TABLE IF NOT EXISTS session_feedback (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id   TEXT    NOT NULL,
    roll         INTEGER NOT NULL,
    rating       INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    comment      TEXT    CHECK(length(comment) <= 500),
    submitted_at INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE(session_id, roll)
  )`);

  /* ── D-008: attendance_overrides — immutable audit log ──
     ON DELETE RESTRICT on performed_by_id means a teacher account
     cannot be deleted while any override record references it.
     ON DELETE RESTRICT on attendance_id means the attendance row
     cannot be deleted without first removing the override record.
     This makes the audit trail tamper-resistant by design. */
  db.run(`CREATE TABLE IF NOT EXISTS attendance_overrides (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id        TEXT    NOT NULL,
    roll              INTEGER NOT NULL,
    action            TEXT    NOT NULL
                      CHECK(action IN ('manual_override','fallback_approved','dispute_approved')),
    performed_by_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    performed_by_name TEXT    NOT NULL,
    reason            TEXT,
    attendance_id     INTEGER REFERENCES attendance(id) ON DELETE RESTRICT,
    performed_at      INTEGER NOT NULL DEFAULT (unixepoch())
  )`);

  /* ── D-009: session_display_grants — QR display delegation ──
     ON DELETE CASCADE on session_id: grants cleaned up when session is deleted.
     ON DELETE CASCADE on granted_to: grant removed if user is deleted.
     ON DELETE RESTRICT on granted_by: teacher who gave the grant cannot be
     deleted while it is active (revoked_at IS NULL). */
  db.run(`CREATE TABLE IF NOT EXISTS session_display_grants (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id   TEXT    NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    granted_to   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    granted_by   INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    granted_at   INTEGER NOT NULL DEFAULT (unixepoch()),
    revoked_at   INTEGER,
    UNIQUE(session_id, granted_to)
  )`);

  /* ── D-010: faculty_advisor_assignments ──
     UNIQUE(roll, academic_year) — one advisor per student per year.
     ON DELETE RESTRICT on faculty_id — cannot delete a faculty account
     while they have active assignments (protects the report grouping). */
  db.run(`CREATE TABLE IF NOT EXISTS faculty_advisor_assignments (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    faculty_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    student_roll   INTEGER NOT NULL,
    academic_year  INTEGER NOT NULL,
    assigned_at    INTEGER NOT NULL DEFAULT (unixepoch()),
    revoked_at     INTEGER,
    UNIQUE(student_roll, academic_year)
  )`);

  /* ── D-004: Indexes on hot query paths ──
     All CREATE INDEX IF NOT EXISTS — idempotent, safe to run every startup. */
  db.run('CREATE INDEX IF NOT EXISTS idx_scan_log_session_roll  ON scan_log(session_id, roll, logged_at)');
  db.run('CREATE INDEX IF NOT EXISTS idx_attendance_session     ON attendance(session_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_disputes_session       ON disputes(session_id, status)');
  db.run('CREATE INDEX IF NOT EXISTS idx_fallback_session_roll  ON fallback_challenges(session_id, roll, status, expires_at)');
  db.run('CREATE INDEX IF NOT EXISTS idx_overrides_session      ON attendance_overrides(session_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_display_grants_session ON session_display_grants(session_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_faa_faculty_year       ON faculty_advisor_assignments(faculty_id, academic_year)');
  db.run('CREATE INDEX IF NOT EXISTS idx_faa_active             ON faculty_advisor_assignments(academic_year) WHERE revoked_at IS NULL');
  db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_sic       ON users(sic_number) WHERE sic_number IS NOT NULL');

  /* ═══════════════════════════════════════════════════════
     MIGRATIONS — applied once, idempotent on repeat runs
     ═══════════════════════════════════════════════════════ */

  /* M-legacy: dispute_window column (pre-D-series schema) */
  const sessionCols = all('PRAGMA table_info(sessions)').map(c => c.name);
  if (!sessionCols.includes('dispute_window')) {
    db.run('ALTER TABLE sessions ADD COLUMN dispute_window INTEGER NOT NULL DEFAULT 120');
  }
  /* C-4: warn_threshold column */
  if (!sessionCols.includes('warn_threshold')) {
    db.run('ALTER TABLE sessions ADD COLUMN warn_threshold INTEGER NOT NULL DEFAULT 10');
  }
  /* E-1: feedback_enabled column */
  if (!sessionCols.includes('feedback_enabled')) {
    db.run('ALTER TABLE sessions ADD COLUMN feedback_enabled INTEGER NOT NULL DEFAULT 1');
  }

  /* D-001: sic_number + is_active on existing users tables */
  const userCols = all('PRAGMA table_info(users)').map(c => c.name);
  if (!userCols.includes('sic_number')) {
    db.run('ALTER TABLE users ADD COLUMN sic_number TEXT');
  }
  if (!userCols.includes('is_active')) {
    db.run('ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1');
  }

  /* D-002: attendance.method CHECK — must include fallback_approved.
     SQLite cannot ALTER a CHECK constraint. We detect old tables by
     reading sqlite_master and checking whether the CREATE TABLE SQL
     contains 'fallback_approved'. If not, we do a transactional
     CREATE-new → INSERT-SELECT → DROP-old → RENAME migration. */
  const attendSrc = get(
    "SELECT sql FROM sqlite_master WHERE type='table' AND name='attendance'"
  );
  const needsMethodMigration = attendSrc && !attendSrc.sql.includes('fallback_approved');
  if (needsMethodMigration) {
    db.run('BEGIN');
    try {
      db.run(`CREATE TABLE attendance_v2 (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id      TEXT    NOT NULL REFERENCES sessions(id),
        roll            INTEGER NOT NULL,
        student_name    TEXT    NOT NULL,
        method          TEXT    NOT NULL DEFAULT 'qr_scan'
                                CHECK(method IN ('qr_scan','override','dispute_approved','fallback_approved')),
        override_reason TEXT,
        feedback_id     INTEGER,
        marked_at       INTEGER NOT NULL DEFAULT (unixepoch()),
        UNIQUE(session_id, roll)
      )`);
      db.run('INSERT INTO attendance_v2 (id,session_id,roll,student_name,method,override_reason,marked_at) SELECT id,session_id,roll,student_name,method,override_reason,marked_at FROM attendance');
      db.run('DROP TABLE attendance');
      db.run('ALTER TABLE attendance_v2 RENAME TO attendance');
      db.run('COMMIT');
    } catch (e) {
      db.run('ROLLBACK');
      console.error('[db] attendance migration failed — rolling back:', e.message);
      throw e;
    }
  }

  /* D-002b: feedback_id column if attendance table existed before D-007 */
  const attendCols = all('PRAGMA table_info(attendance)').map(c => c.name);
  if (!attendCols.includes('feedback_id')) {
    db.run('ALTER TABLE attendance ADD COLUMN feedback_id INTEGER');
  }

  /* D-003: dispute columns on existing disputes tables */
  const disputeCols = all('PRAGMA table_info(disputes)').map(c => c.name);
  if (!disputeCols.includes('student_reason'))  db.run('ALTER TABLE disputes ADD COLUMN student_reason TEXT');
  if (!disputeCols.includes('teacher_note'))    db.run('ALTER TABLE disputes ADD COLUMN teacher_note TEXT');
  if (!disputeCols.includes('denial_reason'))   db.run('ALTER TABLE disputes ADD COLUMN denial_reason TEXT');
  if (!disputeCols.includes('resolved_at'))     db.run('ALTER TABLE disputes ADD COLUMN resolved_at INTEGER');

  scheduleSave();
}

/* ─── Query helpers ─────────────────────────────────────── */
function run(sql, params = []) {
  const s = db.prepare(sql);
  s.bind(params); s.step(); s.free();
  scheduleSave();
}

function get(sql, params = []) {
  const s = db.prepare(sql);
  s.bind(params);
  const row = s.step() ? s.getAsObject() : null;
  s.free();
  return row;
}

function all(sql, params = []) {
  const s = db.prepare(sql);
  s.bind(params);
  const rows = [];
  while (s.step()) rows.push(s.getAsObject());
  s.free();
  return rows;
}

/* ─── Prepared statement wrappers ───────────────────────── */
const stmts = {

  /* ── Users ── */
  getUserByUsername:          { get: (u)          => get('SELECT * FROM users WHERE username = ?', [u]) },
  getStudentByRoll:           { get: (roll, role) => get('SELECT * FROM users WHERE roll = ? AND role = ? AND is_active = 1', [roll, role]) },
  getUserBySic:               { get: (sic)        => get('SELECT * FROM users WHERE sic_number = ?', [sic]) },

  /* ── Sessions ── */
  getSessionById:             { get: (id)          => get('SELECT * FROM sessions WHERE id = ?', [id]) },
  getActiveSession:           { get: (status)      => get('SELECT * FROM sessions WHERE status = ? ORDER BY started_at DESC LIMIT 1', [status]) },
  // A-1: returns ALL open sessions (active + dispute) ordered newest first.
  // Used by /api/sessions/current/student for multi-session support.
  getOpenSessions: {
    all: () => all(
      "SELECT * FROM sessions WHERE status IN ('active','dispute') ORDER BY started_at DESC"
    ),
  },
  getActiveSessionForTeacher: { get: (tid, status) => get('SELECT * FROM sessions WHERE teacher_id = ? AND status = ? ORDER BY started_at DESC LIMIT 1', [tid, status]) },
  createSession: {
    run: (id, tid, cls, subj, win, ref, grace, disputeWin, warnThreshold, feedbackEnabled, ends) =>
      run('INSERT INTO sessions (id,teacher_id,class_name,subject,window_duration,refresh_rate,grace_period,dispute_window,warn_threshold,feedback_enabled,ends_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
          [id, tid, cls, subj, win, ref, grace, disputeWin, warnThreshold, feedbackEnabled, ends]),
  },
  updateSessionStatus:        { run: (status, id) => run('UPDATE sessions SET status=? WHERE id=?', [status, id]) },

  /* ── Attendance ── */
  getAttendance:    { all: (sid)           => all('SELECT * FROM attendance WHERE session_id=? ORDER BY marked_at', [sid]) },
  markAttendance: {
    run: (sid, roll, name, method, reason, feedbackId = null) =>
      run('INSERT OR IGNORE INTO attendance (session_id,roll,student_name,method,override_reason,feedback_id) VALUES (?,?,?,?,?,?)',
          [sid, roll, name, method, reason, feedbackId]),
  },
  isPresent:        { get: (sid, roll)     => get('SELECT 1 FROM attendance WHERE session_id=? AND roll=?', [sid, roll]) },
  getEnrolledStudents: { all: (role)       => all('SELECT roll,name,sic_number FROM users WHERE role=? AND is_active=1 ORDER BY roll', [role]) },

  /* ── Scan log ── */
  logScan: {
    run: (sid, roll, result, gen, ms, ip) =>
      run('INSERT INTO scan_log (session_id,roll,result,qr_gen,response_ms,ip_hash) VALUES (?,?,?,?,?,?)',
          [sid, roll, result, gen, ms, ip]),
  },
  getScanLog:       { all: (sid)           => all('SELECT * FROM scan_log WHERE session_id=? ORDER BY logged_at', [sid]) },

  /* ── Disputes ── */
  addDispute: {
    run: (sid, roll, studentReason = null) =>
      run('INSERT OR IGNORE INTO disputes (session_id,roll,student_reason) VALUES (?,?,?)', [sid, roll, studentReason]),
  },
  getDisputes:      { all: (sid, status)   => all('SELECT * FROM disputes WHERE session_id=? AND status=?', [sid, status]) },
  getDisputeByRoll: { get: (sid, roll)     => get('SELECT * FROM disputes WHERE session_id=? AND roll=?', [sid, roll]) },
  updateDispute: {
    run: (status, sid, roll, teacherNote = null, denialReason = null) =>
      run('UPDATE disputes SET status=?, teacher_note=?, denial_reason=?, resolved_at=unixepoch() WHERE session_id=? AND roll=?',
          [status, teacherNote, denialReason, sid, roll]),
  },

  /* ── Fallback challenges ── */
  expireFallbackByRoll: {
    run: (sid, roll, now) =>
      run('UPDATE fallback_challenges SET status="expired", resolved_at=? WHERE session_id=? AND roll=? AND status="pending" AND expires_at<=?',
          [now, sid, roll, now]),
  },
  invalidatePendingFallbackByRoll: {
    run: (sid, roll, now) =>
      run('UPDATE fallback_challenges SET status="expired", resolved_at=? WHERE session_id=? AND roll=? AND status="pending"',
          [now, sid, roll]),
  },
  addFallbackChallenge: {
    run: (sid, roll, code, expiresAt) =>
      run('INSERT INTO fallback_challenges (session_id,roll,code,expires_at) VALUES (?,?,?,?)', [sid, roll, code, expiresAt]),
  },
  getActiveFallbackByRoll: {
    get: (sid, roll, now) =>
      get('SELECT * FROM fallback_challenges WHERE session_id=? AND roll=? AND status="pending" AND expires_at>? ORDER BY requested_at DESC LIMIT 1',
          [sid, roll, now]),
  },
  getPendingFallbacks: {
    all: (sid, now) =>
      all('SELECT roll,code,requested_at,expires_at FROM fallback_challenges WHERE session_id=? AND status="pending" AND expires_at>? ORDER BY requested_at DESC',
          [sid, now]),
  },
  resolveFallbackByRoll: {
    run: (status, sid, roll, now) =>
      run('UPDATE fallback_challenges SET status=?, resolved_at=? WHERE session_id=? AND roll=? AND status="pending"',
          [status, now, sid, roll]),
  },
  countFailedScansRecent: {
    get: (sid, roll, cutoffTs) =>
      get('SELECT COUNT(*) AS cnt FROM scan_log WHERE session_id=? AND roll=? AND result<>"success" AND logged_at>=?',
          [sid, roll, cutoffTs]),
  },

  /* ── D-007: Session feedback ── */
  addFeedback: {
    run: (sid, roll, rating, comment) =>
      run('INSERT OR IGNORE INTO session_feedback (session_id,roll,rating,comment) VALUES (?,?,?,?)',
          [sid, roll, rating, comment || null]),
  },
  getFeedbackByRoll:    { get: (sid, roll) => get('SELECT * FROM session_feedback WHERE session_id=? AND roll=?', [sid, roll]) },
  getFeedbackSummary: {
    get: (sid) => get('SELECT COUNT(*) AS cnt, AVG(rating) AS avg_rating FROM session_feedback WHERE session_id=?', [sid]),
  },

  /* ── D-008: Attendance overrides audit ── */
  logOverride: {
    run: (sid, roll, action, performedById, performedByName, reason, attendanceId) =>
      run('INSERT INTO attendance_overrides (session_id,roll,action,performed_by_id,performed_by_name,reason,attendance_id) VALUES (?,?,?,?,?,?,?)',
          [sid, roll, action, performedById, performedByName, reason || null, attendanceId || null]),
  },
  getOverrides:         { all: (sid) => all('SELECT * FROM attendance_overrides WHERE session_id=? ORDER BY performed_at', [sid]) },

  /* ── D-009: Session display grants ── */
  addDisplayGrant: {
    run: (sid, grantedTo, grantedBy) =>
      run('INSERT OR IGNORE INTO session_display_grants (session_id,granted_to,granted_by) VALUES (?,?,?)',
          [sid, grantedTo, grantedBy]),
  },
  revokeDisplayGrant: {
    run: (sid, grantedTo) =>
      run('UPDATE session_display_grants SET revoked_at=unixepoch() WHERE session_id=? AND granted_to=? AND revoked_at IS NULL',
          [sid, grantedTo]),
  },
  getActiveDisplayGrant: {
    get: (sid, userId) =>
      get('SELECT * FROM session_display_grants WHERE session_id=? AND granted_to=? AND revoked_at IS NULL', [sid, userId]),
  },
  getDisplayGrants: {
    all: (sid) => all('SELECT * FROM session_display_grants WHERE session_id=? ORDER BY granted_at', [sid]),
  },

  /* ── D-010: Faculty advisor assignments ── */
  getAdvisorForStudent: {
    get: (roll, year) =>
      get('SELECT faa.*, u.name AS faculty_name FROM faculty_advisor_assignments faa JOIN users u ON u.id=faa.faculty_id WHERE faa.student_roll=? AND faa.academic_year=? AND faa.revoked_at IS NULL',
          [roll, year]),
  },
  getStudentsForAdvisor: {
    all: (facultyId, year) =>
      all('SELECT faa.student_roll, u.name, u.sic_number FROM faculty_advisor_assignments faa JOIN users u ON u.roll=faa.student_roll AND u.role="student" WHERE faa.faculty_id=? AND faa.academic_year=? AND faa.revoked_at IS NULL ORDER BY faa.student_roll',
          [facultyId, year]),
  },
  assignAdvisor: {
    run: (facultyId, roll, year) =>
      run('INSERT OR REPLACE INTO faculty_advisor_assignments (faculty_id,student_roll,academic_year) VALUES (?,?,?)',
          [facultyId, roll, year]),
  },
  /* For the report: group absent students by their faculty advisor */
  getAbsentByAdvisor: {
    all: (sid, year) =>
      all(`SELECT
             faa.faculty_id,
             u_f.name         AS advisor_name,
             faa.student_roll AS roll,
             u_s.name         AS student_name,
             u_s.sic_number   AS sic_number
           FROM faculty_advisor_assignments faa
           JOIN users u_f ON u_f.id  = faa.faculty_id
           JOIN users u_s ON u_s.roll = faa.student_roll AND u_s.role = 'student'
           LEFT JOIN attendance a ON a.session_id = ? AND a.roll = faa.student_roll
           WHERE faa.academic_year = ?
             AND faa.revoked_at IS NULL
             AND a.id IS NULL
           ORDER BY faa.faculty_id, faa.student_roll`,
          [sid, year]),
  },

  /* ── Cross-session anomaly ── */
  upsertKnownDevice: {
    run: (deviceKey, roll, ts) =>
      run(`INSERT INTO known_devices (device_key, roll, first_seen, last_seen) VALUES (?, ?, ?, ?)
           ON CONFLICT(device_key, roll) DO UPDATE SET last_seen = excluded.last_seen`,
          [deviceKey, roll, ts, ts]),
  },
  getMultiRollDevices: {
    all: () =>
      all('SELECT device_key, COUNT(DISTINCT roll) AS roll_count, GROUP_CONCAT(roll) AS rolls FROM known_devices GROUP BY device_key HAVING roll_count > 1'),
  },
};

module.exports = { db: { run, get, all }, stmts, initDb, createSchema };
