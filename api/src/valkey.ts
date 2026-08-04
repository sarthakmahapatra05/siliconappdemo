import Redis, { type RedisOptions } from 'ioredis';
import 'dotenv/config';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

if (!process.env.REDIS_URL && process.env.NODE_ENV === 'production') {
  console.warn(
    '[valkey] REDIS_URL is not set — falling back to localhost:6379. ' +
    'Live features (AttendX stream, quiz, Q&A) will not work.'
  );
}

// ioredis enables TLS automatically for rediss:// URLs (Upstash, Render external URLs).
const baseOptions: RedisOptions = {
  // Fail fast instead of queueing commands forever when Valkey is unreachable —
  // a hung `await valkey.get()` in jwtMiddleware would stall every authed request.
  enableOfflineQueue: false,
  maxRetriesPerRequest: 2,
  connectTimeout: 10_000,
  retryStrategy: (times) => Math.min(times * 500, 5_000),
};

export const valkey = new Redis(REDIS_URL, baseOptions);

valkey.on('error', (err: Error) => {
  console.error('Valkey connection error:', err.message || (err as NodeJS.ErrnoException).code || String(err));
});

/**
 * A dedicated connection for pub/sub. ioredis puts a connection into subscriber
 * mode once SUBSCRIBE is issued, so SSE routes cannot share the main client.
 * Always build these from REDIS_URL — host/port pairs drop the password and
 * silently break pub/sub on any managed Valkey.
 */
export function createSubscriber(): Redis {
  const sub = new Redis(REDIS_URL, {
    ...baseOptions,
    // Subscriber connections are long-lived; keep retrying rather than giving up.
    maxRetriesPerRequest: null,
    enableOfflineQueue: true,
  });
  sub.on('error', (err: Error) => {
    console.error('Valkey subscriber error:', err.message || (err as NodeJS.ErrnoException).code || String(err));
  });
  return sub;
}

/** GET that degrades to a cache miss instead of throwing when Valkey is down. */
export async function cacheGet(key: string): Promise<string | null> {
  try {
    return await valkey.get(key);
  } catch (err) {
    console.error(`Valkey GET failed for "${key}":`, (err as Error).message);
    return null;
  }
}

/**
 * SET that degrades to a no-op instead of throwing. Used on the login path,
 * where an unreachable cache must not turn a valid login into a 500 — the JWT
 * is self-contained and remains valid without the cached role.
 */
export async function cacheSet(
  key: string,
  value: string,
  ttlSeconds?: number
): Promise<boolean> {
  try {
    if (ttlSeconds) await valkey.set(key, value, 'EX', ttlSeconds);
    else await valkey.set(key, value);
    return true;
  } catch (err) {
    console.error(`Valkey SET failed for "${key}":`, (err as Error).message);
    return false;
  }
}
