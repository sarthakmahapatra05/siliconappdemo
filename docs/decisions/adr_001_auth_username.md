# ADR-001: SIC (Username) Not Email as Auth Identifier

**Status:** Decided
**Deciders:** Debansu, Sarthak

## Context

Every user in the system needs a stable, unique login identifier. The
institute already assigns every student and teacher a Student
Identification Code (SIC) — an opaque code like `24BCSH86` — that's
issued at enrollment/employment and never changes. Email addresses were
the obvious default choice for a web app's login identifier, but this
project's actual population doesn't have a reliable institute-issued
email at the point students first need to log in (accounts are
pre-seeded from institute data before induction week, not self-registered
with a verified email).

## Decision

`users.username` (the SIC) is the sole authentication identifier.
`users.email` (added later, v4.3, ADR-034) is a contact/notification
field only — it does not participate in login and does not supersede
this decision.

## Alternatives Considered

- **Email as the login identifier.** Rejected: no institute-verified
  email exists at seeding time for most students; would require an
  email-verification flow (with SMTP, which the project explicitly
  doesn't have provisioned — see ADR-006) before the app was even usable
  on day one.
- **Both email and SIC as interchangeable login identifiers.** Rejected
  as unnecessary complexity — two ways to identify the same account
  means two things to keep in sync and two attack surfaces for account
  enumeration, for no real benefit when the SIC alone is already
  guaranteed unique and pre-populated.

## Consequences

- The SIC is treated as an **opaque string everywhere** — the app never
  parses it for meaning (no assumption about batch year, department code,
  etc. being embedded and extractable from its format). See
  `context.md` §13.
- Password reset without email verification is harder — this is exactly
  why ADR-006 defers self-service, email-based password reset and relies
  on an admin-initiated reset as the interim path.
- Adding `users.email` later (v4.3) was a low-risk, additive change
  specifically because this ADR's boundary was respected — email is
  layered on as a contact field without touching the auth path at all.

## References

- Schema: `SiliconInduction_DB_Schema_v4_2.md` §3.1 (`users.username`, `users.email`)
- `context.md` §13 (SIC Format Rule)
- `SACD.md` §4 (JWT Security), which assumes this identifier throughout
- ADR-006 (password reset deferred), ADR-034 (users.email added, v4.3)
