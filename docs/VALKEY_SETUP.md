# VALKEY_SETUP.md — SiliconInduction Valkey Configuration & Operations Guide

**Converted from:** `Valkey_Setup.txt` (uploaded 2026-07-19)
**Conversion + correction pass:** 2026-07-19
**Status:** Mostly accurate, detailed operational content (config,
Docker integration, testing procedures, monitoring, troubleshooting).
Two corrections applied throughout: **version 8→9**, and **key naming
convention** (unprefixed → namespaced, matching `context.md` §11 /
`_TRACKER.md`'s established registry). Every code/CLI example below has
been updated to the namespaced convention — do not copy examples from
the original source file without applying the same correction.

---

## Version — corrected

**[CORRECTED]** Original source specified `valkey/valkey:8-alpine`.
**Current, correct version is 9-alpine** — this is a named, deliberate
decision (ADR-004: "Valkey 9 not Redis/Dragonfly/KeyDB"), not an
incidental choice. Use:

```yaml
image: valkey/valkey:9-alpine
```

---

## Key Naming Convention — corrected

**[CORRECTED — applies throughout this entire document]** The original
source used unprefixed keys (`role:{user_id}`, `nonce:{session_id}:{nonce}`,
`session:window:{session_id}`, `ratelimit:login:{ip}`). The project's
established convention — used consistently in `context.md` §11 and
`_TRACKER.md`'s Valkey registry — **namespaces every key by feature**:

| Original (unprefixed) | Corrected (namespaced) |
|---|---|
| `role:{user_id}` | `auth:role:{user_id}` |
| `nonce:{session_id}:{nonce}` | `attendx:nonce:{session_id}:{nonce}` |
| `session:window:{session_id}` | `attendx:session:{session_id}:state` |
| `ratelimit:login:{ip}` | `auth:lockout:{ip}` |

**Why this matters beyond style:** unprefixed keys risk collision between
features as the key space grows (e.g. a hypothetical future `role:` key
for something unrelated to auth). Namespacing also makes `_TRACKER.md`'s
collision-detection process (required before any feature implementation,
per the BuildSafety skill) actually meaningful — you can `KEYS "attendx:*"`
and know exactly what belongs to that feature. Every config block, code
sample, and CLI command below uses the corrected, namespaced form.

---

## Configuration

```conf
requirepass YOUR_STRONG_PASSWORD_HERE
maxmemory 512mb
maxmemory-policy allkeys-lru
save 60 1
appendonly no
```

**Rationale (unchanged from original source — this part was accurate):**
- `allkeys-lru`: every use case here (auth cache, AttendX nonces, rate
  limits, Q&A upvote buffers) is either short-TTL or safely
  reconstructable from Postgres — nothing stored in Valkey is the sole
  source of truth for anything. Safe to evict under memory pressure.
- `save 60 1`: periodic snapshot, not full durability — acceptable given
  the above. `appendonly no` — AOF durability isn't needed for
  reconstructable cache data.
- `512mb` cap: comfortably above expected usage at induction-week scale
  (1,000–2,000 concurrent students), with headroom.

---

## Docker Compose Service Definition

```yaml
valkey:
  image: valkey/valkey:9-alpine
  container_name: siliconinduction_valkey
  restart: unless-stopped
  command: valkey-server /usr/local/etc/valkey/valkey.conf
  volumes:
    - ./valkey.conf:/usr/local/etc/valkey/valkey.conf:ro
    - valkey_data:/data
  networks:
    - siliconinduction_internal
  healthcheck:
    test: ["CMD", "valkey-cli", "-a", "${VALKEY_PASSWORD}", "--no-auth-warning", "ping"]
    interval: 10s
    timeout: 5s
    retries: 5
```

---

## Backend Integration (Bun/TypeScript)

**Key builder functions — corrected to namespaced convention:**

```typescript
const keys = {
  role: (userId: string) => `auth:role:${userId}`,
  lockout: (ip: string) => `auth:lockout:${ip}`,
  refreshToken: (tokenHash: string) => `auth:refresh:${tokenHash}`,
  nonce: (sessionId: string, nonce: string) => `attendx:nonce:${sessionId}:${nonce}`,
  sessionWindow: (sessionId: string) => `attendx:session:${sessionId}:state`,
  deviceHash: (sessionId: string, deviceHash: string) => `attendx:device:${sessionId}:${deviceHash}`,
  sessionFailures: (sessionId: string) => `attendx:session:${sessionId}:failures`,
  sessionResponseMs: (sessionId: string) => `attendx:session:${sessionId}:response_ms`,
  qnaUpvotes: (questionId: string) => `qna:upvotes:${questionId}`,
  qnaLive: (eventId: string) => `qna:session:${eventId}:live`,
  qnaRateLimit: (userId: string) => `qna:ratelimit:upvote:${userId}`,
  qnaPubsub: (boardId: string) => `qna:pubsub:${boardId}`,
  feedbackRateLimit: (userId: string) => `feedback:ratelimit:${userId}`,
};
```

*(Full registry with TTLs: `_TRACKER.md`, "Valkey Key Namespace Registry."
The original source's functions covered auth/AttendX/rate-limiting; the
Q&A and feedback namespaces above are added here for completeness,
sourced from `_TRACKER.md` — the original `Valkey_Setup.txt` didn't cover
those features.)*

### Role Cache

```typescript
export async function getCachedRole(userId: string): Promise<string | null> {
  return await valkey.get(keys.role(userId));
}

export async function setCachedRole(userId: string, role: string): Promise<void> {
  await valkey.set(keys.role(userId), role, 'EX', 60);
}

export async function invalidateCachedRole(userId: string): Promise<void> {
  // Call this when a user's role is changed via role_change_audit
  await valkey.del(keys.role(userId));
}
```

### Session Window (AttendX)

```typescript
interface SessionWindow {
  started_at: number;    // epoch milliseconds
  window_minutes: number;
  grace_secs: number;
}

export async function setSessionWindow(
  sessionId: string,
  window: SessionWindow
): Promise<void> {
  const ttl = (window.window_minutes * 60) + window.grace_secs + 30;
  await valkey.set(
    keys.sessionWindow(sessionId),
    JSON.stringify(window),
    'EX',
    ttl
  );
}

export async function isWithinSessionWindow(
  sessionId: string
): Promise<boolean> {
  const raw = await valkey.get(keys.sessionWindow(sessionId));
  if (!raw) return false;

  const window: SessionWindow = JSON.parse(raw);
  const now = Date.now();
  const windowEnd = window.started_at +
    (window.window_minutes * 60 * 1000) +
    (window.grace_secs * 1000);

  return now >= window.started_at && now <= windowEnd;
}

export async function clearSessionWindow(sessionId: string): Promise<void> {
  await valkey.del(keys.sessionWindow(sessionId));
}
```

### Rate Limiting

**Corrected 2026-07-24 — `RATE_LIMIT_MAX` was 10, which contradicted the
"5 attempts/min, 15-min lockout" policy stated consistently in context.md
§8, PRD §5.1/§7.1/§8.2 (risk V-09, HIGH priority), and TAD.md §3. This was
the actual reference implementation for the `auth:lockout:{ip}` key — if
built as-written, the shipped login rate limit would have been twice as
permissive as the documented security requirement.**

```typescript
const RATE_LIMIT_MAX = 5;          // attempts — corrected 2026-07-24, was 10
const RATE_LIMIT_WINDOW = 900;     // seconds (15 min)

export async function checkRateLimit(ip: string): Promise<boolean> {
  const key = keys.lockout(ip);
  const count = await valkey.incr(key);

  if (count === 1) {
    await valkey.expire(key, RATE_LIMIT_WINDOW);
  }

  return count <= RATE_LIMIT_MAX;
}

export async function getRateLimitRemaining(ip: string): Promise<number> {
  const count = parseInt(
    await valkey.get(keys.lockout(ip)) || '0'
  );
  return Math.max(0, RATE_LIMIT_MAX - count);
}
```

---

## Testing Valkey Is Working Correctly

**Test 1 — Basic connectivity from backend:**

```bash
curl https://api.siliconinduction.in/health
# /health endpoint should include valkey: "ok"
```

```typescript
// In your /health route
app.get('/health', async (c) => {
  const checks: Record<string, string> = {};

  try {
    await valkey.ping();
    checks.valkey = 'ok';
  } catch {
    checks.valkey = 'error';
  }

  try {
    await db.execute(sql`SELECT 1`);
    checks.postgres = 'ok';
  } catch {
    checks.postgres = 'error';
  }

  const allOk = Object.values(checks).every(v => v === 'ok');

  return c.json({
    status: allOk ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    checks,
  }, allOk ? 200 : 503);
});
```

**Test 2 — Nonce atomicity (corrected to namespaced key):**

```bash
docker compose exec valkey valkey-cli -a YOUR_VALKEY_PASSWORD --no-auth-warning

# Store a test nonce
SET attendx:nonce:test-session:test-nonce "1" EX 30

# First consumption — should return "1"
GETDEL attendx:nonce:test-session:test-nonce

# Second consumption immediately after — should return nil (empty)
GETDEL attendx:nonce:test-session:test-nonce

# Confirm the key is gone
EXISTS attendx:nonce:test-session:test-nonce
# Should return: 0
```

**Test 3 — TTL expiry (corrected to namespaced key):**

```bash
SET attendx:nonce:expire-test:abc123 "1" EX 5
TTL attendx:nonce:expire-test:abc123
# Returns: 5 (or 4)

# Wait 6 seconds, then check again
TTL attendx:nonce:expire-test:abc123
# Returns: -2 (key does not exist — expired correctly)
```

**Test 4 — Memory usage check (unchanged — no key names involved):**

```bash
INFO memory
# used_memory_human: 1.50M   <- actual usage (should be tiny)
# maxmemory_human: 512.00M   <- your configured limit
# mem_fragmentation_ratio: 1.xx  <- below 1.5 is healthy
```

---

## Monitoring in Production

```bash
nano /home/ubuntu/scripts/valkey-monitor.sh
```

```bash
#!/bin/bash
LOG_FILE="/home/ubuntu/logs/valkey-monitor.log"
TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S IST')

set -a
source /home/ubuntu/siliconinduction/.env
set +a

INFO_OUTPUT=$(docker compose -f /home/ubuntu/siliconinduction/docker-compose.yml \
  exec -T valkey \
  valkey-cli -a "$VALKEY_PASSWORD" --no-auth-warning INFO memory 2>/dev/null)

USED_MEMORY=$(echo "$INFO_OUTPUT" | grep "used_memory_human" | cut -d: -f2 | tr -d ' \r')
KEY_COUNT=$(docker compose -f /home/ubuntu/siliconinduction/docker-compose.yml \
  exec -T valkey \
  valkey-cli -a "$VALKEY_PASSWORD" --no-auth-warning DBSIZE 2>/dev/null | tr -d ' \r')

echo "[$TIMESTAMP] Memory: $USED_MEMORY | Keys: $KEY_COUNT" >> "$LOG_FILE"
```

```bash
chmod +x /home/ubuntu/scripts/valkey-monitor.sh
crontab -e
# Add: */15 * * * * /home/ubuntu/scripts/valkey-monitor.sh
```

---

## What To Do When Things Go Wrong

**Valkey container won't start:**

```bash
docker compose logs valkey
# Common causes: config file syntax error, volume permission issue
docker compose down
docker volume rm siliconinduction_valkey_data
docker compose up -d valkey
```

**Backend can't connect to Valkey:**

```bash
docker network inspect siliconinduction_internal
docker compose exec backend sh -c "nc -zv valkey 6379"
# Should output: valkey (172.x.x.x:6379) open

# Check REDIS_URL in .env — must be: redis://:PASSWORD@valkey:6379
```

**Nonces not expiring / keys piling up (corrected to namespaced key pattern):**

```bash
docker compose exec valkey valkey-cli -a YOUR_PASSWORD --no-auth-warning DBSIZE

# If keys are in the thousands and growing, check for missing TTLs
docker compose exec valkey valkey-cli -a YOUR_PASSWORD --no-auth-warning KEYS "attendx:nonce:*"
docker compose exec valkey valkey-cli -a YOUR_PASSWORD --no-auth-warning TTL attendx:nonce:session:value
# -1 means no TTL set — this is a bug in the backend code
```

**Memory limit hit:**

```bash
docker compose exec valkey valkey-cli -a YOUR_PASSWORD --no-auth-warning INFO memory | grep maxmemory
# If used_memory is approaching maxmemory, allkeys-lru will start evicting —
# intentional and safe. If happening regularly, increase maxmemory in
# valkey.conf (e.g. maxmemory 1gb), then: docker compose restart valkey
```

**Complete Valkey data reset (development only — NEVER in production):**

```bash
docker compose exec valkey valkey-cli -a YOUR_PASSWORD --no-auth-warning FLUSHALL
```

---

## Cross-references

- Full Valkey key namespace registry (all features, with TTLs): `_TRACKER.md`
- Namespace convention source of truth: `context.md` §11
- Valkey version decision: `context.md` §9 (ADR-004)
- Deployment context (VM specs, shared-host considerations): `TAD.md` Section 2
