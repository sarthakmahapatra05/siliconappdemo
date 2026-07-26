import { Hono } from "hono";
import { one, many, run } from "../db/index.ts";
import { uuid, getUser, isHost, ok, err } from "../lib/utils.ts";

const library = new Hono();

// ── Middleware: require host role ─────────────────────────────────────────────
library.use("*", async (c, next) => {
  const userId = c.req.header("x-user-id") ?? c.req.query("userId");
  const user = getUser(userId ?? null);
  if (!user) return err("Unknown user", 401);
  if (!isHost(user.role)) return err("Only hosts can access the question library", 403);
  c.set("user" as never, user);
  await next();
});

// ── GET /library — browse host's questions ────────────────────────────────────
library.get("/", (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;
  const category = c.req.query("category");
  const eventId = c.req.query("event_id");
  const q = c.req.query("q"); // full-text search on body

  let sql = `SELECT * FROM quiz_questions WHERE host_id = ? AND is_deleted = 0`;
  const params: unknown[] = [user!.id];

  if (category) {
    sql += ` AND LOWER(category) LIKE ?`;
    params.push(`%${category.toLowerCase()}%`);
  }
  if (eventId) {
    sql += ` AND event_id = ?`;
    params.push(eventId);
  }
  if (q) {
    sql += ` AND LOWER(body) LIKE ?`;
    params.push(`%${q.toLowerCase()}%`);
  }

  sql += ` ORDER BY created_at DESC`;

  const questions = many<Record<string, unknown>>(sql, params);
  return ok({ questions, count: questions.length });
});

// ── POST /library — add question manually ─────────────────────────────────────
library.post("/", async (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;

  const { body: qBody, options, correct_option_id, explanation, category, event_id } = body as Record<string, string>;

  if (!qBody) return err("body is required");
  if (!options) return err("options is required (JSON array string)");
  if (!correct_option_id) return err("correct_option_id is required");
  if (!category) return err("category is required");

  // Validate options is parseable JSON array
  try {
    const parsed = JSON.parse(options);
    if (!Array.isArray(parsed) || parsed.length < 2) {
      return err("options must be a JSON array with at least 2 items");
    }
  } catch {
    return err("options must be valid JSON");
  }

  const id = uuid();
  run(
    `INSERT INTO quiz_questions (id, host_id, category, event_id, body, options, correct_option_id, explanation, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'library')`,
    [id, user!.id, category, event_id ?? null, qBody, options, correct_option_id, explanation ?? null]
  );

  return ok({ id });
});

// ── PATCH /library/:qid — edit question ──────────────────────────────────────
library.patch("/:qid", async (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;
  const { qid } = c.req.param();

  const existing = one<{ host_id: string }>(
    "SELECT host_id FROM quiz_questions WHERE id = ? AND is_deleted = 0", [qid]
  );
  if (!existing) return err("Question not found", 404);
  if (existing.host_id !== user!.id) return err("Not your question", 403);

  const body = await c.req.json().catch(() => ({})) as Record<string, string>;
  const fields: string[] = [];
  const params: unknown[] = [];

  if (body.body)              { fields.push("body = ?");              params.push(body.body); }
  if (body.options)           { fields.push("options = ?");           params.push(body.options); }
  if (body.correct_option_id) { fields.push("correct_option_id = ?"); params.push(body.correct_option_id); }
  if (body.explanation)       { fields.push("explanation = ?");       params.push(body.explanation); }
  if (body.category)          { fields.push("category = ?");          params.push(body.category); }

  if (fields.length === 0) return err("No updatable fields provided");

  params.push(qid);
  run(`UPDATE quiz_questions SET ${fields.join(", ")} WHERE id = ?`, params);

  return ok({ id: qid, updated: fields.length });
});

// ── DELETE /library/:qid — soft delete ───────────────────────────────────────
library.delete("/:qid", (c) => {
  const user = c.get("user" as never) as ReturnType<typeof getUser>;
  const { qid } = c.req.param();

  const existing = one<{ host_id: string }>(
    "SELECT host_id FROM quiz_questions WHERE id = ? AND is_deleted = 0", [qid]
  );
  if (!existing) return err("Question not found", 404);
  if (existing.host_id !== user!.id) return err("Not your question", 403);

  run("UPDATE quiz_questions SET is_deleted = 1 WHERE id = ?", [qid]);
  return ok({ id: qid, deleted: true });
});

export default library;
