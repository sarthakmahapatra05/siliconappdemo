# ADR-024: uq_one_official_answer Partial Unique Index Added

**Status:** Decided 2026-07-24
**Deciders:** Debansu, Sarthak (via documentation review)

## Context

ADR-018 activated the multi-answer QnA model
(`question_answers`/`question_answer_votes`), with `is_official` marking
the one designated answer per question. The schema originally documented
this "at most one official answer per question" rule as **API-layer-only**,
with a partial unique index merely **recommended**, not required. A
documentation review (2026-07-24) identified this as a real, not
hypothetical, race-condition risk: nothing stopped two teachers or staff
from marking different answers to the same question official at the same
moment, since the only thing preventing it was application code, not the
database.

## Decision

Promote the recommendation to an actual enforced constraint:
```sql
CREATE UNIQUE INDEX uq_one_official_answer
  ON question_answers(question_id) WHERE is_official = TRUE;
```

## Alternatives Considered

- **Leave it as an API-layer check, accept the race-condition risk as
  low-probability.** Rejected — "two staff members mark different
  answers official within the same request window" isn't actually rare
  during active event-day Q&A moderation with multiple teachers/staff
  online simultaneously, and the fix (a partial unique index) is cheap
  and has no downside, so there's no real tradeoff being avoided by
  skipping it.
- **Use a trigger instead of a partial unique index to enforce this.**
  Rejected — a partial unique index is the simpler, more direct
  Postgres-native way to express "at most one row matching this
  predicate," and doesn't need custom trigger logic to maintain.

## Consequences

- Attempting to mark a second answer official for the same question now
  fails at the database level (a real `INSERT`/`UPDATE` error), which the
  API layer needs to catch and turn into a sensible user-facing message
  ("this question already has an official answer") rather than a raw
  constraint-violation error.
- Added to the Complete Index Reference (schema doc §4) alongside the
  table definition itself, so it's visible in both places someone might
  look for it.

## References

- Schema: `SiliconInduction_DB_Schema_v4_2.md` §3.5 (`question_answers`,
  `is_official`), §4 (Index Reference), §9
- ADR-018 (question_answers/question_answer_votes activated — the
  decision this one closes a gap in)
