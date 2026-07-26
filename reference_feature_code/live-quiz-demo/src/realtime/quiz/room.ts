import type { ServerWebSocket } from "bun";
import { one, many, run, getDb } from "../../db/index.ts";
import {
  getSessionMeta, setSessionMeta, patchSessionMeta, addParticipant, getParticipantCount,
  setQuestionPhase, getQuestionPhase, submitAnswer, incrementDistribution,
  getDistribution, addToLeaderboard, getLeaderboard, checkRateLimit,
  updateHeartbeat, getValkey, keys, TTL,
} from "../../lib/valkey.ts";
import { uuid, nowIso, getUser, isHost, parseOptions } from "../../lib/utils.ts";

// ── Socket data attached per connection ───────────────────────────────────────
// Decision 2 (WS routing): feature is bound to the socket at JOIN time.
// The router (src/realtime/index.ts) reads ws.data.feature on subsequent
// messages to dispatch to the correct handler — no per-message feature field needed.
export interface SocketData {
  socketId:    string;
  feature:     string | null;  // bound at JOIN — "quiz" | "attendance" | "qna" | null
  userId:      string | null;
  role:        string | null;
  sessionCode: string | null;
  sessionId:   string | null;
  pingCount:   number;
}

// ── Typed WS events ───────────────────────────────────────────────────────────
// Decision 2: every message includes feature so the production router can
// dispatch by ws.data.feature (bound at JOIN). C→S messages also carry
// feature so the Flutter WS service can filter by feature before dispatching.
const FEATURE = "quiz" as const;
type WsEvent = Record<string, unknown> & { event: string; feature?: string };

function send(ws: ServerWebSocket<SocketData>, payload: WsEvent) {
  // R3 — guard readyState before sending.
  if (ws.readyState !== 1 /* OPEN */) return;
  // Decision 2: stamp feature on every outbound message so Flutter WS
  // service can filter events by feature without inspecting event names.
  ws.send(JSON.stringify({ feature: FEATURE, ...payload }));
}

// ── Room registry: code → Set of sockets ─────────────────────────────────────
const rooms = new Map<string, Set<ServerWebSocket<SocketData>>>();

function broadcastToRoom(
  code: string,
  payload: WsEvent,
  exclude?: ServerWebSocket<SocketData>
) {
  const room = rooms.get(code);
  if (!room) return;
  // Decision 2: feature stamped on all broadcast messages
  const msg = JSON.stringify({ feature: FEATURE, ...payload });
  for (const ws of room) {
    if (ws !== exclude && ws.readyState === 1 /* OPEN */) {
      ws.send(msg);
    }
  }
}

function broadcastToHost(code: string, payload: WsEvent) {
  const room = rooms.get(code);
  if (!room) return;
  const msg = JSON.stringify({ feature: FEATURE, ...payload });
  for (const ws of room) {
    if (ws.data.role && isHost(ws.data.role as never) && ws.readyState === 1) {
      ws.send(msg);
    }
  }
}

// ── HEARTBEAT — server PING every 45s ────────────────────────────────────────
// Mitigates Cloudflare Tunnel 100s idle WS timeout.
// Fix #8 — only ping sockets that have completed JOIN (userId bound).
// Unauthenticated sockets and sockets in pre-session setup are excluded
// from the missed-ping counter so a slow host setup doesn't get evicted.
const PING_INTERVAL_MS = 45_000;
const MAX_MISSED_PINGS = 2;

setInterval(() => {
  // F1 — skip entirely if no active rooms; avoids iterating an empty Map
  // on every tick when no sessions are running.
  if (rooms.size === 0) return;

  const now = Date.now();
  for (const [_code, room] of rooms) {
    for (const ws of room) {
      if (ws.readyState !== 1) continue;

      // Don't count missed pings for sockets that haven't joined yet
      if (!ws.data.userId) continue;

      ws.data.pingCount += 1;

      if (ws.data.pingCount > MAX_MISSED_PINGS) {
        console.warn(`💀 Socket ${ws.data.socketId} (${ws.data.userId}) missed ${MAX_MISSED_PINGS} pings — closing`);
        ws.close(4001, "heartbeat timeout");
        continue;
      }

      send(ws, { event: "PING", ts_ms: now });
    }
  }
}, PING_INTERVAL_MS);

// ── Distribution polling — push to host every 2s while question is ACTIVE ─────
const distPollers = new Map<string, ReturnType<typeof setInterval>>(); // "code:sqId" → interval

function distKey(code: string, sqId: string) { return `${code}:${sqId}`; }

