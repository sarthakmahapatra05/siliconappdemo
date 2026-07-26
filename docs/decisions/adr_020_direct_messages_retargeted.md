# ADR-020: direct_messages.recipient_id Retargeted to users(id) (Gap A)

**Status:** Decided (v4.2)
**Deciders:** Debansu, Sarthak

## Context

Demo feedback surfaced a gap in the messaging model (`BUSINESS_LOGIC.md`
§3.1's cardinality table): `direct_messages.recipient_id` originally
targeted `students(user_id)` only, meaning only students could receive a
1:1 direct message. In practice, any authority (teacher, staff) needs to
be able to message any other user — including another teacher or a
staff member, not just a student.

## Decision

Retarget `direct_messages.recipient_id` from `students(user_id)` to
`users(id)` — the same actor-FK pattern already used for `created_by`,
`sender_id`, and similar "who" columns elsewhere in the schema (see
`SCHEMA_DESIGN_DECISIONS.md` §2), applied here to the recipient side
instead of the actor side.

## Alternatives Considered

- **Add a second recipient-type-specific FK column (e.g.
  `recipient_teacher_id`, kept alongside the existing
  `recipient_id → students`).** Rejected — this doubles the columns
  needed for a single concept (who receives this message) and pushes the
  "which column is populated" branching into every query and every piece
  of application logic that reads this table, for a problem the
  actor-FK/users(id) pattern already solves cleanly elsewhere.
- **Leave student-only recipients and route teacher-to-teacher
  messages through a different mechanism (e.g. email, out of band).**
  Rejected — inconsistent user experience (some messages in-app, some
  not) and doesn't actually address the underlying gap, just works
  around it.

## Consequences

- Any authority can now message any user type through the same table and
  the same API surface — no special-casing by recipient type.
- This ADR is referenced directly in `BUSINESS_LOGIC.md` §3.1's
  cardinality table as the origin of the current 1:1 mechanism.

## References

- Schema: `SiliconInduction_DB_Schema_v4_2.md` §3.10
  (`direct_messages`), §5 (FK Reference Map), §9
- `BUSINESS_LOGIC.md` §3.1 (messaging cardinality table), §3.3 (full 1:1
  send logic)
- `SCHEMA_DESIGN_DECISIONS.md` §2 (actor-FK pattern), §11 (direct_messages
  vs. announcements — two tables for two cardinalities)
