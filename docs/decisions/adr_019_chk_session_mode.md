# ADR-019: attendx_sessions.chk_session_mode CHECK Constraint Added

**Status:** Decided (v4.2; relaxed v4.3 — see ADR-051 in decisions.md)
**Deciders:** Debansu, Sarthak

## Context

`attendx_sessions` serves two modes via the `mode` ENUM: `'event'`
(tied to an `events` row) and `'class'` (standalone advisor-group
session). Nothing originally enforced that `event_id` and
`session_slot`/the advisor-linking column were mutually exclusive — a
row could theoretically have both set at once, a semantically
nonsensical state that only API-layer convention (not the database)
ruled out.

## Decision

Add `chk_session_mode`, a CHECK constraint making the mutual exclusivity
a database-level guarantee:
```sql
(mode = 'event' AND event_id IS NOT NULL AND session_slot IS NULL AND ...)
OR
(mode = 'class' AND event_id IS NULL AND ...)
```
(See schema doc §3.8 for the exact, current — v4.3-relaxed — version.)

## Alternatives Considered

- **Leave it as an API-layer-only convention.** Rejected — this is
  exactly the kind of structural invariant (does this row make internal
  sense at all) that `SACD.md` §7 argues belongs at the DB level, as
  opposed to permission/business-policy rules that belong at the API
  layer. A bug in application code shouldn't be able to produce a
  self-contradictory row.
- **Split into two separate tables (`event_attendx_sessions`,
  `class_attendx_sessions`).** Rejected — see
  `SCHEMA_DESIGN_DECISIONS.md` §7: the five-check pipeline, dispute flow,
  override flow, and child tables are identical regardless of mode;
  duplicating all of that across two table families for a constraint
  that a single CHECK can express is pure duplication with no benefit.

## Consequences

- Before applying to a database that might already have rows, a
  verification query (`SELECT count(*) FROM attendx_sessions WHERE NOT
  (...)`) should confirm no existing rows violate the new constraint —
  documented directly in the constraint's own schema-doc note.
- **v4.3 update:** the original version of this constraint made event
  mode and group scope strictly exclusive, which blocked a real pattern
  (one Faculty Advisor running their own group's attendance within a
  shared event). ADR-051 (decisions.md) relaxed the constraint to allow
  an optional group scope under event mode — the same "extend the
  constraint, don't split the table" move as this ADR's original fix,
  applied a second time. See `SCHEMA_DESIGN_DECISIONS.md` §7 for the
  full before/after reasoning.

## References

- Schema: `SiliconInduction_DB_Schema_v4_2.md` §3.8 (current constraint
  definition), §9
- `SCHEMA_DESIGN_DECISIONS.md` §7 (full design rationale, both the
  original v4.2 fix and the v4.3 relaxation)
- ADR-051 (decisions.md — the v4.3 relaxation)
