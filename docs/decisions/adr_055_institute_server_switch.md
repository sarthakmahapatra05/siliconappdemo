# ADR-055: Switch to Institute-Provided Server (Supersedes ADR-003)

**Status:** Decided 2026-07-26 — **partially specified, pending details from institute IT** (1 of 6 original open questions answered — server is in Bhubaneswar, likely near/on campus; specs, root access, OS, network policy, and dedicated-vs-shared status still pending, plus 2 new domain questions added the same day)
**Deciders:** Debansu, Sarthak

## Context

ADR-003 chose Oracle Cloud's Always Free tier specifically to avoid a
dependency on institute IT for provisioning, firewall rules, and
maintenance. That reasoning was sound at the time and remains sound in
principle — but Oracle Cloud's signup flow requires a credit card for
identity verification (a $1 authorization, immediately reversed, no
actual charge for Always Free resources — this was already documented
in `manual_steps.md` Part 1.2, but the *requirement itself*, not just the
charge amount, turns out to be the blocker). Neither Debansu nor Sarthak
has a credit card, and asking the institute for one is not viable on the
current timeline — this project is on a 7-day compressed build (see
`SEVEN_DAY_PLAN.md`), and a credit-card request through institute
channels is exactly the kind of dependency that doesn't resolve in
hours.

## Decision

Switch compute hosting from Oracle Cloud to an **institute-provided
server**. This is a compute-layer change only — Firebase (file storage,
FCM) and Cloudflare (tunnel, DNS) are unaffected in principle, since
neither requires a credit card for the free-tier features this project
uses; both should keep working regardless of whose hardware runs the
Docker containers. That assumption needs verification once the actual
server's network policy is known (see Open Questions).

## Alternatives Considered

- **Find a credit card another way** (a third person's card, a virtual/
  prepaid card, a different cloud provider with a lower-friction free
  tier). Not pursued given the timeline — chasing this down has an
  unknown resolution time, and the institute-server option was
  immediately available.
- **A different cloud provider's free tier.** Not evaluated in depth —
  most major providers (AWS, GCP, Azure) have the same credit-card
  requirement at signup; this wasn't specific to Oracle.