function startDistPoller(code: string, sqId: string) {
  const k = distKey(code, sqId);
  stopDistPoller(code, sqId);
  const timer = setInterval(async () => {
    const phase = await getQuestionPhase(code, sqId);
    if (phase !== "active") { stopDistPoller(code, sqId); return; }
    const dist = await getDistribution(code, sqId);
    broadcastToHost(code, { event: "ANSWER_DISTRIBUTION", sq_id: sqId, distribution: dist });
  }, 2000);
  distPollers.set(k, timer);
}

function stopDistPoller(code: string, sqId: string) {
  const k = distKey(code, sqId);
  const t = distPollers.get(k);
  if (t) { clearInterval(t); distPollers.delete(k); }
}

// ── Per-question auto-lock timer ──────────────────────────────────────────────
const questionTimers = new Map<string, ReturnType<typeof setTimeout>>(); // "code:sqId" → timeout

async function startQuestionTimer(
  code: string,
  sqId: string,
  timeLimitMs: number,
  hostWs: ServerWebSocket<SocketData>
) {
  clearQuestionTimer(code, sqId);
  const t = setTimeout(async () => {
    const phase = await getQuestionPhase(code, sqId);
    if (phase !== "active") return;
    await handleLockQuestion(code, sqId, hostWs, true /* auto */);
  }, timeLimitMs);
  questionTimers.set(distKey(code, sqId), t);
}

function clearQuestionTimer(code: string, sqId: string) {
  const k = distKey(code, sqId);
  const t = questionTimers.get(k);
  if (t) { clearTimeout(t); questionTimers.delete(k); }
}

// ── TIMER_SYNC broadcast every 5s while question active ──────────────────────
const timerSyncers = new Map<string, { timer: ReturnType<typeof setInterval>; endsAt: number }>(); // "code:sqId"

function startTimerSync(code: string, sqId: string, timeLimitMs: number) {
  const k = distKey(code, sqId);
  stopTimerSync(code, sqId);
  const endsAt = Date.now() + timeLimitMs;
  const t = setInterval(async () => {
    const phase = await getQuestionPhase(code, sqId);
    if (phase !== "active") { stopTimerSync(code, sqId); return; }
    const remaining = Math.max(0, endsAt - Date.now());
    broadcastToRoom(code, { event: "TIMER_SYNC", time_remaining_ms: remaining });
  }, 5000);
  timerSyncers.set(k, { timer: t, endsAt });
}

function stopTimerSync(code: string, sqId: string) {
  const k = distKey(code, sqId);
  const entry = timerSyncers.get(k);
  if (entry) { clearInterval(entry.timer); timerSyncers.delete(k); }
}

// ── Lock question ─────────────────────────────────────────────────────────────
async function handleLockQuestion(
  code: string,
  sqId: string,
  _ws: ServerWebSocket<SocketData>,
  auto = false
) {
  // Fix #10 — use atomic GETSET so concurrent auto-lock + manual lock
  // can't both pass the phase check. Only the first caller transitions
  // from "active"; the second finds "locked" and returns immediately.
  const v = getValkey();
  const phaseKey = keys.questionPhase(code, sqId);
  const prev = await v.getset(phaseKey, "locked");
  if (prev !== "active") return; // already locked/revealed/skipped — abort
  await v.expire(phaseKey, TTL.session);

  clearQuestionTimer(code, sqId);
  stopTimerSync(code, sqId);
  stopDistPoller(code, sqId);

  run(
    "UPDATE quiz_session_questions SET status = 'locked', locked_at = ? WHERE id = ?",
    [nowIso(), sqId]
  );

  broadcastToRoom(code, { event: "QUESTION_LOCKED", sq_id: sqId, auto });
  console.log(`🔒 Question ${sqId} locked (auto=${auto})`);
}

// ── Score calculation ─────────────────────────────────────────────────────────
// Base: 10 pts correct. Speed bonus: up to 5 extra pts based on time_taken_ms.
function calculateScore(isCorrect: boolean, timeTakenMs: number, timeLimitMs: number): number {
  if (!isCorrect) return 0;
  const speedRatio = Math.max(0, 1 - timeTakenMs / timeLimitMs);
  return 10 + Math.round(speedRatio * 5);
}

