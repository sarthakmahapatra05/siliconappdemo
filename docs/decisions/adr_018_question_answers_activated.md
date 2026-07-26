# ADR-018: question_answers/question_answer_votes Activated

**Status:** Decided (v4.2)
**Deciders:** Debansu, Sarthak

## Context

The original Q&A design had a single-answer model:
`questions.answer`/`answered_by`/`answered_at` directly on the
`questions` row. `question_answers` and `question_answer_votes` existed
in the schema as deferred, schema-ready tables for a future multi-answer
model, but weren't active. Review confirmed the multi-answer model
(several teachers/staff can answer the same question, students can
upvote individual answers, one gets marked official) was actually needed,
not just a nice-to-have.

## Decision

`question_answers` and `question_answer_votes` are activated (promoted
from deferred to active). `questions.answer`/`answered_by`/`answered_at`
become **deprecated, read-only legacy columns** — retained, not dropped,
for historical audit value at negligible storage cost. New reads/writes
go through `question_answers`; `is_official` marks the one designated
answer per question, enforced via a partial unique index
(`uq_one_official_answer`, promoted from a mere recommendation to an
actual DB constraint during the 2026-07-24 documentation review — see
that constraint's own note in schema doc §3.5 for why a recommendation
wasn't strong enough given the real concurrent-write risk of two authors
marking an answer official at once).

## Alternatives Considered

- **Extend the single-answer model with a second/third answer column.**
  Rejected — doesn't scale past a fixed small number of answers, and
  doesn't support per-answer voting at all.
- **Drop the legacy columns immediately instead of deprecating them.**
  Rejected — the legacy columns hold real historical Q&A data with audit
  value; dropping them destroys that history for no operational benefit,
  since keeping three deprecated columns costs negligible storage.

## Consequences

- Any code reading/writing Q&A answers must go through
  `question_answers`, not the legacy columns — the legacy columns are
  explicitly read-only going forward (see schema doc §3.5's migration
  note for the backfill approach used to populate `question_answers`
  from existing `questions.answer` rows at activation time).
- This ADR is the origin of the general "deprecate in place, don't drop"
  pattern this project reused later for the `faculty_advisories`/
  `student_mentors` archive treatment (v4.3, ADR-030).

## References

- Schema: `SiliconInduction_DB_Schema_v4_2.md` §3.5 (`question_answers`,
  legacy column deprecation note), §9
- `SCHEMA_DESIGN_DECISIONS.md` §10 (legacy-column migration pattern)
- ADR-030 (decisions.md — same deprecate-in-place pattern reused, v4.3)
- ADR-024 (schema doc §9 — `uq_one_official_answer` promoted to a real constraint, 2026-07-24)
