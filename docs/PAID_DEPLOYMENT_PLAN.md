# PAID_DEPLOYMENT_PLAN.md — SiliconInduction Paid Infrastructure Setup Guide

**Companion to:** `PRODUCTION_PLAN.md` (the current, active free-tier plan)
**Status:** Not currently in use. Intended for a separate branch of the
repository, implemented only if/when the project moves off the free-tier
Oracle+Firebase stack. This document does not replace `PRODUCTION_PLAN.md`
— both are maintained in parallel; the free-tier plan remains the active
deployment target until a deliberate decision is made to switch.
**Built:** 2026-07-19, following the same fact-checking discipline applied
throughout this project — every pricing and SLA claim below is verified
against the provider's own documentation, not estimated or carried over
from a prior draft.

---

## Why this exists, and why it isn't Railway

An earlier comparative-infrastructure exercise (see `context.md` §20.2)
evaluated Railway as a paid alternative and found it materially wanting on
the two things that actually matter for a "paid, production-grade" plan:

- **No contractual SLA on the affordable tier.** Railway's Pro plan
  ($20/seat/month base) carries no uptime guarantee at all — SLOs
  (not contractual SLAs) start at Business Class, true SLAs are
  Enterprise-only and negotiated case-by-case. Railway also had a
  platform-wide ~8-hour outage on May 19, 2026.
- **Understated real cost.** The true cost for this project's stack
  (2 seats + metered compute across 4 containers) works out to roughly
  $70–100+/month, not the ~$54–65 originally estimated.

**This plan uses AWS instead**, specifically because AWS publishes real,
contractual SLAs with service-credit tables for every service used
below — verified directly from AWS's own SLA pages, not a vendor's
marketing claim:

| Service | Published SLA | Source |
|---|---|---|
| Lightsail instances (single) | 99.5% Monthly Uptime, service credits below 99.5% | AWS Lightsail Instance & Block Storage SLA |
| Lightsail instances (multi-AZ) | 99.99% Monthly Uptime | Same |
| Lightsail managed databases (Standard) | No separate SLA published for Standard plans — see caveat below | AWS Lightsail Managed Databases SLA |
| Lightsail managed databases (High Availability) | 99.95% Monthly Uptime | Same |

**Correction (2026-07-19, second verification pass):** an earlier draft
of this table stated a blanket 99.95% SLA for "Lightsail managed
databases." Re-checked against AWS's own SLA document directly: **the
99.95% figure applies specifically to High Availability plans, not
Standard plans.** This matters for the cost model below — the SLA-backed
choice is the HA tier, not the cheaper Standard tier, and the two are
priced very differently.

This is the actual point of a "paid, production-grade" plan: paying for a
**contractual reliability guarantee with financial consequences if AWS
fails to meet it**, not just paying more for the same no-guarantee
situation the free tier already has.

---

## Database: Lightsail Managed Database, not RDS

**Corrected (2026-07-19) — an earlier draft of this document specified
AWS RDS for PostgreSQL.** On review, Lightsail has its own managed
PostgreSQL database service, which is the better fit for this project at
its current scale, for three concrete reasons — not a stylistic
preference:

1. **Same SLA family, one provider.** Lightsail's own SLA document
   (verified directly, not estimated) confirms the same 99.95% figure
   RDS offers, at the High Availability tier. There's no reliability
   gain from using RDS instead.
2. **Simpler networking.** A Lightsail managed database sits on the same
   private network as a Lightsail instance by default — no separate VPC
   peering / security-group configuration between two different AWS
   product families (Lightsail and RDS are architecturally distinct
   services under the hood, even though both ultimately run on AWS).
3. **Matches the team's actual operational capacity.** RDS's extra
   features (read replicas, cross-region replication, deep parameter
   group tuning) solve problems this project doesn't have at 1,000-2,000
   student scale, and add configuration surface a 2-person team doesn't
   need to carry. Lightsail's own documentation describes the Lightsail→
   RDS migration path as "a planned migration, not an emergency" if
   those needs ever materialize — i.e., this is a reversible choice, not
   a dead end.

**PostgreSQL 16 confirmed supported** — checked directly against AWS's
live Lightsail documentation (not a cached/stale page; one older FAQ
result found during research incorrectly implied a version ceiling of
12, but the current, authoritative docs page confirms 12 through 16 are
available, with 11 and earlier already deprecated). This project's
`postgres:16-alpine` requirement is not a blocker either way.

