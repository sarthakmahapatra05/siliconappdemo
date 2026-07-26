# SEVEN_DAY_PLAN.md — SiliconInduction Compressed Build Plan

**Supersedes:** PRD §10's "9 weeks from Phase 0" estimate. That table is
kept in the PRD for its historical value (deliverable content per phase
is still accurate) but its **duration/status columns are no longer
current** — see the PRD's own note pointing here.

**Constraint:** 7 days, full scope, no feature cut. This document exists
because that constraint changes *how* the work has to be organized, not
*what* gets built — the 15-feature (+1, v4.3) list and every NFR in PRD
§8 still all need to ship.

---

## The honest calibration, stated once

Compressing an estimated 9 weeks into 1 week is roughly a 9x speedup.
Claude Code closes most of that gap on raw code-writing — this project
has an unusually complete spec to build against (schema, PRD, SACD, 25
ADRs), which is real leverage most teams attempting this wouldn't have.
**What doesn't compress is human review, testing, and decision time** —
two people can only supervise, test, and approve so much in a day
regardless of how fast code gets generated. The plan below is built
around that constraint, not around code-generation speed. Two
consequences follow directly from it:

1. **Parallelize aggressively** — the limiting factor is human attention,
   so the more independent streams running at once, the better, up to
   the point where supervision itself becomes the bottleneck.
2. **Front-load the highest-risk work.** AttendX (five-check pipeline,
   dispute/override flows, Faculty Advisor Group session model) is both
   the most complex feature and the one where a bug is least acceptable
   on induction day. It's scheduled Days 3-5 below, not Day 7 — a bug
   found on Day 4 has three days to fix; a bug found on Day 7 has none.

If something on the critical path (see below) genuinely slips, that's a
decision point to raise immediately, not something to discover on Day 7.

---

## Streams

Three parallel work streams, each a Claude Code session (branch off
`main`, merge frequently — see "Git workflow" below). With two people,
realistic staffing is: **each person actively drives one stream at a
time**, with the third stream reserved for tasks precise enough to run
with lighter supervision (schema-file generation, well-specified CRUD
endpoints) — check in on it between active-driving tasks rather than
watching it continuously.

- **Stream A — Backend & Infra:** Bun/Hono API, database, migrations,
  Docker Compose, deployment.
- **Stream B — Flutter Mobile:** the student-facing app — this is the
  highest-traffic surface and the one every induction-day user touches.
- **Stream C — Realtime & Dashboards:** WebSocket features (Q&A, Live
  Quiz) and the two React/Vite dashboards — these have fewer
  interdependencies with A/B and can genuinely run standalone once given
  a stable API contract.

**Where a screen depends on an endpoint that doesn't exist yet:** build
against the PRD §7 contract with a mocked response, same principle the
PRD itself already assumes for Flutter/dashboard parallelism. Integrate
against the real endpoint the same day it lands, not left for later.

---

## Day-by-day

### Day 1 — Foundation (the whole team's critical path)