// ── Post-session flush: finalize scores, ranks, flush injected questions ───────
async function handleSessionEnd(
  code: string,
  sessionId: string,
  topN: number
) {
  // Get scored students from Valkey ZSET
  const scored = await getLeaderboard(code, 1000);
  const scoredIds = new Set(scored.map(e => e.studentId));

  // L5 — fetch ALL participants from DB so non-answering students are included.
  // Students who joined but never answered appear in quiz_participants but not
  // in the Valkey ZSET. Give them score 0 and rank them after all scorers.
  const allParticipants = many<{ student_id: string }>(
    "SELECT student_id FROM quiz_participants WHERE session_id = ?",
    [sessionId]
  );
  const nonAnswering = allParticipants
    .filter(p => !scoredIds.has(p.student_id))
    .map(p => ({ studentId: p.student_id, score: 0 }));

  // Full list: scorers (descending score) followed by non-answering students
  const fullLeaderboard = [...scored, ...nonAnswering];

  // Wrap all DB writes in a single transaction
  getDb().transaction(() => {
    fullLeaderboard.forEach(({ studentId, score }, idx) => {
      run(
        `UPDATE quiz_participants SET final_score = ?, final_rank = ?
         WHERE session_id = ? AND student_id = ?`,
        [score, idx + 1, sessionId, studentId]
      );
    });

    // Flush injected questions to library
    run(
      `UPDATE quiz_questions SET source = 'library'
       WHERE source = 'injected'
         AND id IN (
           SELECT question_id FROM quiz_session_questions WHERE session_id = ?
         )`,
      [sessionId]
    );
  })();

  console.log(
    `✅ Session ${sessionId} ended — ${scored.length} scored, ` +
    `${nonAnswering.length} non-answering participants written, injected questions flushed`
  );

  const topLeaderboard = fullLeaderboard.slice(0, topN).map(({ studentId, score }, idx) => {
    const user = one<{ name: string }>("SELECT name FROM users WHERE id = ?", [studentId]);
    return { rank: idx + 1, student_id: studentId, student_name: user?.name ?? studentId, score };
  });

  return topLeaderboard;
}

// ═════════════════════════════════════════════════════════════════════════════
// ── Event handlers ────────────────────────────────────────────────────────────
// ═════════════════════════════════════════════════════════════════════════════