**One genuinely open verification item, not resolved by anything found
during research — flagged explicitly rather than assumed:** whether
Lightsail's managed PostgreSQL whitelists the `pg_trgm` extension, which
this schema's `questions.tags` search index depends on
(`SCHEMA_DESIGN_DECISIONS.md` §1NF section). Every other major managed-
Postgres provider checked (RDS, Google Cloud SQL, Alibaba RDS) supports
`pg_trgm` by default — it's one of the most common, lowest-risk
extensions — but no Lightsail-specific confirmation was found. **Action
before implementation:** on a real Lightsail Postgres instance, run
`CREATE EXTENSION pg_trgm;` — a 30-second check — before committing to
this architecture for real. If it's unavailable, the fallback is RDS
specifically for this one requirement, or a `LIKE`/`ILIKE`-based tag
search without trigram indexing (acceptable at this project's scale,
though a lesser feature than what the free-tier plan's schema currently
assumes).

---

## Cost Model (verified against AWS's own pricing page, checked 2026-07-19)

**Important region-specific caveat, found during verification and worth
flagging prominently rather than discovering it after committing:**
**Lightsail plans deployed in Mumbai (`ap-south-1`) — along with Sydney,
Jakarta, Malaysia, Hong Kong, and São Paulo — include HALF the standard
data transfer allowance for the same price** as other regions. A
$24/month compute plan that includes 4TB of transfer elsewhere includes
only 2TB in Mumbai. This doesn't change the base price, but it does
change how much headroom that price buys — budget data transfer
accordingly, and monitor it rather than assuming the advertised
allowance applies uniformly.

**Second correction from this same verification pass:** an earlier draft
of this document estimated compute at "~$20–24/month" for "2 vCPU, 4GB
RAM," and database at "~$15/month" for RDS. Neither figure was checked
against a primary source at the time. Both are now verified directly
against AWS's own Lightsail pricing page (PDF, provided by project owner,
checked 2026-07-19):

| Component | Plan | Price | Verified spec |
|---|---|---|---|
| Compute (API + Strapi + Nginx) | Lightsail General Purpose, $24/mo tier | **$24/month** | 4GB RAM, 2 vCPU, 80GB SSD, 4TB transfer (→2TB in Mumbai) |
| Database (PostgreSQL) | Lightsail Managed DB, Small plan, Standard | **$30/month** | 2GB RAM, 1 core, 80GB SSD, 100GB transfer, data encrypted |
| Database — SLA-backed alternative | Lightsail Managed DB, Small plan, High Availability | **$60/month** | Same spec as above + standby replica in a second AZ — this is the tier that actually carries the verified 99.95% SLA |
| Cache (Valkey) | Self-hosted on the compute instance | $0 additional | No managed Valkey service exists worth paying for at this scale — same self-hosted architecture as the free-tier plan, just running on paid compute |
| CDN/Tunnel | Cloudflare Tunnel, free tier | $0 | Unchanged from the free-tier plan — Cloudflare's free tier is already appropriate at this scale regardless of what's behind it |
| File storage | Firebase Storage, free tier | $0 | Unchanged — switching to S3 would be a real migration for no reliability gain; Firebase's free tier isn't the reliability bottleneck here |
| Static IP | Free while attached to a running instance | $0 | Bundled with the Lightsail instance at no extra charge while attached |
| **Floor (Standard DB, no DB-level SLA)** | | **~$54/month** | $24 compute + $30 DB |
| **Floor (HA DB, SLA-backed)** | | **~$84/month** | $24 compute + $60 DB — the tier that matches this document's stated goal of a contractual reliability guarantee |

**Which tier to actually use is a real decision, not a default:** the
Standard DB plan ($30/mo) has no published uptime SLA of its own — only
the High Availability plan ($60/mo) does. If the entire point of this
paid plan is "pay for a guarantee," the honest floor is **~$84/month**
(HA database), not ~$54/month. Using the Standard DB plan to save $30/mo
is a legitimate choice for a project at this scale, but it should be a
deliberate tradeoff decision, not an oversight — same discipline applied
to Railway's SLA gap in `context.md` §20.2: know which tier you're
actually paying for.

