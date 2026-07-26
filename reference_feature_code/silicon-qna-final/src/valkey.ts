import Redis from "ioredis";

// Publisher — used by API routes to emit events
export const pub = new Redis({ host: "127.0.0.1", port: 6379, lazyConnect: true });

// Subscriber — dedicated connection (can't share with pub)
export const sub = new Redis({ host: "127.0.0.1", port: 6379, lazyConnect: true });

// FIX #2: Dedicated store client for session reads/writes/deletes.
// pub must never be used for reads — a slow publish can stall queued reads.
export const store = new Redis({ host: "127.0.0.1", port: 6379, lazyConnect: true });

// FIX #13: connect errors are logged clearly; server warns but doesn't silently continue
async function connectClient(client: Redis, name: string) {
  try {
    await client.connect();
    console.log(`[valkey] ${name} connected`);
  } catch (e) {
    console.error(`[valkey] ${name} failed to connect:`, (e as Error).message);
    console.warn(`[valkey] Events and sessions will not work until Valkey is reachable.`);
  }
}

await connectClient(pub,   "pub");
await connectClient(sub,   "sub");
await connectClient(store, "store");

pub.on("error",   (e) => console.error("[valkey pub]",   e.message));
sub.on("error",   (e) => console.error("[valkey sub]",   e.message));
store.on("error", (e) => console.error("[valkey store]", e.message));

export const QNA_CHANNEL = "silicon:qna";

// FIX #13: Session keys prefixed with "silicon:" so they don't collide with
// any other application sharing the same Valkey instance (common in dev).
// All session reads/writes must use this helper — never bare "session:${token}".
export const sessionKey = (token: string) => `silicon:session:${token}`;

// ── Typed event helpers ───────────────────────────────────────────────────────
export type QnaEvent =
  | { type: "new_question";  payload: Record<string, unknown> }
  | { type: "new_answer";    payload: Record<string, unknown> }
  | { type: "upvote_update"; payload: { targetType: "question"|"answer"; id: string; upvotes: number } };

// FIX #8/#9: publishEvent swallows Valkey errors — a failed broadcast must NEVER
// cause the HTTP handler to return 500. The DB write already succeeded; the SSE
// broadcast is best-effort. Callers no longer need try/catch around publishEvent.
export async function publishEvent(event: QnaEvent): Promise<void> {
  try {
    await pub.publish(QNA_CHANNEL, JSON.stringify(event));
  } catch (e) {
    // Log but do not re-throw — broadcast failure is non-fatal
    console.error("[valkey] publishEvent failed (Valkey down?):", (e as Error).message);
  }
}

// ── SSE client registry ───────────────────────────────────────────────────────
// Maps userId → set of SSE response writers.
type SSEWriter = { write: (data: string) => void; close: () => void };
const clients = new Map<string, Set<SSEWriter>>();

export function registerSSEClient(userId: string, writer: SSEWriter) {
  if (!clients.has(userId)) clients.set(userId, new Set());
  clients.get(userId)!.add(writer);
  console.log(`[sse] +client uid=${userId} total=${totalClients()}`);
}

export function unregisterSSEClient(userId: string, writer: SSEWriter) {
  const set = clients.get(userId);
  if (!set) return;
  set.delete(writer);
  // FIX #9: prune empty sets so the map doesn't grow unboundedly
  if (set.size === 0) clients.delete(userId);
  console.log(`[sse] -client uid=${userId} total=${totalClients()}`);
}

function totalClients() {
  let n = 0;
  for (const s of clients.values()) n += s.size;
  return n;
}

// FIX #9: called on clean server shutdown so all open streams are closed gracefully
export function closeAllClients() {
  for (const [, writers] of clients) {
    for (const w of writers) {
      try { w.close(); } catch {}
    }
  }
  clients.clear();
  console.log("[sse] all clients closed");
}

// ── Single subscriber that fans out to all connected SSE clients ──────────────
// FIX #14: removed the bare sub.subscribe(QNA_CHANNEL) call that previously fired
// immediately after connect AND on every reconnect via the ready handler — causing
// two SUBSCRIBE round-trips on startup. The ready handler is now the single
// subscription point for both first connect and every subsequent reconnect.
sub.on("ready", () => {
  sub.subscribe(QNA_CHANNEL).catch(e =>
    console.error("[valkey sub] subscribe failed:", e.message)
  );
});

sub.on("message", (_channel: string, message: string) => {
  // FIX #9: collect dead writers during broadcast, then sweep them out.
  // A writer throws when its ReadableStream controller is already closed
  // (client tab closed, network drop) but the abort signal hasn't fired yet.
  const dead: Array<{ userId: string; writer: SSEWriter }> = [];

  for (const [userId, writers] of clients) {
    for (const w of writers) {
      try {
        w.write(`data: ${message}\n\n`);
      } catch {
        // write threw — this connection is dead; queue for cleanup
        dead.push({ userId, writer: w });
      }
    }
  }

  // Sweep dead writers outside the iteration loop to avoid mutation-while-iterating
  for (const { userId, writer } of dead) {
    unregisterSSEClient(userId, writer);
  }
});

console.log("[valkey] pub/sub ready on channel", QNA_CHANNEL);