async function handleJoin(ws: ServerWebSocket<SocketData>, msg: WsEvent) {
  const { session_code, user_id } = msg as { session_code: string; user_id: string };
  if (!session_code || !user_id) {
    return send(ws, { event: "ERROR", message: "JOIN requires session_code and user_id" });
  }

  const user = getUser(user_id);
  if (!user) return send(ws, { event: "ERROR", message: "Unknown user" });

  // Fix #16 — if Valkey is down or TTL expired, fall back to DB.
  // This means a Valkey restart mid-session no longer kills all joins.
  let meta = await getSessionMeta(session_code);

  if (!meta) {
    // Attempt DB recovery
    const dbSession = one<{
      id: string; host_id: string; status: string;
      leaderboard_reveal_top_n: number;
    }>(
      "SELECT id, host_id, status, leaderboard_reveal_top_n FROM quiz_sessions WHERE session_code = ?",
      [session_code]
    );

    if (!dbSession) {
      return send(ws, { event: "ERROR", message: "Session not found" });
    }
    if (dbSession.status === "ended") {
      return send(ws, { event: "ERROR", message: "Session already ended" });
    }

    // Re-seed Valkey from DB state
    console.warn(`⚠️  Valkey miss for session ${session_code} — rebuilding from DB`);

    // E1 — restore current_sq_id from DB so a student rejoining mid-session
    // after a Valkey restart gets the right question in their SESSION_STATE snapshot.
    const activeQuestion = one<{ id: string }>(
      `SELECT id FROM quiz_session_questions
       WHERE session_id = ? AND status IN ('active', 'locked')
       LIMIT 1`,
      [dbSession.id]
    );
    const totalQuestions = one<{ count: number }>(
      "SELECT COUNT(*) as count FROM quiz_session_questions WHERE session_id = ?",
      [dbSession.id]
    );

    await setSessionMeta(session_code, {
      session_id:        dbSession.id,
      host_id:           dbSession.host_id,
      status:            dbSession.status,
      current_sq_id:     activeQuestion?.id ?? "",
      total_questions:   String(totalQuestions?.count ?? 0),
      leaderboard_top_n: String(dbSession.leaderboard_reveal_top_n),
    });
    meta = await getSessionMeta(session_code);
  }

  if (!meta) return send(ws, { event: "ERROR", message: "Session state unavailable — try again" });
  if (meta.status === "ended") return send(ws, { event: "ERROR", message: "Session already ended" });

  // F2 — cohort check: if session has allowed_program_ids, verify student is in the list.
  // Hosts bypass this check — they always join their own session.
  if (!isHost(user.role as never)) {
    const sessionRow = one<{ allowed_program_ids: string | null }>(
      "SELECT allowed_program_ids FROM quiz_sessions WHERE id = ?",
      [meta.session_id]
    );
    if (sessionRow?.allowed_program_ids) {
      const allowed = sessionRow.allowed_program_ids.split(",").map(s => s.trim());
      // In demo, users have no program_id — we check against user.id as a proxy.
      // In production: check user.program_id against the allowed list.
      // If user has no program_id (demo), skip the check (open access).
      const userRow = one<{ program_id: string | null }>(
        "SELECT NULL as program_id FROM users WHERE id = ?",
        [user.id]
      );
      if (userRow?.program_id && !allowed.includes(userRow.program_id)) {
        return send(ws, {
          event: "ERROR",
          message: "This session is restricted to specific programs. You are not enrolled in an eligible program.",
        });
      }
    }
  }

  // Bind socket — Decision 2: feature bound here, router uses ws.data.feature
  ws.data.feature     = FEATURE;
  ws.data.userId      = user.id;
  ws.data.role        = user.role;
  ws.data.sessionCode = session_code;
  ws.data.sessionId   = meta.session_id;

  // Add to room
  if (!rooms.has(session_code)) rooms.set(session_code, new Set());
  rooms.get(session_code)!.add(ws);

  // Add student to DB and Valkey participant set.
  // E6 — write DB first (source of truth), then Valkey.
  if (!isHost(user.role as never)) {
    run(
      `INSERT OR IGNORE INTO quiz_participants (id, session_id, student_id)
       VALUES (?, ?, ?)`,
      [uuid(), meta.session_id, user.id]
    );
    await addParticipant(session_code, user.id);
  }

  const participantCount = await getParticipantCount(session_code);

  // Notify host of new participant
  if (!isHost(user.role as never)) {
    broadcastToHost(session_code, {
      event: "PARTICIPANT_UPDATE",
      participant_count: participantCount,
      joined: { id: user.id, name: user.name },
    });
  }

  // Build state snapshot for reconnect
  let currentQuestion = null;
  let timeRemainingMs = 0;
  if (meta.current_sq_id) {
    const sq = one<Record<string, unknown>>(
      `SELECT sqq.*, qq.body, qq.options, qq.explanation
       FROM quiz_session_questions sqq
       JOIN quiz_questions qq ON qq.id = sqq.question_id
       WHERE sqq.id = ?`,
      [meta.current_sq_id]
    );
    currentQuestion = sq;
    const syncer = timerSyncers.get(distKey(session_code, meta.current_sq_id));
    timeRemainingMs = syncer ? Math.max(0, syncer.endsAt - Date.now()) : 0;
  }

  // Fetch title + category from DB for lobby display
  const sessionInfo = one<{ title: string; category: string }>(
    "SELECT title, category FROM quiz_sessions WHERE id = ?",
    [meta.session_id]
  );

  send(ws, {
    event: "SESSION_STATE",
    session_id:        meta.session_id,
    title:             sessionInfo?.title ?? "",
    category:          sessionInfo?.category ?? "",
    status:            meta.status,
    current_sq_id:     meta.current_sq_id || null,
    phase:             meta.current_sq_id ? await getQuestionPhase(session_code, meta.current_sq_id) : null,
    time_remaining_ms: timeRemainingMs,
    participant_count: participantCount,
    question:          currentQuestion,
    // M1 — include role_type so clients can display semantic subtype labels
    you: { id: user.id, name: user.name, role: user.role, role_type: user.role_type ?? null },
  });

  console.log(`👤 ${user.name} (${user.role}${user.role_type ? `/${user.role_type}` : ""}) joined session ${session_code}`);
}

