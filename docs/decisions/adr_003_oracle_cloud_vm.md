# ADR-003: Oracle Cloud VM Not College Server (Hyderabad Region)

**Status:** SUPERSEDED by ADR-055 (2026-07-26) — see that ADR. Kept here for the historical reasoning; do not build against this decision anymore.
**Deciders:** Debansu, Sarthak

## Context

The system needs to run somewhere reachable from students' and faculty's
phones during induction week, with no ongoing hosting cost (this is a
final-year student project, not an institutionally-funded one — see
`SiliconInduction_PRD_v1_7.md` §2.2 "Why Build vs Buy"). Two realistic
options existed: run on institute-owned server hardware, or use a cloud
provider's free tier.

## Decision

Oracle Cloud's Always Free tier (ARM Ampere A1.Flex, 4 OCPU/24GB RAM,
permanent — no trial expiry) hosts the entire system, in the
**Hyderabad region (`ap-hyderabad-1`)**.

**Region correction, 2026-07-19:** the region was originally going to be
Mumbai, based on an incorrect assumption that the institute was in Pune.
The institute is Silicon University, Bhubaneswar, Odisha — Hyderabad
(~837km) is substantially closer than Mumbai (~1362km), so Hyderabad was
selected once the actual institute location was confirmed. See
`context.md` §19 for the full record of this correction, including why
it wasn't caught sooner.

## Alternatives Considered

- **Institute-owned server.** Rejected: creates a dependency on the IT
  department for provisioning, firewall rules, and maintenance — exactly
  the kind of shared-infrastructure risk during a single, high-stakes
  induction-day event that a self-hosted, self-controlled deployment
  avoids. Also means the project stops working the moment the student
  developers graduate and lose institute server access. **(2026-07-26:
  this is what ADR-055 now adopts — not because this reasoning was
  wrong, but because Oracle's credit-card requirement at signup turned
  out to be a hard blocker neither developer could clear in time. The
  risks named here are real and now need active mitigation, not
  retroactive dismissal — see ADR-055's Consequences.)**
- **A paid cloud tier or managed platform (e.g. Railway).** Investigated
  and rejected — see `context.md` §20.2, which fact-checked a Railway
  comparison and found it both less reliable (no SLA on the relevant
  tier) and more expensive than assumed. See ADR-023 for the formal
  free-tier-only hosting decision this fed into.
- **Mumbai region (original plan).** Superseded by the Hyderabad
  correction above once the institute's real location was confirmed.

## Consequences

- **Home region is locked at account creation** — Oracle Always Free
  tenancies cannot change region after signup. This makes the region
  choice unusually high-stakes to get right before provisioning (see
  `manual_steps.md` Part 1.2).
- Zero inbound ports on the VM — all access via Cloudflare Tunnel (an
  architectural consequence documented throughout `TAD.md` §2 and
  `manual_steps.md` Part 3.2).
- Firebase/Google Cloud services remain in Mumbai regardless (Google
  Cloud has no Hyderabad region) — see the "Region split" glossary entry
  in `_GLOSSARY.md` for why this isn't an inconsistency.

## References

- `context.md` §2 (tech stack), §19 (full region correction record)
- `manual_steps.md` Part 1.2, Part 3
- ADR-023 (free-tier-only hosting)
