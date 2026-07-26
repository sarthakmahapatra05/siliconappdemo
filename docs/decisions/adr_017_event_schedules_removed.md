# ADR-017: event_schedules/event_instances Removed

**Status:** Decided (v4.2)
**Deciders:** Debansu, Sarthak

## Context

An earlier design included `event_schedules` and `event_instances` —
machinery for rule-based recurring events (e.g. "every Tuesday at 3pm for
6 weeks"), plus a `qna_boards.board_type='schedule'` scope and an
`events.schedule_id` link. On review, no genuine recurring-event use case
existed for induction week — the actual need was always plain,
individually-scheduled one-off events, occasionally grouped cosmetically
for display (e.g. three separate "Welcome Talk" sessions that are
visually linked in the UI but not rule-generated from a recurrence
pattern).

## Decision

`event_schedules` and `event_instances` are dropped entirely. `events`
gains a `series_label` free-text column for optional cosmetic grouping —
no recurrence engine, no generated instances, just plain rows that happen
to share a label.

## Alternatives Considered

- **Keep the recurrence machinery for future flexibility.** Rejected —
  building and maintaining a rule-based recurrence engine (RRULE-style
  logic, instance generation, exception handling for a single
  rescheduled occurrence within a series) for a need that doesn't
  actually exist is speculative complexity with a real maintenance cost
  and no current payoff. `SCHEMA_DESIGN_DECISIONS.md` §8 documents this
  as a case study in scope discipline.
- **Simplify the recurrence model instead of removing it (e.g. just
  weekly repeats, no exceptions).** Rejected — even a simplified
  recurrence model is more mechanism than "create a few individual events
  with the same label" requires, and the simplified version would still
  need to be thrown away entirely (not incrementally trimmed) once the
  full removal was decided.

## Consequences

- `recurrence_type` ENUM is retired (orphaned, nothing references it).
- `qna_boards.board_type='schedule'` scope removed — required an ENUM
  type recreation (create new type without the value, migrate column,
  drop old type) since Postgres can't `ALTER TYPE ... DROP VALUE`
  directly. See schema doc §8 migration notes for the exact sequence,
  including a guard step (added 2026-07-24 during review) to reassign or
  delete any existing `'schedule'`-typed rows before the type recreation.
- Do not reintroduce recurrence machinery without a concrete, confirmed
  recurrence need — this ADR's removal was deliberate, not an oversight
  to be "fixed" later by a future session that doesn't know the history.

## References

- Schema: `SiliconInduction_DB_Schema_v4_2.md` §3.4 (removal note), §8
  (migration notes), §9
- `SCHEMA_DESIGN_DECISIONS.md` §8 (full case-study writeup)
- `_GLOSSARY.md` "event_schedules / event_instances (REMOVED)"
