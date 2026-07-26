import { Hono } from "hono";
import db from "./db.ts";
import { requireAuth } from "./auth.ts";
import { publishEvent } from "./valkey.ts";
import { checkUpvoteRateLimit } from "./ratelimit.ts";  // FIX #11: shared limiter
import type { SessionUser } from "./auth.ts";

const answers = new Hono();

function genId(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function shapeAnswer(row: Record<string, unknown>, callerId: string) {
  return {
    id:          row.id,
    questionId:  row.question_id,
    body:        row.body,
    answeredBy:  row.answered_by_name,
    role:        row.answered_by_role,
    isOfficial:  row.is_official === 1,
    upvotes:     row.upvotes,
    hasUpvoted:  row.has_upvoted === 1,
    createdAt:   (row.created_at as number) * 1000,
    isMine:      row.answered_by === callerId,
  };
}

// ── GET /api/answers?questionId=xxx ──────────────────────────────────────────
answers.get("/", requireAuth, (c) => {
  const user = c.get("user") as SessionUser;
  const qid  = c.req.query("questionId");
  if (!qid) return c.json({ error: "questionId required" }, 400);

  const rows = db.query(`
    SELECT
      a.id, a.question_id, a.body, a.answered_by, a.is_official, a.upvotes, a.created_at,
      u.name  AS answered_by_name,
      u.role  AS answered_by_role,
      (SELECT COUNT(*) FROM answer_upvotes WHERE answer_id = a.id AND user_id = ?) AS has_upvoted
    FROM answers a
    JOIN users u ON u.id = a.answered_by
    WHERE a.question_id = ?
    ORDER BY a.is_official DESC, a.upvotes DESC, a.created_at ASC
  `).all(user.id, qid) as Record<string, unknown>[];

  return c.json(rows.map(r => shapeAnswer(r, user.id)));
});

// ── POST /api/answers ─────────────────────────────────────────────────────────
answers.post("/", requireAuth, async (c) => {
  const user = c.get("user") as SessionUser;

  let questionId: string, body: string;
  try {
    ({ questionId, body } = await c.req.json());
  } catch {
    return c.json({ error: "Invalid request body" }, 400);  // FIX #4 applied here too
  }

  if (!questionId || !body?.trim()) return c.json({ error: "questionId and body required" }, 400);
  // FIX #8: answers capped at 4000 chars — longer than questions, faculty may write detailed responses
  if (body.trim().length > 4000)    return c.json({ error: "Answer body too long (max 4000 chars)" }, 422);

  const qExists = db.query("SELECT id FROM questions WHERE id = ?").get(questionId);
  if (!qExists) return c.json({ error: "Question not found" }, 404);

  const id = genId("a");
  db.query(
    "INSERT INTO answers (id, question_id, body, answered_by) VALUES (?, ?, ?, ?)"
  ).run(id, questionId, body.trim(), user.id);

  const row = db.query(`
    SELECT a.id, a.question_id, a.body, a.answered_by, a.is_official, a.upvotes, a.created_at,
      u.name AS answered_by_name, u.role AS answered_by_role,
      0 AS has_upvoted
    FROM answers a JOIN users u ON u.id = a.answered_by
    WHERE a.id = ?
  `).get(id) as Record<string, unknown>;

  const shaped = shapeAnswer(row, user.id);

  await publishEvent({ type: "new_answer", payload: shaped });

  return c.json(shaped, 201);
});

// ── POST /api/answers/:id/upvote ──────────────────────────────────────────────
answers.post("/:id/upvote", requireAuth, async (c) => {
  const user = c.get("user") as SessionUser;
  const aid  = c.req.param("id");

  // FIX #11: same shared bucket as question upvotes — interleaved abuse is caught
  if (!checkUpvoteRateLimit(user.id)) {
    return c.json({ error: "Too many upvotes — slow down" }, 429);
  }

  const exists = db.query("SELECT id FROM answers WHERE id = ?").get(aid);
  if (!exists) return c.json({ error: "Not found" }, 404);

  // FIX #3: same transaction pattern as question upvote
  const result = db.transaction(() => {
    const already = db.query(
      "SELECT 1 FROM answer_upvotes WHERE answer_id = ? AND user_id = ?"
    ).get(aid, user.id);

    if (already) {
      db.query("DELETE FROM answer_upvotes WHERE answer_id = ? AND user_id = ?").run(aid, user.id);
    } else {
      db.query("INSERT OR IGNORE INTO answer_upvotes VALUES (?, ?)").run(aid, user.id);
    }

    db.query(
      "UPDATE answers SET upvotes = (SELECT COUNT(*) FROM answer_upvotes WHERE answer_id = ?) WHERE id = ?"
    ).run(aid, aid);

    const updated = db.query("SELECT upvotes FROM answers WHERE id = ?").get(aid) as { upvotes: number };
    return { upvotes: updated.upvotes, wasUpvoted: !already };
  })();

  await publishEvent({
    type: "upvote_update",
    payload: { targetType: "answer", id: aid, upvotes: result.upvotes },
  });

  return c.json({ upvotes: result.upvotes, hasUpvoted: result.wasUpvoted });
});

// ── PATCH /api/answers/:id/official  (teacher/club/admin only) ────────────────
answers.patch("/:id/official", requireAuth, async (c) => {
  const user = c.get("user") as SessionUser;
  if (!["teacher", "club", "admin"].includes(user.role))
    return c.json({ error: "Forbidden" }, 403);

  const aid = c.req.param("id");

  // FIX #12: existence check BEFORE the UPDATE — not after — so we never run
  // a silent no-op UPDATE on a nonexistent row before returning 404.
  const existing = db.query("SELECT id FROM answers WHERE id = ?").get(aid);
  if (!existing) return c.json({ error: "Not found" }, 404);

  let isOfficial: boolean;
  try {
    ({ isOfficial } = await c.req.json());
  } catch {
    return c.json({ error: "Invalid request body" }, 400);
  }

  db.query("UPDATE answers SET is_official = ? WHERE id = ?").run(isOfficial ? 1 : 0, aid);

  const row = db.query(`
    SELECT a.id, a.question_id, a.body, a.answered_by, a.is_official, a.upvotes, a.created_at,
      u.name AS answered_by_name, u.role AS answered_by_role, 0 AS has_upvoted
    FROM answers a JOIN users u ON u.id = a.answered_by WHERE a.id = ?
  `).get(aid) as Record<string, unknown>;

  await publishEvent({ type: "new_answer", payload: shapeAnswer(row, user.id) });

  return c.json(shapeAnswer(row, user.id));
});

export default answers;
