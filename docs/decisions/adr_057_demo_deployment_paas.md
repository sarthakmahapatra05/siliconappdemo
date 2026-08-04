# ADR-057: Managed PaaS for the Faculty Demo Environment (Does Not Supersede ADR-055)

**Status:** Proposed 2026-08-04 — **needs Debansu + Sarthak sign-off before
the demo is shown.** Implementation is complete and verified locally; the
decision itself is not yet ratified.
**Deciders:** Debansu, Sarthak
**Relates to:** ADR-023 (free-tier hosting), ADR-055 (institute server switch)

## Context

Faculty have asked to see the application. `_BRIEFING.md` records the Day-1
blocker as still open: institute IT has not returned server specs, access,
OS, or network policy (ADR-055's Open Questions). Docker Compose cannot be
meaningfully deployed until they do, and there is no way to say when that
will be.

That leaves a demo with no host. The constraint that killed Oracle Cloud in
ADR-055 still applies and is worth restating precisely, because it drives
this decision: **neither team member has a credit card**, and obtaining one
through institute channels does not resolve on this timeline.

A second, separate problem: the codebase was not deployable anywhere but
localhost. The React portal had 68 hardcoded `http://localhost:3000` URLs;
the Flutter app hardcoded its host and imported `dart:io`, which does not
compile for web at all; the API's SSE subscribers were built from
`VALKEY_HOST`/`VALKEY_PORT` rather than `REDIS_URL`, dropping the password
and silently breaking pub/sub on any managed cache. These would have blocked
the institute-server deployment too — they are not PaaS-specific.

## Decision

Stand up a **demo-only** environment on managed free tiers:

- **API** → Render Web Service (Docker, Singapore region)
- **Valkey** → Render Key Value, private network
- **Postgres** → Neon free tier
- **React portal** → Vercel project (root `web/`)
- **Flutter PWA** → Vercel project (`flutter build web` output)

Every one of these requires no credit card, which is the specific ADR-055
blocker this resolves.

**This does not supersede ADR-055.** The institute server remains the
production target. This is a parallel, disposable environment whose entire
hosting surface is environment variables, so retargeting it costs a rebuild,
not a rewrite.

## Why Render and not Vercel for the API

Not preference — four structural incompatibilities with serverless:

1. `websockets.ts` attaches a `WebSocketServer` to the Node HTTP server.
   Serverless functions have no long-lived server to attach to.
2. AttendX, quiz and Q&A use `streamSSE`, holding connections open for the
   length of a session — longer than any serverless invocation limit.
3. `ioredis` opens a persistent TCP connection at module load.
4. The developer dashboard read logs from the local filesystem.

Items 1–3 are inherent to the architecture. Item 4 was fixed (see below).

## Why Neon and not Render's own Postgres

Render deletes free Postgres instances roughly 30 days after creation. A
demo environment that works this week and is gone next month — in front of
faculty — is a worse outcome than adding one more signup. Neon's free tier
does not expire.

## Alternatives Considered

- **Wait for institute IT.** Rejected: unbounded wait, and faculty have
  already asked.
- **Ngrok/Cloudflare Tunnel from a laptop.** Rejected: only works while a
  laptop is on and connected. Faculty were promised something they can open
  themselves, and `_BRIEFING.md` explicitly frames tunnels as production
  infrastructure, not a demo hack.
- **Fly.io or Railway for the API.** Both viable. Railway was already
  evaluated and rejected on cost/SLA grounds in `PAID_DEPLOYMENT_PLAN.md`.
  Render was chosen for a free tier that needs no card, a Singapore region,
  and native WebSocket/SSE support. Not a strong preference — Fly.io would
  work.
- **Native APK instead of a PWA.** Rejected for this demo specifically: a
  URL faculty can open beats an APK they must sideload past Play Protect.
  The APK remains the real distribution channel, and remains the fallback if
  web QR scanning proves unreliable.

## Consequences

**Good**

- Faculty get a URL, unblocked, at ₹0 and with no credit card.
- The three portability bugs above are fixed for the institute server too.
- Fully reversible: hosting is entirely environment-driven.

**Bad / accepted**

- Free instances sleep after 15 minutes; ~50 s cold start drops open SSE and
  WebSocket connections. Mitigation: pre-warm, or ~$7 for the demo day.
- Data lives on third-party infrastructure. **Acceptable only for seeded
  demo data.** No real student records go on this environment — that would
  need a separate review against `SACD.md`.
- One more environment to keep in sync with the institute deployment.
- 25 MB free Valkey. Adequate for demo-scale nonces and pub/sub; not for
  1,000–2,000 students.

## Related code changes

Deployment wiring, all environment-driven:

- `render.yaml`, `api/Dockerfile` (was running `tsx watch` — a dev server —
  in production), `api/.dockerignore`, `web/vercel.json`, `scripts/build-pwa.ps1`
- `web/src/core/api.ts` + 68 call sites migrated to `VITE_API_URL`
- `app/lib/core/api_config.dart` — `--dart-define=API_BASE_URL`, `dart:io`
  import removed, `ws://`/`wss://` derived from the scheme

Correctness fixes found while wiring, which would have broken the institute
deployment identically:

- `api/src/valkey.ts` — `createSubscriber()` builds from `REDIS_URL`;
  `cacheGet`/`cacheSet` degrade to a miss instead of throwing
- `attendx.ts`, `qna.ts`, `quiz.ts` — SSE subscribers now use it
- `auth.ts` — login no longer 500s when the cache is unreachable
- `db.ts` — fails fast on missing `DATABASE_URL` in production; disables
  prepared statements against transaction-mode poolers
- `logBuffer.ts` — replaces filesystem logging (ephemeral on any container host)
- `AdminDashboard.tsx:919` — `setIsBulkModalOpen(false)` on a
  `'master'|'students'|'mentors'|null` state; the Cancel button was the only
  real type error in the portal

## Open Questions

1. **Which admin accounts are real?** `ADMIN_CREDENTIALS.md`,
   `api/src/seedAdmins.ts` and `api/scripts/seed_admin.ts` describe three
   different sets, and `seedAdmins.ts` cannot succeed — it inserts
   `user_type: 'admin'` against a pgEnum of
   `["student","teacher","guest","staff"]`. Needs a decision, then one seed
   script and one doc.
2. Does the demo need seeded faculty/student accounts, or will they be
   created live through the admin portal?
3. `web/tsconfig.app.json` — `noUnusedLocals`/`noUnusedParameters` were
   turned off to unblock the Vercel build (41 unused-import errors, zero real
   type errors). Restore them after a cleanup pass, or leave unused-symbol
   reporting to `oxlint`?
4. Confirm the demo carries **no real student data** before any URL is shared
   beyond the 2–3 faculty.