**This is a genuine floor, not a ceiling.** Data transfer overages
($0.09/GB beyond the plan allowance, remembering Mumbai's allowance is
halved), and any snapshot retention beyond what's bundled all add to
this floor under real usage. Treat $54/month (Standard DB) or $84/month
(HA DB) as realistic planning floors, not hard ceilings — anything
meaningfully above either number is a signal to review actual usage
against the plan tier chosen, not a surprise.

**One-time cost, unchanged from the free-tier plan:** $25 Google Play
Console developer registration — applies regardless of hosting choice.

---

## What This Plan Does NOT Include (be explicit about the tradeoff)

- **Standard database plan by default, not High Availability.** As
  covered in the Cost Model above, the ~$54/month floor uses the
  Standard DB plan ($30/mo), which carries **no published uptime SLA of
  its own** — only the HA plan ($60/mo, ~$84/month floor) does. This
  document defaults its worked examples to Standard for cost
  proportionality (a B.Tech induction-week app, not a 24/7
  revenue-critical service), but this is the single most consequential
  tier decision in the whole plan — if a database-level failure during
  the specific week AttendX matters most is judged an unacceptable
  risk, upgrading to HA is a same-tier change (not a redesign) and
  should be the default choice instead, not an afterthought.
- **Single Lightsail compute instance, not multi-AZ compute.** The
  99.99% multi-AZ SLA figure requires deploying the compute layer across
  2+ Availability Zones with a load balancer in front — effectively
  running the stack twice. Not proposed here as the default, given the
  cost roughly doubles for a project at this scale, but named explicitly
  as the documented upgrade path rather than left unstated.

---

## PHASE 0 — Accounts You Need Before Starting

Same accounts as `PRODUCTION_PLAN.md` Phase 0 (Google account, Cloudflare,
GitHub), plus:

