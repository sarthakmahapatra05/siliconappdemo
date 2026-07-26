import Valkey from "iovalkey";

// ── Singleton Valkey client ───────────────────────────────────────────────────
let _valkey: Valkey | null = null;

export function getValkey(): Valkey {
  if (!_valkey) {
    _valkey = new Valkey({
      host: process.env.VALKEY_HOST ?? "127.0.0.1",
      port: Number(process.env.VALKEY_PORT ?? 6379),
      password: process.env.VALKEY_PASSWORD ?? undefined,
      lazyConnect: true,
      retryStrategy: (times) => {
        // Retry with backoff, max 3s
        const delay = Math.min(times * 200, 3000);
        console.warn(`⚠️  Valkey reconnecting in ${delay}ms (attempt ${times})`);
        return delay;
      },
    });

    _valkey.on("connect", () => console.log("✅ Valkey connected"));
    _valkey.on("error", (err) => console.error("❌ Valkey error:", err.message));
  }
  return _valkey;
}

// ── Key builders ─────────────────────────────────────────────────────────────
// Centralised so a typo in one place doesn't silently break state.

export const keys = {
  sessionMeta:     (code: string) => `quiz:session:${code}:meta`,
  participants:    (code: string) => `quiz:session:${code}:participants`,
  questionPhase:   (code: string, sqId: string) => `quiz:session:${code}:q:${sqId}:phase`,
  questionAnswers: (code: string, sqId: string) => `quiz:session:${code}:q:${sqId}:answers`,
  questionDist:    (code: string, sqId: string) => `quiz:session:${code}:q:${sqId}:dist`,
  leaderboard:     (code: string) => `quiz:session:${code}:leaderboard`,
  heartbeat:       (code: string, socketId: string) => `quiz:session:${code}:heartbeat:${socketId}`,
  rateLimit:       (studentId: string, code: string) => `quiz:ratelimit:${studentId}:${code}`,
};

// TTLs in seconds
export const TTL = {
  session:   6 * 60 * 60,   // 6 hours
  heartbeat: 120,            // 120s — shorter, stale socket detection
  rateLimit: 1,              // 1s rolling window
};

// ── Session state helpers ─────────────────────────────────────────────────────

export async function setSessionMeta(
  code: string,
  fields: Record<string, string>
): Promise<void> {
  const v = getValkey();
  const k = keys.sessionMeta(code);
  await v.hset(k, fields);
  await v.expire(k, TTL.session);
}

// L1 — patch a single field atomically without a read-modify-write cycle.
// Use this wherever only one field changes; avoids the concurrent-write
// clobber risk of { ...meta, field: value } spread pattern.
export async function patchSessionMeta(
  code: string,
  field: string,
  value: string
): Promise<void> {
  const v = getValkey();
  const k = keys.sessionMeta(code);
  await v.hset(k, field, value);
  await v.expire(k, TTL.session);
}

export async function getSessionMeta(
  code: string
): Promise<Record<string, string> | null> {
  const v = getValkey();
  const result = await v.hgetall(keys.sessionMeta(code));
  return result && Object.keys(result).length > 0 ? result : null;
}

export async function addParticipant(code: string, studentId: string): Promise<void> {
  const v = getValkey();
  const k = keys.participants(code);
  await v.sadd(k, studentId);
  await v.expire(k, TTL.session);
}

export async function getParticipantCount(code: string): Promise<number> {
  return getValkey().scard(keys.participants(code));
}

export async function setQuestionPhase(
  code: string,
  sqId: string,
  phase: "queued" | "active" | "locked" | "revealed" | "skipped"
): Promise<void> {
  const v = getValkey();
  const k = keys.questionPhase(code, sqId);
  await v.set(k, phase, "EX", TTL.session);
}

export async function getQuestionPhase(
  code: string,
  sqId: string
): Promise<string | null> {
  return getValkey().get(keys.questionPhase(code, sqId));
}

// Returns true if this is the FIRST submission (HSETNX = set if not exists)
export async function submitAnswer(
  code: string,
  sqId: string,
  studentId: string,
  optionId: string,
  serverTs: number
): Promise<boolean> {
  const v = getValkey();
  const k = keys.questionAnswers(code, sqId);
  const value = `${optionId}:${serverTs}`;
  const set = await v.hsetnx(k, studentId, value);
  if (set) await v.expire(k, TTL.session);
  return set === 1;
}

export async function incrementDistribution(
  code: string,
  sqId: string,
  optionId: string
): Promise<void> {
  const v = getValkey();
  const k = keys.questionDist(code, sqId);
  await v.hincrby(k, optionId, 1);
  await v.expire(k, TTL.session);
}

export async function getDistribution(
  code: string,
  sqId: string
): Promise<Record<string, string>> {
  return (await getValkey().hgetall(keys.questionDist(code, sqId))) ?? {};
}

export async function addToLeaderboard(
  code: string,
  studentId: string,
  scoreDelta: number
): Promise<void> {
  const v = getValkey();
  const k = keys.leaderboard(code);
  await v.zincrby(k, scoreDelta, studentId);
  await v.expire(k, TTL.session);
}

export async function getLeaderboard(
  code: string,
  topN: number
): Promise<Array<{ studentId: string; score: number }>> {
  const v = getValkey();
  // ZREVRANGE with scores: returns [member, score, member, score, ...]
  const raw = await v.zrevrange(keys.leaderboard(code), 0, topN - 1, "WITHSCORES");
  const result: Array<{ studentId: string; score: number }> = [];
  for (let i = 0; i < raw.length; i += 2) {
    result.push({ studentId: raw[i], score: parseFloat(raw[i + 1]) });
  }
  return result;
}

// E3 — enforce the limit inside the Lua script itself using ARGV[1].
// Previously the script received `limit` but never used it — the
// comparison was only in TypeScript, meaning changing ARGV[1] did nothing.
// Now the script returns -1 if the limit is exceeded so the caller
// can distinguish "allowed" from "blocked" without re-reading the count.
const RATE_LIMIT_SCRIPT = `
  local key   = KEYS[1]
  local limit = tonumber(ARGV[1])
  local ttl   = tonumber(ARGV[2])
  local count = redis.call('INCR', key)
  if count == 1 then
    redis.call('EXPIRE', key, ttl)
  end
  if count > limit then
    return -1
  end
  return count
`;

export async function checkRateLimit(
  studentId: string,
  code: string
): Promise<boolean> {
  const v = getValkey();
  const k = keys.rateLimit(studentId, code);
  const result = await v.eval(RATE_LIMIT_SCRIPT, 1, k, "2", String(TTL.rateLimit)) as number;
  // -1 means the Lua script detected limit exceeded; any positive count is allowed
  return result !== -1;
}

// Heartbeat — update pong timestamp
export async function updateHeartbeat(
  code: string,
  socketId: string
): Promise<void> {
  const v = getValkey();
  const k = keys.heartbeat(code, socketId);
  await v.set(k, Date.now().toString(), "EX", TTL.heartbeat);
}
