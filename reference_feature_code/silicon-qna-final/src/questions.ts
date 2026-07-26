import { Hono } from "hono";
import db from "./db.ts";
import { requireAuth } from "./auth.ts";
import { publishEvent } from "./valkey.ts";
import { checkUpvoteRateLimit } from "./ratelimit.ts";  // FIX #11: shared limiter
import type { SessionUser } from "./auth.ts";

const questions = new Hono();

// ── Helpers ───────────────────────────────────────────────────────────────────
function genId(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function genAnonId() {
  return "Anon#" + crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
}

// Shape a question row for public consumption.
// Security contract:
//   - askedBy + anonId → ONLY sent when callerRole === "admin"
//   - isOwner (bool)   → safe to expose; tells the poster "this is yours" without
//                        revealing the actual user ID to anyone else. It's computed
//                        server-side from asked_by === callerId and never sends
//                        asked_by to a non-admin client, even implicitly.
//   - asked_by column  → always queried (needed for isOwner and admin path) but
//                        NEVER included in the base shape returned to non-admins.
function shapeQuestion(row: Record<string, unknown>, callerRole: string, callerId: string) {
  const base = {
    id:         row.id,
    body:       row.body,
    tag:        row.tag,
    upvotes:    row.upvotes,
    hasUpvoted: row.has_upvoted === 1,
    answerCount:row.answer_count,
    createdAt:  (row.created_at as number) * 1000,
    isResolved: row.is_resolved === 1,
    isOwner:    row.asked_by === callerId,  // only meaningful server-side, safe to expose
  };
  if (callerRole === "admin") {
    return { ...base, askedBy: row.asked_by, anonId: row.anon_id };
  }
  return base;
}

// ── GET /api/questions ────────────────────────────────────────────────────────
questions.get("/", requireAuth, (c) => {
  const user    = c.get("user") as SessionUser;
  const tab     = c.req.query("tab")  || "trending";
  const tag     = c.req.query("tag")  || "all";

  // FIX #12: Number("abc") = NaN; NaN coerces to 0 in SQLite silently.
  // Explicitly reject NaN and clamp to safe bounds.
  const rawLimit  = Number(c.req.query("limit")  ?? 50);
  const rawOffset = Number(c.req.query("offset") ?? 0);
  const limit  = Number.isFinite(rawLimit)  ? Math.min(Math.max(rawLimit,  1), 100) : 50;
  const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0)                : 0;

  let where = "1=1";
  const params: unknown[] = [];

  if (tag !== "all") {
    where += " AND q.tag = ?";
    params.push(tag);
  }
  if (tab === "unanswered") {
    where += " AND (SELECT COUNT(*) FROM answers WHERE question_id = q.id) = 0";
  } else if (tab === "resolved") {
    where += " AND (SELECT COUNT(*) FROM answers WHERE question_id = q.id AND is_official = 1) > 0";
  } else if (tab === "mine") {
    where += " AND q.asked_by = ?";
    params.push(user.id);
  }

  let order = "q.created_at DESC";
  if (tab === "trending") {
    order = "(q.upvotes * 2 + (SELECT COUNT(*) FROM answers WHERE question_id = q.id)) DESC, q.created_at DESC";
  }

  const rows = db.query(`
    SELECT
      q.id, q.body, q.tag, q.upvotes, q.asked_by, q.anon_id, q.created_at,
      (SELECT COUNT(*) FROM answers       WHERE question_id = q.id)                       AS answer_count,
      (SELECT COUNT(*) FROM answers       WHERE question_id = q.id AND is_official = 1)   AS is_resolved,
      (SELECT COUNT(*) FROM question_upvotes WHERE question_id = q.id AND user_id = ?)    AS has_upvoted
    FROM questions q
    WHERE ${where}
    ORDER BY ${order}
    LIMIT ? OFFSET ?
  `).all(user.id, ...params, limit, offset) as Record<string, unknown>[];

  return c.json(rows.map(r => shapeQuestion(r, user.role, user.id)));
});