- **AWS account** — go to aws.amazon.com, sign up with the project's
  dedicated Google account email (not a personal account — same
  discipline as `PRODUCTION_PLAN.md`'s guidance). Requires a credit card;
  unlike Oracle's Always Free tier, AWS Lightsail and RDS are billed from
  the start — there is no equivalent "authorization check only" step.
  **Set a AWS Budget alert immediately after account creation** (Billing
  → Budgets → Create budget, e.g. alert at $50/month) — this is not
  optional for a team on a fixed budget; it's the safety net against the
  overage scenarios named above.

---

## PHASE 1 — AWS Lightsail Setup

### 1.1 — Create the Lightsail Instance

1. AWS Console → **Lightsail**
2. **Create instance**
3. **Instance location:** Asia Pacific (Mumbai) — `ap-south-1`. Same
   region as the free-tier plan's Firebase Storage (see
   `PRODUCTION_PLAN.md` Phase 2, and `context.md` §19/§20 for why Mumbai
   is the right choice for anything Google-Cloud-adjacent) — keeping
   compute and file storage in the same region minimizes latency between
   them, unlike the free-tier plan's deliberate Hyderabad/Mumbai split
   (which exists there specifically because Oracle has a closer region
   Google Cloud doesn't — that reasoning doesn't apply here, since this
   plan isn't using Oracle at all). **Added 2026-07-24, verified
   independently:** Mumbai isn't just the better choice here, it's the
   only one available for Lightsail specifically — AWS does have a
   Hyderabad region (ap-south-2) for its general infrastructure, but
   Amazon Lightsail as a product is only offered in a subset of AWS
   regions, and ap-south-2 isn't among them. There was never a genuine
   Hyderabad-vs-Mumbai tradeoff to make for this particular service.
4. **Instance image:** OS Only → Ubuntu → Ubuntu 22.04 LTS
5. **Instance plan:** General Purpose, **$24/month tier** (4GB RAM, 2
   vCPU, 80GB SSD, 4TB transfer — halved to 2TB in Mumbai; verified
   directly against AWS's Lightsail pricing page, not estimated) as the
   recommended starting point — matches the free-tier VM's Docker
   Compose stack (API, Strapi, Valkey, Nginx, Cloudflare Tunnel)
   reasonably, though with less headroom than the free-tier VM's
   4 OCPU/24GB (Oracle's Always Free allocation is unusually generous;
   no paid tier at a comparable price matches it — this is an accepted
   tradeoff of moving to a provider with a real SLA).
6. **Identify instance:** name it `siliconinduction-paid-server`
7. **Create instance**

### 1.2 — Networking

Lightsail bundles a static IP with each instance at no extra charge
while attached (see cost model above for the idle-IP charge to avoid).
Note the assigned public IP — needed for SSH, same as the free-tier
plan's Oracle VM.

### 1.3 — Firewall

Lightsail's built-in networking tab defaults to SSH (port 22) open. **Do
not open ports 80, 443, or any application port to 0.0.0.0/0** — same
zero-inbound-ports-except-SSH principle established in
`PRODUCTION_PLAN.md` Phase 1.3 for the free-tier plan. Cloudflare Tunnel
works identically here: an outbound-only connection from inside the
instance, requiring no inbound firewall exceptions for HTTP(S) traffic.

### 1.4 — Connect and Initial Setup

Identical to `PRODUCTION_PLAN.md` Phase 1.4–1.6 — SSH key download from
the Lightsail console (rather than a separately generated `.pem`, but the
same `chmod 400` / `ssh -i` connection pattern applies), then the same
`apt update`, Docker installation, and directory setup steps. Not
repeated here since nothing about that sequence changes based on the
underlying cloud provider — refer to `PRODUCTION_PLAN.md` Phase 1.4–1.6
directly.

---

## PHASE 2 — Lightsail Managed Database Setup

*Corrected 2026-07-19: this phase originally specified AWS RDS. See "Database:
Lightsail Managed Database, not RDS" above for why Lightsail's own managed
database service is used instead.*

### 2.1 — Create the Lightsail Managed Database

1. AWS Console → **Lightsail** → **Databases** → **Create database**
2. **Region and Availability Zone:** Asia Pacific (Mumbai) — same region
   as the compute instance from Phase 1, to keep the API-to-database path
   low-latency (unlike the free-tier plan's deliberate Hyderabad/Mumbai
   cross-region split, which exists there for a reason — Oracle having a
   closer region Google Cloud doesn't — that doesn't apply to an all-AWS
   setup)
3. **Database engine:** PostgreSQL — choose the latest available major
   version (confirm it resolves to 16 at creation time; verified
   available as of this writing, but Lightsail's "latest available"
   selector can advance)
4. **Plan tier — the real decision point:**
   - **Standard, Small ($30/mo):** 2GB RAM, 1 core, 80GB SSD, 100GB
     transfer, data encrypted. No published SLA of its own (see Cost
     Model above).
   - **High Availability, Small ($60/mo):** same spec + a standby replica
     in a second Availability Zone, automatic failover. **This is the
     tier that carries the verified 99.95% SLA** — choose this one if
     the goal is a genuine contractual guarantee, not just "on AWS."
5. **Master database name / username / password:** set and store in a
   password manager — never hardcoded, never committed
6. **Identify database:** name it `siliconinduction-db`
7. **Create database**

### 2.2 — Network Access

Lightsail managed databases default to **private networking** — reachable
from Lightsail instances in the same account/region without additional
VPC configuration. Confirm "Public Mode" is **disabled** (it's off by
default, but verify explicitly rather than assume) — this is the
Lightsail-native equivalent of the free-tier plan's "zero inbound ports"
principle, applied to the database. If public mode is ever temporarily
needed for a local migration/debugging session, enable it only for that
session and disable it again immediately after — never leave it on.

### 2.3 — Two Databases, One Instance (mirrors the free-tier plan's resolved architecture)

Per `TAD.md` Section 2's resolved decision (A1): one Postgres instance,
two databases (`silicon_app`, `silicon_cms`) — not two separate database
services. This principle carries over identically here: connect via
`psql` after creation and run `CREATE DATABASE silicon_app;` /
`CREATE DATABASE silicon_cms;`, each with its own role/credentials. The
reasoning is unchanged regardless of hosting provider: Postgres
architecturally cannot create a cross-database FK, so a second managed
database instance would buy no additional isolation while doubling the
database cost line in this plan's budget.

### 2.4 — Verify `pg_trgm` Availability (do this before going further)

**This is the one open verification item flagged above — resolve it
here, at this step, before building anything on top of it:**

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
-- If this succeeds: proceed as planned.
-- If this fails (permission denied / extension not available):
--   this schema's tag-search index (SCHEMA_DESIGN_DECISIONS.md,
--   1NF section) needs a fallback — either move this one piece to
--   RDS specifically, or degrade tag search to LIKE/ILIKE without
--   trigram indexing. Do not discover this after Session 10's
--   migrations have already run.
```

### 2.5 — Connection from the Lightsail Compute Instance

`DATABASE_URL` in `.env` points at the managed database's private
endpoint (found in the Lightsail console after creation, format
`ls-{random}.{region}.rds.amazonaws.com:5432` — Lightsail managed
databases use RDS infrastructure under the hood, hence the `.rds.`
in the hostname, but this is accessed and billed entirely through the
Lightsail console/pricing, not the separate RDS product) rather than
`pgbouncer:5432` as in the free-tier Docker Compose setup. **PgBouncer
still runs — on the Lightsail compute instance, in front of the managed
database connection** — the transaction-mode pooling requirement
(Section 2/3 of `TAD.md`, the no-SEQUENCE-PKs constraint) doesn't change
just because the database moved to a managed service; Lightsail's
managed database doesn't provide its own connection pooler equivalent to
PgBouncer's transaction mode, so this piece of the architecture is
unchanged, just pointed at a different backend.

---

## PHASE 3 — Cloudflare Setup

**Identical to `PRODUCTION_PLAN.md` Phase 2** — Cloudflare Tunnel setup,
domain configuration, and the same domain-placeholder caveat
(`siliconinduction.in` pending the institute's real domain — see
`_MANIFEST.md` CR-1) apply exactly the same way regardless of which cloud
provider sits behind the tunnel. Not repeated here — follow
`PRODUCTION_PLAN.md` Phase 2 directly, substituting this plan's Lightsail
public IP wherever the free-tier plan references the Oracle VM's IP.

---

## PHASE 4+ — Docker Compose, Dockerfiles, Database Init

**Same caveat as `PRODUCTION_PLAN.md` Phase 3+:** the actual Docker
Compose file should be built fresh when this plan is actually
implemented (on its own branch, per the project owner's framing), using
`TAD.md` Section 2's service list as the base — with two adjustments
specific to this paid plan:

1. **No `postgres` container** — the Lightsail Managed Database replaces
   it. `pgbouncer` remains, pointed at the managed database's private
   endpoint instead of a local `postgres` service.
2. **Everything else unchanged**: `valkey`, `strapi`, `api`, `dashboard`,
   `nginx`, `cloudflare-tunnel`, and the `prometheus`/`grafana`/`loki`
   monitoring stack all run on the Lightsail instance exactly as they
   run on the free-tier Oracle VM — same images, same versions (Valkey
   9-alpine, per ADR-004), same health checks (`TAD.md` Section 7).

---

## Migration Path (free-tier → this plan, if that decision is ever made)

Not detailed step-by-step here (out of scope for a document about a
not-yet-implemented target), but the shape of it, for planning purposes:

1. `pg_dump` the free-tier Postgres instance (both `silicon_app` and
   `silicon_cms` databases)
2. Restore into the new Lightsail Managed Database (`pg_restore`), after
   running the `pg_trgm` verification (Phase 2.4) so any needed fallback
   is already resolved before real data lands on it
3. Update `.env` `DATABASE_URL` to point at the managed database's
   private endpoint
4. Redeploy the application containers on the new Lightsail instance
   (fresh clone + Docker Compose up, not a live migration of the VM
   itself — Oracle and AWS are different providers, there's no
   "move the VM" option)
5. Update Cloudflare Tunnel configuration to point at the new instance's
   tunnel token
6. Verify via `TAD.md` Section 7's health-check endpoints before cutting
   over DNS/tunnel traffic fully
7. Keep the free-tier Oracle VM running in parallel until the new plan is
   confirmed stable — don't decommission the working free-tier
   deployment until the paid one has been verified under real load

---

## Cross-references

- Free-tier plan (currently active): `PRODUCTION_PLAN.md`
- Why Railway was rejected: `context.md` §20.2
- Service architecture (unchanged by hosting provider): `TAD.md` Sections 2-7
- Domain placeholder status: `_MANIFEST.md` CR-1
- This document does not change the free-tier plan's active status — see
  the Status note at the top of this file
