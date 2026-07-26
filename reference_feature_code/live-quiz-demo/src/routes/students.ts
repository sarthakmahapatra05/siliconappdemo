import { Hono } from "hono";
import { one, many } from "../db/index.ts";
import { getUser, isHost, ok, err } from "../lib/utils.ts";

const students = new Hono();

// ── Middleware: require any authenticated user ─────────────────────────────────
students.use("*", async (c, next) => {
  const userId = c.req.header("x-user-id") ?? c.req.query("userId");
  const user = getUser(userId ?? null);
  if (!user) return err("Unknown user", 401);
  c.set("user" as never, user);
  await next();
});

// ── GET /students/active — F3: discover all currently active/waiting sessions ──
// F3 Decision: Option A for demo — returns all open sessions so students can
// discover them without needing the session code (e.g. missed FCM push).
// Production (Option C): also filter by student's program/cohort.
// Note for production: add FCM host notification when first student joins (F6/Option B).
students.get("/active", (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;

  // Hosts see sessions they own; students see all open sessions (F3 demo behaviour).
  // In production, filter by cohort (allowed_program_ids check).
  let sql: string;
  let params: unknown[];

  if (isHost(user!.role)) {
    sql = `
      SELECT s.id, s.title, s.category, s.session_code, s.status,
             s.started_at, s.created_at,
             s.event_id, s.attendx_session_id, s.allowed_program_ids,
             (SELECT COUNT(*) FROM quiz_participants WHERE session_id = s.id) as participant_count
      FROM quiz_sessions s
      WHERE s.host_id = ? AND s.status IN ('waiting','active')
      ORDER BY s.created_at DESC`;
    params = [user!.id];
  } else {
    sql = `
      SELECT s.id, s.title, s.category, s.session_code, s.status,
             s.started_at, s.created_at,
             s.event_id, s.attendx_session_id,
             (SELECT COUNT(*) FROM quiz_participants WHERE session_id = s.id) as participant_count
      FROM quiz_sessions s
      WHERE s.status IN ('waiting','active')
      ORDER BY s.created_at DESC`;
    params = [];
  }

  const sessions = many<Record<string, unknown>>(sql, params);
  return ok({ sessions });
});

// ── GET /students/my-active — F4: rejoin prompt after app kill ────────────────
// F4 Decision: Option A for demo backend.
// Returns the active/waiting session this student has already joined, if any.
// Flutter calls this on app open; if a session is returned, shows a "Rejoin?" banner.
// Production (Option C): combine with SharedPreferences in Flutter for instant UI,
// then verify with this endpoint as the authoritative source.
students.get("/my-active", (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;

  const session = one<Record<string, unknown>>(
    `SELECT s.id, s.title, s.category, s.session_code, s.status,
            s.started_at, s.event_id, s.attendx_session_id,
            qp.joined_at
     FROM quiz_sessions s
     JOIN quiz_participants qp ON qp.session_id = s.id
     WHERE qp.student_id = ? AND s.status IN ('waiting','active')
     ORDER BY qp.joined_at DESC
     LIMIT 1`,
    [user!.id]
  );

  // Returns null if student is not currently in any active session.
  // Flutter uses this to decide whether to show the "Rejoin?" banner.
  return ok(session ?? null);
});

// ── GET /students/result/:sessionId — per-session result ─────────────────────
// F5 Decision: Option A — results are permanent. No expiry.
// quiz_participants and quiz_answers rows are retained indefinitely.
// Gamification hook (Option C follow-on): wire point_events insert in
// handleSessionEnd when gamification tables are activated.
students.get("/result/:sessionId", (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;
  const { sessionId } = c.req.param();

  const participation = one<Record<string, unknown>>(
    `SELECT p.final_score, p.final_rank, p.joined_at,
            s.title, s.category, s.session_code,
            (SELECT COUNT(*) FROM quiz_participants WHERE session_id = s.id) as total_participants
     FROM quiz_participants p
     JOIN quiz_sessions s ON s.id = p.session_id
     WHERE p.session_id = ? AND p.student_id = ?`,
    [sessionId, user!.id]
  );

  if (!participation) return err("You did not participate in this session", 404);

  // Full question-by-question breakdown — permanent, always available (F5).
  const breakdown = many<Record<string, unknown>>(
    `SELECT sqq.position, qq.body, qq.options, qq.correct_option_id, qq.explanation,
            qa.selected_option_id, qa.is_correct, qa.time_taken_ms
     FROM quiz_session_questions sqq
     JOIN quiz_questions qq ON qq.id = sqq.question_id
     LEFT JOIN quiz_answers qa ON qa.session_question_id = sqq.id AND qa.student_id = ?
     WHERE sqq.session_id = ? AND sqq.status != 'skipped'
     ORDER BY sqq.position ASC`,
    [user!.id, sessionId]
  );

  return ok({ ...participation, breakdown });
});

// ── GET /students/history — list of sessions student participated in ───────────
// F5: results are permanent — history grows indefinitely, never pruned.
students.get("/history", (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;

  const history = many<Record<string, unknown>>(
    `SELECT s.id, s.title, s.category, s.session_code, s.ended_at,
            s.event_id, s.attendx_session_id,
            p.final_score, p.final_rank, p.joined_at,
            (SELECT COUNT(*) FROM quiz_participants WHERE session_id = s.id) as total_participants
     FROM quiz_participants p
     JOIN quiz_sessions s ON s.id = p.session_id
     WHERE p.student_id = ?
     ORDER BY p.joined_at DESC`,
    [user!.id]
  );

  return ok({ history });
});

export default students;