// ── GET /api/questions/:id ────────────────────────────────────────────────────
questions.get("/:id", requireAuth, (c) => {
  const user = c.get("user") as SessionUser;
  const row  = db.query(`
    SELECT
      q.id, q.body, q.tag, q.upvotes, q.asked_by, q.anon_id, q.created_at,
      (SELECT COUNT(*) FROM answers WHERE question_id = q.id)                          AS answer_count,
      (SELECT COUNT(*) FROM answers WHERE question_id = q.id AND is_official = 1)      AS is_resolved,
      (SELECT COUNT(*) FROM question_upvotes WHERE question_id = q.id AND user_id = ?) AS has_upvoted
    FROM questions q WHERE q.id = ?
  `).get(user.id, c.req.param("id")) as Record<string, unknown> | null;

  if (!row) return c.json({ error: "Not found" }, 404);
  return c.json(shapeQuestion(row, user.role, user.id));
});

// ── POST /api/questions ───────────────────────────────────────────────────────
questions.post("/", requireAuth, async (c) => {
  const user = c.get("user") as SessionUser;

  let body: string, tag: string;
  try {
    ({ body, tag } = await c.req.json());
  } catch {
    return c.json({ error: "Invalid request body" }, 400);  // FIX #4 applied here too
  }

  if (!body?.trim())            return c.json({ error: "body required" }, 400);
  // FIX #8: field-level length cap — content-length header can be absent or spoofed
  if (body.trim().length > 2000) return c.json({ error: "Question body too long (max 2000 chars)" }, 422);

  const validTags = ["Academics","Hostel","Clubs","Events","Fees","General","Tech"];
  const safeTag   = validTags.includes(tag) ? tag : "General";

  const id     = genId("q");
  const anonId = genAnonId();

  db.query(
    "INSERT INTO questions (id, body, tag, asked_by, anon_id) VALUES (?, ?, ?, ?, ?)"
  ).run(id, body.trim(), safeTag, user.id, anonId);

  const newQ = db.query(`
    SELECT q.id, q.body, q.tag, q.upvotes, q.asked_by, q.anon_id, q.created_at,
      0 AS answer_count, 0 AS is_resolved, 0 AS has_upvoted
    FROM questions q WHERE q.id = ?
  `).get(id) as Record<string, unknown>;

  // Publish to Valkey — public shape (no askedBy for non-admins)
  await publishEvent({
    type: "new_question",
    payload: shapeQuestion(newQ, "student", user.id), // public shape
  });

  return c.json(shapeQuestion(newQ, user.role, user.id), 201);
});

// ── POST /api/questions/:id/upvote ────────────────────────────────────────────
questions.post("/:id/upvote", requireAuth, async (c) => {
  const user = c.get("user") as SessionUser;
  const qid  = c.req.param("id");

  // FIX #11: enforce sliding-window rate limit before touching the DB
  if (!checkUpvoteRateLimit(user.id)) {
    return c.json({ error: "Too many upvotes — slow down" }, 429);
  }

  const exists = db.query("SELECT id FROM questions WHERE id = ?").get(qid);
  if (!exists) return c.json({ error: "Not found" }, 404);

  // FIX #3: all three operations (check → insert/delete → count update) run in
  // a single transaction. Concurrent requests for the same user/question are
  // serialised by SQLite's write lock — no double-insert, no count drift.
  const result = db.transaction(() => {
    const already = db.query(
      "SELECT 1 FROM question_upvotes WHERE question_id = ? AND user_id = ?"
    ).get(qid, user.id);

    if (already) {
      db.query("DELETE FROM question_upvotes WHERE question_id = ? AND user_id = ?").run(qid, user.id);
    } else {
      db.query("INSERT OR IGNORE INTO question_upvotes VALUES (?, ?)").run(qid, user.id);
    }

    db.query(
      "UPDATE questions SET upvotes = (SELECT COUNT(*) FROM question_upvotes WHERE question_id = ?) WHERE id = ?"
    ).run(qid, qid);

    const updated = db.query("SELECT upvotes FROM questions WHERE id = ?").get(qid) as { upvotes: number };
    return { upvotes: updated.upvotes, wasUpvoted: !already };
  })();

  await publishEvent({
    type: "upvote_update",
    payload: { targetType: "question", id: qid, upvotes: result.upvotes },
  });

  return c.json({ upvotes: result.upvotes, hasUpvoted: result.wasUpvoted });
});

export default questions;
