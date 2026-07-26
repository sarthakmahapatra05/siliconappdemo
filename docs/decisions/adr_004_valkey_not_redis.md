# ADR-004: Valkey 9 Not Redis/Dragonfly/KeyDB

**Status:** Decided
**Deciders:** Debansu, Sarthak

## Context

The system needs a fast in-memory store for session caching, AttendX
nonces, rate limiting, and Q&A upvote buffering (see `VALKEY_SETUP.md`
and `SACD.md` throughout). Redis is the best-known option in this space,
but Redis Inc.'s licensing changes (moving core Redis away from a fully
open license) made a Redis-compatible alternative worth evaluating for a
project that needs to stay genuinely free and unencumbered long-term,
past the point where the current student developers are maintaining it.

## Decision

**Valkey 9-alpine** — the Linux Foundation-maintained, binary-compatible
Redis fork. Same protocol, same clients, same commands, genuinely free
(not BSL-licensed).

## Alternatives Considered

- **Redis (any recent version).** Rejected due to licensing changes —
  not free of encumbrance in the way this project needs long-term,
  especially given it'll be handed over to institute IT staff who won't
  necessarily be tracking Redis Inc.'s licensing terms going forward.
- **Dragonfly.** Considered as another Redis-protocol-compatible
  alternative; Valkey's Linux Foundation backing and direct Redis
  fork lineage (rather than a from-scratch reimplementation) were judged
  to be a safer long-term bet for compatibility and community support.
- **KeyDB.** Similar consideration to Dragonfly — Valkey's broader
  industry backing (multiple major cloud providers as founding members)
  won out.

## Consequences

- Every Redis-compatible client library works unmodified — this wasn't a
  rewrite, just an image swap (`valkey/valkey:9-alpine` instead of a
  Redis image).
- `REDIS_URL` remains the env var name throughout the project
  (`manual_steps.md` Part 6, `VALKEY_SETUP.md`) — inherited from
  Redis-compatible client library conventions, not a sign a paid Redis
  service is in use. Worth calling out explicitly since the name alone
  could mislead someone auditing the `.env` file.
- All Valkey usage in this project is safely reconstructable from
  Postgres (see `VALKEY_SETUP.md`'s config rationale) — nothing in
  Valkey is the sole source of truth for anything, which is what makes
  `allkeys-lru` eviction and a from-scratch data-store swap like this one
  safe to do at all.

## References

- `VALKEY_SETUP.md` (full config, Docker Compose service, key registry)
- `_TRACKER.md` (Valkey Key Namespace Registry)
- `context.md` §9
