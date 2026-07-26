import { Hono } from "hono";
import { one, many, run } from "../db/index.ts";
import { setSessionMeta, getSessionMeta, patchSessionMeta, getParticipantCount } from "../lib/valkey.ts";
import { uuid, generateSessionCode, getUser, isHost, nowIso, ok, err } from "../lib/utils.ts";

const sessions = new Hono();

// ── Middleware: require host role ─────────────────────────────────────────────
sessions.use("*", async (c, next) => {
  const userId = c.req.header("x-user-id") ?? c.req.query("userId");
  const user = getUser(userId ?? null);
  if (!user) return err("Unknown user — pass x-user-id header", 401);
  if (!isHost(user.role)) return err("Only hosts can access session management", 403);
  c.set("user" as never, user);
  await next();
});

// ── POST /sessions — create a new session ─────────────────────────────────────
sessions.post("/", async (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;

  const {
    title,
    category,
    event_id,
    attendx_session_id,       // M3/Decision 5: class-mode quiz
    allowed_program_ids,      // F2: optional cohort filter (comma-separated in demo)
    leaderboard_reveal_top_n = 5,
  } = body;

  if (!title || typeof title !== "string") return err("title is required");
  if (!category || typeof category !== "string") return err("category is required");

  const id = uuid();

  // Decision 4: app-side session code generation — intentional.
  // PgBouncer transaction-mode compatible. Collision retry loop.
  let session_code = "";
  const MAX_ATTEMPTS = 5;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const candidate = generateSessionCode();
    const existing = one<{ id: string }>(
      "SELECT id FROM quiz_sessions WHERE session_code = ?", [candidate]
    );
    if (!existing) { session_code = candidate; break; }
    console.warn(`Session code collision on ${candidate} (attempt ${attempt + 1}) — retrying`);
  }
  if (!session_code) return err("Failed to generate unique session code — please retry", 500);

  run(
    `INSERT INTO quiz_sessions
       (id, host_id, event_id, attendx_session_id, title, category,
        session_code, allowed_program_ids, leaderboard_reveal_top_n)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id, user!.id,
      event_id           ?? null,
      attendx_session_id ?? null,
      title, category, session_code,
      allowed_program_ids ?? null,
      leaderboard_reveal_top_n,
    ]
  );

  // Seed Valkey meta
  await setSessionMeta(session_code, {
    session_id:        id,
    host_id:           user!.id,
    status:            "waiting",
    current_sq_id:     "",
    total_questions:   "0",
    leaderboard_top_n: String(leaderboard_reveal_top_n),
  });

  return ok({ id, session_code });
});

// ── GET /sessions/:id — session detail + question queue ───────────────────────
sessions.get("/:id", async (c) => {
  const { id } = c.req.param();
  const session = one<Record<string, unknown>>(
    "SELECT * FROM quiz_sessions WHERE id = ?", [id]
  );
  if (!session) return err("Session not found", 404);

  const questions = many<Record<string, unknown>>(
    `SELECT sqq.*, qq.body, qq.options, qq.correct_option_id, qq.explanation
     FROM quiz_session_questions sqq
     JOIN quiz_questions qq ON qq.id = sqq.question_id
     WHERE sqq.session_id = ?
     ORDER BY sqq.position ASC`,
    [id]
  );

  const participantCount = session.session_code
    ? await getParticipantCount(session.session_code as string)
    : 0;

  return ok({ ...session, questions, participantCount });
});

// ── PATCH /sessions/:id/status — transition session status ────────────────────
sessions.patch("/:id/status", async (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;
  const { id } = c.req.param();
  const body = await c.req.json().catch(() => ({})) as { status?: string };

  const session = one<{ status: string; host_id: string; session_code: string }>(
    "SELECT status, host_id, session_code FROM quiz_sessions WHERE id = ?", [id]
  );
  if (!session) return err("Session not found", 404);
  if (session.host_id !== user!.id) return err("Not your session", 403);

  const { status } = body;

  // L8 — active→ended is intentionally blocked here.
  // Ending a session must go through the WS END_SESSION event, which runs
  // scoring, participant rank writes, injected-question flush, and the
  // SESSION_END broadcast. Allowing REST to do it bypasses all of that.
  const validTransitions: Record<string, string> = {
    waiting: "active",
    // "active" → "ended" is NOT listed — use WS END_SESSION instead
  };
  if (!status || validTransitions[session.status] !== status) {
    if (session.status === "active" && status === "ended") {
      return err("Use the WebSocket END_SESSION event to end an active session — REST cannot run the scoring pipeline", 400);
    }
    return err(`Invalid transition: ${session.status} → ${status}`);
  }

  const now = nowIso();
  if (status === "active") {
    run("UPDATE quiz_sessions SET status = 'active', started_at = ? WHERE id = ?", [now, id]);
  } else {
    run("UPDATE quiz_sessions SET status = 'ended', ended_at = ? WHERE id = ?", [now, id]);
  }

  // Sync status to Valkey atomically
  const meta = await getSessionMeta(session.session_code);
  if (meta) await patchSessionMeta(session.session_code, "status", status!);

  return ok({ id, status });
});

// ── POST /sessions/:id/questions — add question to queue ─────────────────────
sessions.post("/:id/questions", async (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;
  const { id } = c.req.param();
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;

  const session = one<{ host_id: string; status: string }>(
    "SELECT host_id, status FROM quiz_sessions WHERE id = ?", [id]
  );
  if (!session) return err("Session not found", 404);
  if (session.host_id !== user!.id) return err("Not your session", 403);
  if (session.status === "ended") return err("Session already ended");

  // Find next position
  const last = one<{ max_pos: number | null }>(
    "SELECT MAX(position) as max_pos FROM quiz_session_questions WHERE session_id = ?", [id]
  );
  const position = (last?.max_pos ?? -1) + 1;

  let questionId = body.question_id as string | undefined;

  // If no existing question_id, create a new injected question
  if (!questionId) {
    const { body: qBody, options, correct_option_id, explanation } = body as Record<string, string>;
    if (!qBody || !options || !correct_option_id) {
      return err("Provide question_id (library) or body+options+correct_option_id (inject)");
    }
    questionId = uuid();

    // Get session category for the library flush
    const sess = one<{ category: string; event_id: string | null }>(
      "SELECT category, event_id FROM quiz_sessions WHERE id = ?", [id]
    );

    run(
      `INSERT INTO quiz_questions (id, host_id, category, event_id, body, options, correct_option_id, explanation, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'injected')`,
      [questionId, user!.id, sess!.category, sess!.event_id ?? null, qBody, options, correct_option_id, explanation ?? null]
    );
  } else {
    // Verify question belongs to this host
    const q = one<{ id: string }>(
      "SELECT id FROM quiz_questions WHERE id = ? AND host_id = ? AND is_deleted = 0",
      [questionId, user!.id]
    );
    if (!q) return err("Question not found in your library");
  }

  const sqId = uuid();
  run(
    `INSERT INTO quiz_session_questions (id, session_id, question_id, position)
     VALUES (?, ?, ?, ?)`,
    [sqId, id, questionId, position]
  );

  // Update total_questions in Valkey atomically
  const sess2 = one<{ session_code: string }>("SELECT session_code FROM quiz_sessions WHERE id = ?", [id]);
  if (sess2) {
    const hasMeta = await getSessionMeta(sess2.session_code);
    if (hasMeta) await patchSessionMeta(sess2.session_code, "total_questions", String(position + 1));
  }

  return ok({ sq_id: sqId, position });
});

// ── PATCH /sessions/:id/questions/:sqid — skip or reorder ─────────────────────
sessions.patch("/:id/questions/:sqid", async (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;
  const { id, sqid } = c.req.param();
  const body = await c.req.json().catch(() => ({})) as { action?: string };

  const session = one<{ host_id: string }>("SELECT host_id FROM quiz_sessions WHERE id = ?", [id]);
  if (!session) return err("Session not found", 404);
  if (session.host_id !== user!.id) return err("Not your session", 403);

  if (body.action === "skip") {
    run(
      "UPDATE quiz_session_questions SET status = 'skipped' WHERE id = ? AND session_id = ?",
      [sqid, id]
    );
    return ok({ sq_id: sqid, status: "skipped" });
  }

  return err("Unknown action — supported: skip");
});

// ── GET /sessions/:id/participants — list joined students with names ──────────
// Used by host client on WS reconnect to repopulate the participant list (U4)
sessions.get("/:id/participants", (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;
  const { id } = c.req.param();

  const session = one<{ host_id: string }>(
    "SELECT host_id FROM quiz_sessions WHERE id = ?", [id]
  );
  if (!session) return err("Session not found", 404);
  if (session.host_id !== user!.id) return err("Not your session", 403);

  const participants = many<{ student_id: string; student_name: string; joined_at: string }>(
    `SELECT qp.student_id, u.name as student_name, qp.joined_at
     FROM quiz_participants qp
     JOIN users u ON u.id = qp.student_id
     WHERE qp.session_id = ?
     ORDER BY qp.joined_at ASC`,
    [id]
  );

  return ok(participants);
});

// ── GET /sessions/:id/analytics — post-session stats ─────────────────────────
sessions.get("/:id/analytics", async (c) => {
  const { id } = c.req.param();

  const questions = many<Record<string, unknown>>(
    `SELECT sqq.id, sqq.position, sqq.status, qq.body,
            COUNT(qa.id) as total_answers,
            SUM(CASE WHEN qa.is_correct = 1 THEN 1 ELSE 0 END) as correct_answers,
            AVG(qa.time_taken_ms) as avg_time_ms
     FROM quiz_session_questions sqq
     JOIN quiz_questions qq ON qq.id = sqq.question_id
     LEFT JOIN quiz_answers qa ON qa.session_question_id = sqq.id
     WHERE sqq.session_id = ?
     GROUP BY sqq.id
     ORDER BY sqq.position ASC`,
    [id]
  );

  const participants = one<{ count: number }>(
    "SELECT COUNT(*) as count FROM quiz_participants WHERE session_id = ?", [id]
  );

  return ok({ questions, total_participants: participants?.count ?? 0 });
});

export default sessions;