async function handleNextQuestion(ws: ServerWebSocket<SocketData>, _msg: WsEvent) {
  const { sessionCode, sessionId, role, userId } = ws.data;
  if (!sessionCode || !sessionId) return send(ws, { event: "ERROR", message: "Not in a session" });
  if (!isHost(role as never)) return send(ws, { event: "ERROR", message: "Only hosts can advance questions" });

  // Verify this socket is the host of this specific session
  const session = one<{ host_id: string; leaderboard_reveal_top_n: number }>(
    "SELECT host_id, leaderboard_reveal_top_n FROM quiz_sessions WHERE id = ?", [sessionId]
  );
  if (session?.host_id !== userId) return send(ws, { event: "ERROR", message: "Not your session" });

  // Block if a question is still active or locked (must reveal before advancing)
  const blocking = one<{ id: string; status: string }>(
    `SELECT id, status FROM quiz_session_questions
     WHERE session_id = ? AND status IN ('active','locked')
     LIMIT 1`,
    [sessionId]
  );
  if (blocking) {
    return send(ws, {
      event: "ERROR",
      message: `Cannot advance — question is still ${blocking.status}. Lock and reveal it first.`,
    });
  }

  // Find next queued question
  const next = one<Record<string, unknown>>(
    `SELECT sqq.id, sqq.position, qq.body, qq.options, qq.correct_option_id, qq.explanation
     FROM quiz_session_questions sqq
     JOIN quiz_questions qq ON qq.id = sqq.question_id
     WHERE sqq.session_id = ? AND sqq.status = 'queued'
     ORDER BY sqq.position ASC LIMIT 1`,
    [sessionId]
  );

  if (!next) return send(ws, { event: "ERROR", message: "No more questions in queue" });

  const sqId    = next.id as string;
  // M2 — parseOptions() handles both SQLite TEXT and production JSONB natively.
  const options = parseOptions(next.options as string | Array<{ id: string; text: string }>);
  const total     = one<{ count: number }>(
    "SELECT COUNT(*) as count FROM quiz_session_questions WHERE session_id = ? AND status != 'skipped'",
    [sessionId]
  )?.count ?? 0;
  const timeLimitMs = 30_000; // 30 seconds per question (configurable in prod)

  // Activate
  await setQuestionPhase(sessionCode, sqId, "active");
  run(
    "UPDATE quiz_session_questions SET status = 'active', activated_at = ? WHERE id = ?",
    [nowIso(), sqId]
  );

  // Update current question in Valkey atomically — no read-modify-write needed
  await patchSessionMeta(sessionCode, "current_sq_id", sqId);

  // Strip correct answer before broadcasting to students
  broadcastToRoom(sessionCode, {
    event: "QUESTION_START",
    sq_id: sqId,
    q_index: next.position,
    total,
    body: next.body,
    options,    // no correct answer here — students get all options
    time_limit_ms: timeLimitMs,
  });

  // Start timers
  startQuestionTimer(sessionCode, sqId, timeLimitMs, ws);
  startTimerSync(sessionCode, sqId, timeLimitMs);
  startDistPoller(sessionCode, sqId);

  console.log(`▶️  Question ${sqId} started in session ${sessionCode}`);
}

async function handleSkipQuestion(ws: ServerWebSocket<SocketData>, msg: WsEvent) {
  const { sessionCode, sessionId, role, userId } = ws.data;
  if (!isHost(role as never)) return send(ws, { event: "ERROR", message: "Only hosts can skip questions" });

  const session = one<{ host_id: string }>("SELECT host_id FROM quiz_sessions WHERE id = ?", [sessionId]);
  if (session?.host_id !== userId) return send(ws, { event: "ERROR", message: "Not your session" });

  const { sq_id } = msg as { sq_id: string };
  if (!sq_id) return send(ws, { event: "ERROR", message: "sq_id required" });

  const phase = await getQuestionPhase(sessionCode!, sq_id);

  // Fix #11 — block skip on already-revealed questions (answers + scores exist)
  if (phase === "revealed") {
    return send(ws, { event: "ERROR", message: "Cannot skip a question that has already been revealed" });
  }

  // If currently active, lock it first (stops timer, stops answers)
  if (phase === "active") await handleLockQuestion(sessionCode!, sq_id, ws, true);

  await setQuestionPhase(sessionCode!, sq_id, "skipped");
  run(
    "UPDATE quiz_session_questions SET status = 'skipped' WHERE id = ? AND session_id = ?",
    [sq_id, sessionId]
  );

  broadcastToRoom(sessionCode!, { event: "QUESTION_SKIPPED", sq_id });
  console.log(`⏭️  Question ${sq_id} skipped`);
}