- **Stay on Oracle, delay the timeline until a card is available.**
  Rejected outright given the 7-day constraint has no slack (see
  `SEVEN_DAY_PLAN.md`'s own framing) — delaying Day 1 by an unknown
  number of days to solve a card-acquisition problem is a worse risk
  than the institute-server dependency ADR-003 originally avoided.

## Consequences

**Real risks being accepted, named explicitly rather than glossed over**
(these are exactly what ADR-003 flagged when rejecting this option the
first time):
- Dependency on institute IT for provisioning, firewall rules, and
  ongoing access — timeline risk if IT response time doesn't match the
  7-day build's pace.
- The project's continuity beyond the current developers' graduation now
  depends on institute IT retaining and managing server access, not on a
  self-service cloud account either developer controls directly.
- Unknown until confirmed: server specs (CPU/RAM/storage — everything in
  `RECOVERY.md`'s Postgres tuning and `VALKEY_SETUP.md`'s memory limits
  was sized against Oracle's specific 4 OCPU/24GB allocation and needs
  re-validating, not assumed to transfer), OS, root/sudo access level,
  and outbound network policy (Cloudflare Tunnel needs outbound HTTPS
  access from the server — institute networks sometimes restrict this
  more than a cloud VM would by default).

**Possible upside, not yet confirmed:** if the institute server is
physically on or near campus in Bhubaneswar, it may have *better*
latency to students/faculty than Oracle's Hyderabad region did — the
whole reason Hyderabad was chosen over Mumbai (ADR-003) was proximity to
the institute. Worth checking, not assuming.

**Documents that need rework once server details are confirmed** (flagged
now so nothing is silently forgotten, not rewritten yet — guessing specs
wrong and rewriting twice costs more time than waiting for real numbers):
- `manual_steps.md` Part 1.2 (Oracle account), Part 2 (Cloudflare —
  likely still valid, verify outbound policy), Part 3 (VM provisioning —
  replace with institute server access steps)
- `PRODUCTION_PLAN.md` (entirely Oracle-specific — needs a parallel
  institute-server version or a full rewrite)
- `RECOVERY.md` (Postgres tuning parameters sized for 4 OCPU/24GB)
- `VALKEY_SETUP.md` (memory limits sized against the same assumption)
- `TAD.md` §2 (Infrastructure — Oracle region, VM specs)
- `SEVEN_DAY_PLAN.md` Day 1 (the "start Oracle account creation
  immediately" action item — replaced with "contact institute IT for
  server access immediately," same urgency, different target)

## Open Questions (blocking full re-plan, not blocking this ADR's existence)

**Q5 answered 2026-07-26: Bhubaneswar.** Good news, not just an answer —
if this is on or near Silicon University's own campus, it's likely
*better* latency to students/faculty than Oracle's Hyderabad region
ever was (the whole reason Hyderabad was chosen over Mumbai in ADR-003
was proximity to the institute). Still worth confirming whether it's
literally on-campus or at a separate facility in the city, but not
blocking.

**Still open (1-4, 6), team to confirm with institute IT — optimal answer noted for each so it's clear what to push for, not just what's acceptable:**

| # | Question | Optimal answer | Why it matters if less than optimal |
|---|---|---|---|
| 1 | Server specs (CPU/RAM/storage)? | ≥4 cores, ≥16GB RAM, ≥100GB storage — matches or approaches Oracle's 4 OCPU/24GB that `RECOVERY.md`'s Postgres tuning and the PRD's 1,000-2,000-concurrent-user target were sized against | Lower specs are workable (this is a college induction app, not enterprise SaaS) but need `RECOVERY.md`'s tuning parameters recalculated, not reused as-is — see Consequences above |
| 2 | Root/sudo access? | Full root/sudo for the dev team, not IT-managed layers | Without it, Docker Compose as currently designed may not be deployable at all — this is close to a hard requirement for the plan as built, not a preference |
| 3 | OS? | Ubuntu 22.04 or 24.04 LTS — every command in `manual_steps.md` already assumes this, zero rework needed | Any Debian-based distro needs only minor adjustment; anything else (RHEL/CentOS/Windows Server) is a real rework, not a minor one — flag immediately if this is the case, don't let it surface on Day 1 |
| 4 | Outbound network policy? | Unrestricted outbound HTTPS (443) — this is all Cloudflare Tunnel needs, and it's rarely blocked even on restrictive institutional networks | If there's a mandatory outbound proxy the tunnel would need to route through, that's worth knowing now, not when the tunnel fails to establish |
| 6 | Dedicated or shared? | Dedicated to this project | If shared with other institute workloads, that's the same resource-contention risk `TAD.md` already documents for the Oracle VM (which itself runs Postgres/Valkey/Bun/Strapi/Nginx/monitoring together) — now potentially compounded by unrelated institute systems too |

**Domain name — added 2026-07-26, per project owner request, since an
institute-owned server raises it naturally:**

| # | Question | Optimal answer | Why it matters if less than optimal |
|---|---|---|---|
| 7 | Does the institute have an existing domain/subdomain convention they'd want this under (vs. the `siliconinduction.in` placeholder `manual_steps.md`/`RECOVERY.md` already use)? | Institute provides a real subdomain (e.g. `induction.<institute-domain>`) | If not, `siliconinduction.in` remains the working placeholder — not blocking, already the documented fallback |
| 8 | Who manages DNS for that subdomain — does IT do a one-time CNAME delegation to Cloudflare and hand off, or does IT want to manage DNS/SSL themselves without Cloudflare in the loop? | One-time CNAME delegation, Cloudflare Tunnel architecture unchanged | If IT wants to manage DNS/SSL independently, that's a bigger architectural change — removes the zero-inbound-ports design `SACD.md` and `TAD.md` are built around, not just a domain-name swap |

**What can proceed in parallel, regardless of when these come back**
(added 2026-07-26): everything that doesn't require a running server —
Session 10's Drizzle schema files, Session 9's `docker-compose.yml`/SQL
scripts (with resource limits placeholdered, not guessed), Session 12's
Auth backend code (testable locally before final deployment), and all
Flutter/React UI work against the PRD §7 API contract. Only actual
*deployment* and DNS finalization are blocked. See `SEVEN_DAY_PLAN.md`'s
Day 1 for how this is being sequenced in practice.

## References

- ADR-003 (superseded by this ADR — see that file for the original
  reasoning, including why this alternative was rejected the first time)
- `SEVEN_DAY_PLAN.md` (the timeline constraint driving this decision)
- `manual_steps.md`, `PRODUCTION_PLAN.md`, `RECOVERY.md`,
  `VALKEY_SETUP.md`, `TAD.md` §2 (all pending rework per Consequences above)
