# ADR-015: Admin and Developer as Separate Staff User Type (Supersedes ADR-010)

**Status:** Decided — supersedes ADR-010
**Deciders:** Debansu, Sarthak
**Date:** Demo feedback round, documented `context.md` §18.5/§18.10

## Context

The original design (ADR-010) put `is_admin`/`is_developer` boolean flags
directly on the `teachers` table, protected by a
`trg_prevent_self_elevation` trigger that stopped a teacher from granting
themselves admin. Demo feedback surfaced a real conceptual problem with
this: admins and developers (Debansu and Sarthak specifically) aren't
teachers at all — they're system operators. Modeling them as "a teacher
with a special flag" was a category error, not just an implementation
detail, and it meant the self-elevation trigger was doing double duty as
both a genuine security control and a patch over the wrong data model.

## Decision

`staff` is a separate `user_type` value (alongside `student`, `teacher`,
`guest`), with `staff.staff_role IN ('admin', 'developer', 'it_support')`.
`teachers.is_admin`/`is_developer` are removed entirely — there is
nothing left on `teachers` for a self-elevation trigger to guard, so
`trg_prevent_self_elevation` is removed too, not replaced.

The security model built on top of this (see `SACD.md` §3) is the real
payoff: `REVOKE INSERT, UPDATE ON staff FROM app_role` — the running
application's own database connection cannot create or modify staff
accounts under any circumstances. Only `developer_role` (a direct
database credential, not reachable through the API) can.

## Alternatives Considered

- **Keep the boolean-flag model, just tighten the trigger.** Rejected —
  this treats the symptom (a self-elevation risk) without fixing the
  underlying category error (admin/developer aren't teachers). A
  DB-level `REVOKE` is also a fundamentally stronger guarantee than any
  application-level trigger logic, since it holds even if the trigger
  itself had a bug.
- **A generic `roles` table with many-to-many role assignment.** Rejected
  as more flexibility than this project's actual population needs —
  there are exactly two staff accounts (Debansu, Sarthak), both
  `developer`. A dedicated small table with a 3-value ENUM is simpler and
  just as correct for this scale; see `SCHEMA_DESIGN_DECISIONS.md` §13
  for the broader principle this reflects (model what actually exists,
  not a maximally general abstraction of it).

## Consequences

- Column-level privilege count changed (see `SACD.md` §2's count
  history) — this ADR is the reason the count went from 5 to 4 at the
  time (later grew again for unrelated v4.3/2026-07-24 reasons).
- Every place in the documentation that described the old boolean-flag
  model needed updating — this correction rippled through `context.md`
  §8, the schema doc's own privilege table, and `TAD.md` §3, and several
  of those updates were themselves caught lagging in later audit passes
  (see `_MANIFEST.md`'s change log for specific instances).
- Admin dashboard access (`SiliconInduction_PRD_v1_7.md` §5.11) is
  staff-only as a direct consequence of this ADR.

## References

- `context.md` §18.5, §18.10 (full decision record)
- Schema: `SiliconInduction_DB_Schema_v4_2.md` §3.1 (`staff` table), §7
  (Column-Level Privileges)
- `SACD.md` §1 (DB Role Hierarchy), §3 (Staff Table Security)
- ADR-010 (superseded by this ADR)