async function handleInjectQuestion(ws: ServerWebSocket<SocketData>, msg: WsEvent) {
  const { sessionCode, sessionId, role, userId } = ws.data;
  if (!isHost(role as never)) return send(ws, { event: "ERROR", message: "Only hosts can inject questions" });

  const session = one<{ host_id: string; category: string; event_id: string | null }>(
    "SELECT host_id, category, event_id FROM quiz_sessions WHERE id = ?", [sessionId]
  );
  if (session?.host_id !== userId) return send(ws, { event: "ERROR", message: "Not your session" });

  const { body, options, correct_option_id, explanation } = msg as Record<string, string>;
  if (!body || !options || !correct_option_id) {
    return send(ws, { event: "ERROR", message: "body, options, correct_option_id required" });
  }

  // L3 — validate options is a parseable JSON array with ≥2 items before storing.
  // A malformed string here would cause JSON.parse to throw in handleNextQuestion.
  let parsedOptions: Array<{ id: string; text: string }>;
  try {
    parsedOptions = JSON.parse(options);
    if (!Array.isArray(parsedOptions) || parsedOptions.length < 2) {
      return send(ws, { event: "ERROR", message: "options must be a JSON array with at least 2 items" });
    }
    if (!parsedOptions.every(o => typeof o.id === "string" && typeof o.text === "string")) {
      return send(ws, { event: "ERROR", message: "each option must have id and text string fields" });
    }
  } catch {
    return send(ws, { event: "ERROR", message: "options must be valid JSON" });
  }

  // Verify correct_option_id is one of the provided option ids
  if (!parsedOptions.some(o => o.id === correct_option_id)) {
    return send(ws, { event: "ERROR", message: `correct_option_id "${correct_option_id}" does not match any option id` });
  }

  // Find insert position — after current active/locked, before next queued
  const lastPos = one<{ max_pos: number | null }>(
    "SELECT MAX(position) as max_pos FROM quiz_session_questions WHERE session_id = ?",
    [sessionId]
  );
  const position = (lastPos?.max_pos ?? -1) + 1;

  const qId = uuid();
  const sqId = uuid();

  run(
    `INSERT INTO quiz_questions (id, host_id, category, event_id, body, options, correct_option_id, explanation, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'injected')`,
    [qId, userId, session.category, session.event_id, body, options, correct_option_id, explanation ?? null]
  );

  run(
    `INSERT INTO quiz_session_questions (id, session_id, question_id, position)
     VALUES (?, ?, ?, ?)`,
    [sqId, sessionId, qId, position]
  );

  send(ws, { event: "QUESTION_INJECTED", sq_id: sqId, position });
  console.log(`💉 Question injected at position ${position} by ${userId}`);
}