**⚠ Updated 2026-07-26 (ADR-055):** Oracle Cloud is out — its credit-card
signup requirement is a hard blocker neither developer can clear right
now. Switching to an institute-provided server, confirmed physically in
Bhubaneswar (likely near/on campus — possibly *better* latency than
Oracle's Hyderabad region, not just a workaround). Specs, root access,
OS, network policy, and dedicated-vs-shared status are still pending
institute IT — see ADR-055's Open Questions for the full list and the
optimal answer for each.

**This changes Day 1's risk profile, not just its steps:** self-service
Oracle signup was entirely within the team's own control; institute IT
is not. **But this does NOT mean Day 1 is blocked end to end** — most of
today's work has zero dependency on the server and should proceed right
now, in parallel with the institute IT conversation, not wait for it.

**PARALLEL-SAFE — proceed now, regardless of when server details land:**
- Contact institute IT (see below) — this is the one urgent, time-boxed
  action, but it doesn't consume either developer's full day.
- Cloudflare account + Firebase project + Gemini key (`manual_steps.md`
  Parts 1.3-1.5) — self-service, no credit card, unaffected by the
  Oracle switch.
- Session 9 in Claude Code: `docker-compose.yml`, `create_roles.sql`,
  `column_privileges.sql`, `seed_staff.sql`, `.env.example` — write all
  of this now. **Resource limits (Postgres `shared_buffers`, Valkey
  `maxmemory`, container CPU/memory limits) get an explicit
  `# PENDING — institute server specs, see ADR-055` placeholder instead
  of a guessed number** — don't leave them silently wrong, mark them
  visibly incomplete.
- Session 10 in Claude Code: all 12 Drizzle schema files — purely code
  against the schema doc, zero server dependency. This can occupy the
  rest of today entirely if institute IT hasn't responded yet.
- Any Session 12 (Auth) backend code that can be written and unit-tested
  without a deployed server.

**BLOCKED until server access confirmed — will be updated once details
land, not assumed:**
- Actually deploying the Docker Compose skeleton (`postgres`, `valkey`,
  `pgbouncer` healthy — Session 9-D's checklist / `manual_steps.md`
  Part 7, steps 1-7).
- Running the first migration against a real database.
- Finalizing `docker-compose.yml`'s resource limits and `RECOVERY.md`'s
  Postgres tuning parameters (currently sized for Oracle's 4 OCPU/24GB —
  do not reuse as-is once real specs arrive; recalculate).
- Cloudflare Tunnel hostname finalization — domain name is still
  pending too (ADR-055's Open Questions 7-8), separate from the compute
  question.

- **Morning, immediately, in parallel:**
  - Person 1: **contact institute IT right now** — server specs,
    root/sudo level, OS, outbound network policy, dedicated-vs-shared
    (ADR-055's Open Questions 1-4, 6), plus the two domain questions
    (7-8: institute subdomain vs. the `siliconinduction.in` placeholder,
    and who manages DNS). Also do the parallel-safe account setup above
    in the same window.
  - Person 2, same time: start Session 9 + Session 10 (both fully
    parallel-safe, per above) — there's a full day of real work here
    regardless of institute IT's response time.
- **Once server access is confirmed (today or later):** deploy the
  skeleton, finalize resource limits against real specs, run the first
  migration. This step's timing is now genuinely uncertain — see below.
- **Session 11** (triggers + seed data) follows the same day server
  access lands, not necessarily Day 1 itself if IT's response is slow.

**If institute IT hasn't responded by midday:** don't wait passively —
escalate through whatever channel gets a faster response (advisor,
department head, whoever owns the IT relationship), and keep working
the parallel-safe list above. This is the one place in the plan where
"keep working on something" and "the critical path is stalled" can both
be true at once — don't let the first fact hide the second. **If server
access lands after Day 1, Sessions 9-11's deployment steps (not the
code-writing, which should already be done) shift to Day 2, compressing
Auth into Day 2-3 instead of Day 2 alone** — a one-day slip here is
absorbable if caught immediately; treat it as a decision point to
re-confirm the rest of the week's schedule, not something to silently
carry forward uncorrected.

**End-of-day gate:** if this isn't done by end of Day 1, every following
day's estimate shifts by the same amount — this is the one day with zero
slack built in anywhere else in the plan.

### Day 2 — Auth (critical path) + first parallel work

- **Stream A:** Session 12 — Auth API in full: register, login, refresh
  (rotation + reuse detection), logout, password change/reset, rate
  limiting (5/min/IP, 15-min lockout — verify against `SACD.md` §5, not
  a remembered number), JWT (15min/7day). This is the one feature
  everything else needs — treat it as blocking, not parallel, today.
- **Stream B:** Flutter app shell, navigation scaffolding, login/register
  screens built against the PRD §7.1 contract — integrate with Stream
  A's real endpoints as soon as they're live today, don't wait for
  tomorrow.
- **Stream C:** Guest Access backend (separate auth middleware, per
  `SACD.md` §9) + Campus Navigator's pathfinding core (two-level
  Dijkstra over `campus_nodes`/`campus_floor_nodes`) — both are
  substantially independent of Auth's internals and can be built and
  unit-tested in isolation today.

**End-of-day gate:** login screen hits the real API, JWT persists, a
guest can access public content without an account.

### Day 3 — Content features

- **Stream A:** Clubs (backend + club-page Strapi linkage) + CMS/Strapi
  integration (9 content types, `/api/cms/*` proxy).
- **Stream B:** Campus Navigator UI (map rendering, search, resume-nav,
  locked routes) wired to Day 2's algorithm work, then Clubs UI.
- **Stream C:** Announcements (all audience types including
  `advisory_group`, resolved live from `faculty_advisor_group_id` —
  `BUSINESS_LOGIC.md` §3.2; this scope already includes `direct_messages`,
  no separate build needed) + **start** AttendX backend groundwork
  (five-check pipeline structure in Valkey) — deliberately starting this
  a day early rather than waiting for a clean slate on Day 4.

**End-of-day gate:** Campus Navigator, Clubs, CMS, and Announcements all
working end to end.

### Day 4 — AttendX (the highest-risk feature gets a full, undivided day)

- **All three streams on AttendX simultaneously**, split by layer rather
  than by feature today:
  - Backend: five-check pipeline (HMAC → timestamp → nonce GETDEL →
    session window → device dedup), dispute/override flows, both
    session-creation patterns (standalone advisor-group AND group-scoped-
    within-event, per the v4.3/ADR-051 relaxation).
  - Mobile: QR scanner screen (student), session-creation UI (teacher/
    Faculty Advisor), QR-display screen (mentor/colleague via
    `session_display_grants`, plus the staff full-bypass rule).
  - Live Q&A (WebSocket) — genuinely independent of AttendX, run it as
    the "third hand" today so AttendX gets full attention from the other
    two.

**End-of-day gate:** a full scan → check-in → dispute → override cycle
works end to end, on a real device, not just against a local emulator.

### Day 5 — Realtime completion + AttendX hardening starts early

- **Stream A:** Live Quiz (Kahoot-style WebSocket sessions).
- **Stream B:** Event Documents (`released_at` enforcement, server-side
  only) + Content Access Tracking (same tables, natural pairing).
- **Stream C:** **Dedicated AttendX load test** — run k6 against just the
  scan endpoint today, at meaningful concurrency, not waiting for the
  full-system test on Day 7. Any issue found here has two full days to
  fix; the same issue found on Day 7 has none. This is the single most
  important schedule decision in this plan — don't let it slip to "we'll
  get to it."

**End-of-day gate:** Live Quiz and Event Documents working; AttendX's
scan-path load characteristics known, not assumed.

### Day 6 — Dashboards + remaining features

- **Stream A:** Admin Dashboard (React/Vite) — user management, event
  approval, AttendX oversight, bulk import.
- **Stream B:** Faculty Incharge Dashboard (React/Vite) — club
  management, member requests, advisor-group views.
- **Stream C:** the remaining smaller-scope features, all in one day
  since none of them are individually complex: Induction Marks (depends
  on AttendX + Live Quiz score data, both done by now), App Feedback,
  Anti-Ragging Reporting (flag the institute/policy-review note from
  ADR-040 to a real person before treating this as launch-ready, not
  just schema-ready).

**End-of-day gate:** every one of the 16 features exists end to end.
Nothing left to *build* — Day 7 is verification, not construction.

### Day 7 — Hardening & Handover

- Full-system k6 load test at 2000 VUs (the actual PRD target, not the
  stale 500 figure that was already corrected in an earlier pass).
- Grafana dashboards verified live and actually showing data.
- **Manual regression pass across all 16 features** — Days 1-6 moved
  fast by design; this is where a human actually clicks through
  everything a student, teacher, mentor, advisor, and staff member would
  do, not just what automated tests cover.
- IT department handover prep: README tested end-to-end by someone who
  didn't write it, Docker Compose ops runbook, Cloudflare Tunnel
  management notes.
- Whatever the load test or regression pass surfaces gets fixed today —
  this is the buffer day, use it as one.
- APK build via Firebase App Distribution.

---

## Git workflow for parallel streams

- One branch per stream (`stream-a-backend`, `stream-b-mobile`,
  `stream-c-realtime`), merged to `main` at least twice a day — end of
  morning, end of day, minimum. Longer-lived branches are exactly what
  causes painful merges in a compressed timeline; don't let any stream's
  branch outlive a day without merging.
- Two streams should never be the primary editor of the same file at the
  same time — if Stream A and Stream C both need to touch, say,
  `announcements`-related backend code on the same day, that's a signal
  to hand it to one stream for the day, not split it.
- Each Claude Code session should end with a Session Output Note
  (`docs/decisions/session_output_note.md`, per `CLAUDE.md`) — with three
  parallel streams, this is what keeps the other two streams (and the
  human not currently driving that session) from having to re-derive
  what happened by reading the diff cold.

## What this plan deliberately does NOT do

It doesn't cut any of the 16 features, any NFR in PRD §8, or any ADR's
decision. What it does instead: reorders AttendX earlier (Day 3-5
instead of implied-last), splits load testing into an early
scan-path-specific run (Day 5) plus a full-system run (Day 7) instead of
one big-bang test, and assumes continuous integration between streams
rather than a single merge at the end. If Day 1 or Day 4 slip, the
schedule that absorbs it should be a conscious decision at that point —
not a silent slip discovered on Day 7.

---

## Cross-references

- Session-by-session technical breakdown (what each session actually
  builds): `tasks.md` Sessions 9-12, and the "repeat for" pattern for
  the remaining features.
- Feature-by-feature deliverable content (unchanged by this plan):
  PRD §10's phase table, kept for deliverable detail even though its
  duration/status columns are superseded here.
- Security requirements every feature must meet: `SACD.md`.
- Account/infra setup detail: `manual_steps.md`.
