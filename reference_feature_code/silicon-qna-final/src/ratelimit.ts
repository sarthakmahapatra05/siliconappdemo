// FIX #11: Shared sliding-window rate limiter.
// Extracted so both questions.ts and answers.ts upvote handlers use the same
// bucket — a user who hammers question upvotes and answer upvotes interleaved
// is treated as a single actor, not two separate allowances.

const UPVOTE_LIMIT  = 15;        // max actions
const UPVOTE_WINDOW = 10_000;    // ms — 15 per 10 s

const upvoteHistory = new Map<string, number[]>(); // userId → timestamps

export function checkUpvoteRateLimit(userId: string): boolean {
  const now  = Date.now();
  const prev = upvoteHistory.get(userId) ?? [];
  const hits = prev.filter(t => now - t < UPVOTE_WINDOW);
  if (hits.length >= UPVOTE_LIMIT) return false;
  hits.push(now);
  upvoteHistory.set(userId, hits);
  return true;
}

// Prune stale entries every 60 s so the map doesn't grow unboundedly
setInterval(() => {
  const now = Date.now();
  for (const [uid, hits] of upvoteHistory) {
    const fresh = hits.filter(t => now - t < UPVOTE_WINDOW);
    if (fresh.length === 0) upvoteHistory.delete(uid);
    else upvoteHistory.set(uid, fresh);
  }
}, 60_000);