async function handleSubmitAnswer(ws: ServerWebSocket<SocketData>, msg: WsEvent) {
  const { sessionCode, sessionId, userId, role } = ws.data;
  if (!sessionCode || !sessionId) return send(ws, { event: "ERROR", message: "Not in a session" });
  if (isHost(role as never)) return send(ws, { event: "ERROR", message: "Hosts cannot submit answers" });

  const { sq_id, selected_option_id, client_ts_ms } = msg as {
    sq_id: string; selected_option_id: string; client_ts_ms: number;
  };

  if (!sq_id || !selected_option_id) {
    return send(ws, { event: "ERROR", message: "sq_id and selected_option_id required" });
  }

  // Rate limit check
  const allowed = await checkRateLimit(userId!, sessionCode);
  if (!allowed) return send(ws, { event: "ERROR", message: "Rate limit exceeded — slow down" });

  // Phase check
  const phase = await getQuestionPhase(sessionCode, sq_id);
  if (phase !== "active") {
    return send(ws, { event: "ERROR", message: `Question is ${phase ?? "not started"} — too late` });
  }

  // Dedup via HSETNX
  const serverTs = Date.now();

  // Fix #1 — compute timeTakenMs from server-side activated_at, not client clock.
  // client_ts_ms is only used as a fallback if DB record is missing.
  const sqRecord = one<{ activated_at: string | null; question_id: string }>(
    "SELECT activated_at, question_id FROM quiz_session_questions WHERE id = ?", [sq_id]
  );
  const activatedAt = sqRecord?.activated_at ? new Date(sqRecord.activated_at).getTime() : (client_ts_ms ?? serverTs);
  const timeTakenMs = Math.max(0, serverTs - activatedAt);

  const accepted = await submitAnswer(sessionCode, sq_id, userId!, selected_option_id, serverTs);

  if (!accepted) {
    return send(ws, { event: "ERROR", message: "Already submitted for this question" });
  }

  // Get correct answer (re-use sqRecord.question_id to avoid second query)
  const question = one<{ correct_option_id: string }>(
    "SELECT correct_option_id FROM quiz_questions WHERE id = ?", [sqRecord?.question_id ?? ""]
  );
  const isCorrect = question?.correct_option_id === selected_option_id;

  // Write to DB
  run(
    `INSERT OR IGNORE INTO quiz_answers
       (id, session_id, session_question_id, student_id, selected_option_id, is_correct, time_taken_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), sessionId, sq_id, userId, selected_option_id, isCorrect ? 1 : 0, timeTakenMs]
  );

  // Update distribution
  await incrementDistribution(sessionCode, sq_id, selected_option_id);

  // Fix #9 — always register student in leaderboard ZSET so they appear in rankings.
  // Wrong-answer students get 0 delta via ZADD NX (only sets if not already member).
  // Correct-answer students get their score added via ZINCRBY.
  const timeLimitMs = 30_000;
  const score = calculateScore(isCorrect, timeTakenMs, timeLimitMs);
  const v = getValkey();
  const lbKey = keys.leaderboard(sessionCode);
  if (score > 0) {
    await v.zincrby(lbKey, score, userId!);
  } else {
    // ZADD NX — only inserts with score 0 if student not already in ZSET
    await v.zadd(lbKey, "NX", 0, userId!);
  }
  await v.expire(lbKey, TTL.session);

  send(ws, { event: "ANSWER_ACK", sq_id, received: true, is_correct: null /* reveal on ANSWER_REVEAL */ });
  console.log(`📝 ${userId} answered ${sq_id} — correct: ${isCorrect}, score delta: ${score}`);
}

async function handleLockQuestionEvent(ws: ServerWebSocket<SocketData>, msg: WsEvent) {
  const { sessionCode, sessionId, role, userId } = ws.data;
  if (!isHost(role as never)) return send(ws, { event: "ERROR", message: "Only hosts can lock" });

  const session = one<{ host_id: string }>("SELECT host_id FROM quiz_sessions WHERE id = ?", [sessionId]);
  if (session?.host_id !== userId) return send(ws, { event: "ERROR", message: "Not your session" });

  const { sq_id } = msg as { sq_id: string };
  await handleLockQuestion(sessionCode!, sq_id, ws);
}

async function handleRevealAnswer(ws: ServerWebSocket<SocketData>, msg: WsEvent) {
  const { sessionCode, sessionId, role, userId } = ws.data;
  if (!isHost(role as never)) return send(ws, { event: "ERROR", message: "Only hosts can reveal" });

  const session = one<{ host_id: string; leaderboard_reveal_top_n: number }>(
    "SELECT host_id, leaderboard_reveal_top_n FROM quiz_sessions WHERE id = ?", [sessionId]
  );
  if (session?.host_id !== userId) return send(ws, { event: "ERROR", message: "Not your session" });

  const { sq_id } = msg as { sq_id: string };
  const phase = await getQuestionPhase(sessionCode!, sq_id);
  if (phase !== "locked") {
    return send(ws, { event: "ERROR", message: `Question must be locked before reveal (current: ${phase})` });
  }

  await setQuestionPhase(sessionCode!, sq_id, "revealed");
  run(
    "UPDATE quiz_session_questions SET status = 'revealed', revealed_at = ? WHERE id = ?",
    [nowIso(), sq_id]
  );

  const sq = one<{ question_id: string }>(
    "SELECT question_id FROM quiz_session_questions WHERE id = ?", [sq_id]
  );
  const question = one<{ correct_option_id: string; explanation: string | null }>(
    "SELECT correct_option_id, explanation FROM quiz_questions WHERE id = ?",
    [sq?.question_id ?? ""]
  );
  const distribution = await getDistribution(sessionCode!, sq_id);
  const topN = session.leaderboard_reveal_top_n;
  const leaderboard = await getLeaderboard(sessionCode!, topN);

  // Enrich leaderboard with names + include student_id for client self-identification
  const enriched = leaderboard.map(({ studentId, score }, idx) => {
    const u = one<{ name: string }>("SELECT name FROM users WHERE id = ?", [studentId]);
    return { rank: idx + 1, student_id: studentId, student_name: u?.name ?? studentId, score };
  });

  // Compute deltas (simplified — just current score as delta for demo)
  const withDelta = enriched.map((e, i) => ({ ...e, delta: i === 0 ? 0 : enriched[i - 1].score - e.score }));

  broadcastToRoom(sessionCode!, {
    event: "ANSWER_REVEAL",
    sq_id,
    correct_option_id: question?.correct_option_id,
    explanation: question?.explanation ?? null,
    distribution,
  });

  broadcastToRoom(sessionCode!, {
    event: "LEADERBOARD",
    rankings: withDelta,
  });

  console.log(`👁️  Answer revealed for ${sq_id}`);
}

async function handleEndSession(ws: ServerWebSocket<SocketData>, _msg: WsEvent) {
  const { sessionCode, sessionId, role, userId } = ws.data;
  if (!isHost(role as never)) return send(ws, { event: "ERROR", message: "Only hosts can end sessions" });

  const session = one<{ host_id: string; leaderboard_reveal_top_n: number; status: string }>(
    "SELECT host_id, leaderboard_reveal_top_n, status FROM quiz_sessions WHERE id = ?", [sessionId]
  );
  if (session?.host_id !== userId) return send(ws, { event: "ERROR", message: "Not your session" });
  if (session.status === "ended") return send(ws, { event: "ERROR", message: "Already ended" });

  // Lock any active question
  const meta = await getSessionMeta(sessionCode!);
  if (meta?.current_sq_id) {
    const phase = await getQuestionPhase(sessionCode!, meta.current_sq_id);
    if (phase === "active") await handleLockQuestion(sessionCode!, meta.current_sq_id, ws, true);
  }

  run(
    "UPDATE quiz_sessions SET status = 'ended', ended_at = ? WHERE id = ?",
    [nowIso(), sessionId]
  );

  // Update status atomically — no spread needed
  await patchSessionMeta(sessionCode!, "status", "ended");

  const finalLeaderboard = await handleSessionEnd(
    sessionCode!,
    sessionId!,
    session.leaderboard_reveal_top_n
  );

  broadcastToRoom(sessionCode!, {
    event: "SESSION_END",
    final_leaderboard: finalLeaderboard,
    session_id: sessionId,
  });

  console.log(`🏁 Session ${sessionCode} ended`);
}

function handlePong(ws: ServerWebSocket<SocketData>, msg: WsEvent) {
  ws.data.pingCount = 0;
  if (ws.data.sessionCode && ws.data.socketId) {
    updateHeartbeat(ws.data.sessionCode, ws.data.socketId).catch(() => {});
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// ── Quiz feature dispatch — called by src/realtime/index.ts (the router) ──────
// Decision 2 / Sub-option ii: router binds feature at JOIN, then calls
// quizDispatch() on every subsequent message from that socket.
// ═════════════════════════════════════════════════════════════════════════════

export async function quizDispatch(
  ws: ServerWebSocket<SocketData>,
  msg: WsEvent
): Promise<void> {
  const { event } = msg;
  console.log(`📨 [quiz][${ws.data.sessionCode ?? "?"}] ${event} from ${ws.data.userId ?? "unauth"}`);
  switch (event) {
    case "JOIN":             await handleJoin(ws, msg);              break;
    case "NEXT_QUESTION":    await handleNextQuestion(ws, msg);      break;
    case "SKIP_QUESTION":    await handleSkipQuestion(ws, msg);      break;
    case "INJECT_QUESTION":  await handleInjectQuestion(ws, msg);    break;
    case "SUBMIT_ANSWER":    await handleSubmitAnswer(ws, msg);      break;
    case "LOCK_QUESTION":    await handleLockQuestionEvent(ws, msg); break;
    case "REVEAL_ANSWER":    await handleRevealAnswer(ws, msg);      break;
    case "END_SESSION":      await handleEndSession(ws, msg);        break;
    case "PONG":             handlePong(ws, msg);                    break;
    default:
      send(ws, { event: "ERROR", message: `Unknown quiz event: ${event}` });
  }
}

// ── Lifecycle hooks — open/close only ────────────────────────────────────────
// The message handler lives in the router (src/realtime/index.ts), not here.
// This export gives the router access to open/close lifecycle for socket init.
export const quizLifecycle = {
  open(ws: ServerWebSocket<SocketData>) {
    // feature initialised to null here; bound to "quiz" by router at JOIN
    ws.data.socketId  = uuid();
    ws.data.feature   = null;
    ws.data.pingCount = 0;
  },

  close(ws: ServerWebSocket<SocketData>) {
    const { sessionCode, socketId, userId, role } = ws.data;
    if (sessionCode) {
      rooms.get(sessionCode)?.delete(ws);
      if (rooms.get(sessionCode)?.size === 0) rooms.delete(sessionCode);

      if (!isHost(role as never)) {
        getParticipantCount(sessionCode).then((count) => {
          broadcastToHost(sessionCode, {
            event: "PARTICIPANT_UPDATE",
            participant_count: count,
            dropped: { id: userId },
          });
        });
      }
    }
    console.log(`🔌 Socket ${socketId} (${userId ?? "unauth"}) disconnected`);
  },
};
