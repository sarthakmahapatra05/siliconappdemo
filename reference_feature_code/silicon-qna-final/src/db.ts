import { Database } from "bun:sqlite";
import { mkdirSync } from "fs";   // FIX #1: hoisted — import must precede all executable code
import path from "path";

const DB_PATH = path.join(import.meta.dir, "../data/qna.db");

// Ensure data dir exists
mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH, { create: true });

// ── WAL mode for concurrent reads ─────────────────────────────────────────────
db.exec(`PRAGMA journal_mode = WAL;`);
db.exec(`PRAGMA foreign_keys = ON;`);

// ── Schema ────────────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    role       TEXT NOT NULL CHECK(role IN ('student','teacher','club','admin')),
    password   TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS questions (
    id         TEXT PRIMARY KEY,
    body       TEXT NOT NULL,
    tag        TEXT NOT NULL DEFAULT 'General',
    asked_by   TEXT NOT NULL REFERENCES users(id),
    anon_id    TEXT NOT NULL,
    upvotes    INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS question_upvotes (
    question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    user_id     TEXT NOT NULL REFERENCES users(id)     ON DELETE CASCADE,
    PRIMARY KEY (question_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS answers (
    id          TEXT PRIMARY KEY,
    question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    body        TEXT NOT NULL,
    answered_by TEXT NOT NULL REFERENCES users(id),
    is_official INTEGER NOT NULL DEFAULT 0,
    upvotes     INTEGER NOT NULL DEFAULT 0,
    created_at  INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS answer_upvotes (
    answer_id TEXT NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
    user_id   TEXT NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
    PRIMARY KEY (answer_id, user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_questions_tag        ON questions(tag);
  CREATE INDEX IF NOT EXISTS idx_questions_created_at ON questions(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_answers_question_id  ON answers(question_id);
`);

// ── Seed demo users if empty ──────────────────────────────────────────────────
const existing = db.query("SELECT COUNT(*) as c FROM users").get() as { c: number };
if (existing.c === 0) {
  // Passwords are plain "password" for demo — in prod use bcrypt
  const users = [
    { $id: "u_admin",   $name: "Admin",          $role: "admin",   $password: "password" },
    { $id: "u_teacher", $name: "Dr. Priya Nair", $role: "teacher", $password: "password" },
    { $id: "u_club",    $name: "Aniket Verma",   $role: "club",    $password: "password" },
    { $id: "u_student", $name: "Rahul S.",        $role: "student", $password: "password" },
  ];
  const insertUser = db.prepare(
    "INSERT INTO users (id, name, role, password) VALUES ($id, $name, $role, $password)"
  );
  for (const u of users) insertUser.run(u);

  // Seed questions — FIX #7: distributed across all four users.
  // Previously all 5 questions had asked_by = "u_student", so every user
  // logged in as u_student saw "Your question" on all cards, misleading testers.
  // Now each role owns at least one question to exercise the badge correctly.
  const qs = [
    { $id: "q_1", $body: "What documents do I need to submit during induction week for hostel allotment?",  $tag: "Hostel",    $asked_by: "u_student", $anon_id: "Anon#A1B2C3D4", $created_at: Math.floor(Date.now()/1000) - 3600*5  },
    { $id: "q_2", $body: "Is the robotics club open to first-year students or do you need prior experience?",$tag: "Clubs",     $asked_by: "u_student", $anon_id: "Anon#E5F6G7H8", $created_at: Math.floor(Date.now()/1000) - 3600*8  },
    { $id: "q_3", $body: "Will the mess timings change after the first week of induction?",                  $tag: "Hostel",    $asked_by: "u_teacher", $anon_id: "Anon#I9J0K1L2", $created_at: Math.floor(Date.now()/1000) - 3600*12 },
    { $id: "q_4", $body: "How do we access the VPN for the institute's research papers and journals?",       $tag: "Academics", $asked_by: "u_club",    $anon_id: "Anon#M3N4O5P6", $created_at: Math.floor(Date.now()/1000) - 3600*20 },
    { $id: "q_5", $body: "Are inter-hostel sports events held during the induction period?",                 $tag: "Events",    $asked_by: "u_admin",   $anon_id: "Anon#Q7R8S9T0", $created_at: Math.floor(Date.now()/1000) - 3600*2  },
  ];
  const insertQ = db.prepare(
    "INSERT INTO questions (id, body, tag, asked_by, anon_id, created_at) VALUES ($id, $body, $tag, $asked_by, $anon_id, $created_at)"
  );
  for (const q of qs) insertQ.run(q);

  // Seed answers
  const ans = [
    { $id: "a_1", $question_id: "q_1", $body: "You need your original allotment letter, a valid ID proof (Aadhaar preferred), and two passport-size photographs. Keep photocopies handy.", $answered_by: "u_teacher", $is_official: 1, $created_at: Math.floor(Date.now()/1000) - 3600*4 },
    { $id: "a_2", $question_id: "q_1", $body: "Also carry your fee payment receipt — they asked for it last year unexpectedly.", $answered_by: "u_student", $is_official: 0, $created_at: Math.floor(Date.now()/1000) - 3600*3 },
    { $id: "a_3", $question_id: "q_2", $body: "Absolutely open to first years! We prefer freshers with curiosity over experience. Show up to the open house on Day 3.", $answered_by: "u_club", $is_official: 1, $created_at: Math.floor(Date.now()/1000) - 3600*7 },
    { $id: "a_4", $question_id: "q_4", $body: "Go to vpn.iitm.ac.in, use your institute credentials. Works on OpenVPN client. Once connected, access any journal through the library portal.", $answered_by: "u_admin", $is_official: 1, $created_at: Math.floor(Date.now()/1000) - 3600*18 },
  ];
  const insertA = db.prepare(
    "INSERT INTO answers (id, question_id, body, answered_by, is_official, created_at) VALUES ($id, $question_id, $body, $answered_by, $is_official, $created_at)"
  );
  for (const a of ans) insertA.run(a);

  // Seed some upvotes
  const insertQU = db.prepare("INSERT OR IGNORE INTO question_upvotes VALUES ($question_id, $user_id)");
  [["q_1","u_admin"],["q_1","u_teacher"],["q_2","u_student"],["q_4","u_club"],["q_4","u_teacher"]].forEach(
    ([question_id, user_id]) => insertQU.run({ $question_id: question_id, $user_id: user_id })
  );
  db.exec(`
    UPDATE questions SET upvotes = (SELECT COUNT(*) FROM question_upvotes WHERE question_id = questions.id);
  `);

  console.log("[db] Seeded demo data");
}

export default db;
