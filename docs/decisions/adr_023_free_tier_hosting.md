# ADR-023: Hosting Platform — Free Tier Only, No Railway

**Status:** Decided (2026-07-19; formally assigned an ADR number 2026-07-24)
**Deciders:** Debansu, Sarthak

## Context

A paid-infrastructure alternative (Railway) was investigated as a
possible upgrade path from the Oracle Cloud Always Free setup (ADR-003),
in case the free tier's compute proved insufficient. This needed a
fact-check before being seriously considered.

## Decision

Stay 100% free tier — Oracle Cloud Always Free + Firebase free tier +
self-hosted Valkey/Strapi/Postgres. No Railway, no other paid hosting.

## Alternatives Considered

- **Railway (paid tier).** Fact-checked and rejected: the comparison that
  motivated considering it turned out to **overstate reliability** (no
  SLA on the relevant Pro tier — a paid tier isn't automatically more
  reliable than a well-configured free one) and **understate cost**
  (~$70-100+/month realistically, not the ~$54-65 originally assumed).
  Findings recorded in `context.md` §20.2 for future reference, in case
  this gets re-evaluated later — but not applied now.
- **A different paid cloud provider entirely.** Not seriously evaluated
  once the Railway fact-check itself came back unfavorable — no reason
  to re-run the same cost/reliability analysis against a different paid
  option when the free-tier setup (ADR-003, ADR-004, ADR-005) was already
  working and meeting the project's actual scale requirements
  (1,000–2,000 students, see PRD §8.4).
- **PAID_DEPLOYMENT_PLAN.md's Lightsail plan.** Exists as a fully
  researched, ready-to-activate fallback — not chosen now, but
  deliberately kept current (see that document's own change history) in
  case free-tier compute ever proves genuinely insufficient under real
  load testing.

## Consequences

- Monthly cost: $0 (one-time Google Play $25 registration fee aside).
- The paid-plan option remains documented and current
  (`PAID_DEPLOYMENT_PLAN.md`) specifically so that switching later, if
  ever needed, doesn't require redoing this research from scratch — it's
  a deliberately maintained fallback, not dead documentation.
- This decision predates being assigned an ADR number — same history as
  ADR-022 (see that ADR's Consequences section).

## References

- `context.md` §20.2 (full fact-check record, Railway comparison)
- `_BRIEFING.md` Key Decisions table
- `PAID_DEPLOYMENT_PLAN.md` (the researched-but-inactive fallback)
- ADR-003 (Oracle Cloud VM, the free-tier compute this decision keeps)
