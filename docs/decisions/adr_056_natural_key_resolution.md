# ADR-056: Natural-Key Resolution for Bulk Import and Manual Entry

**Status:** Decided 2026-07-26
**Deciders:** Debansu, Sarthak (problem identified by Debansu directly)

## Context

Every table in this schema uses UUID surrogate keys — the right choice
for the database (see `SCHEMA_DESIGN_DECISIONS.md` §1's CTI pattern and
§2's actor-FK pattern, which deliberately points dozens of "who did
this" columns at `users(id)` rather than a specific type table). But a
UUID is meaningless to a human filling in a spreadsheet or a form.
Nobody uploading `faculty_advisor_groups` data knows
`students.user_id`'s UUID — they know the SIC (`24BCSH86`), the only
identifier that's actually meaningful to them. Left unaddressed, this
means the bulk-import feature (`BUSINESS_LOGIC.md` §7.1) and any
manual one-row-at-a-time entry UI simply don't work for any table with a
person-reference column — which, given the actor-FK pattern's reach, is
most of the schema, not an edge case.

## Decision

Build one shared **natural-key resolution mechanism**: given a username,
resolve it to the corresponding `users.id` (with an optional
type-check — e.g., confirming a resolved user is actually a teacher
before writing it into `faculty_advisor_id`), before any bulk-import row
or manual-entry form submission reaches table validation/write. Full
mechanism, scope, and specific design decisions (batch resolution,
import ordering, export mirroring, live UI resolution, and the one
still-open sub-question on case/whitespace tolerance): `BUSINESS_LOGIC.md`
§7.2.

## Alternatives Considered

- **Require UUIDs directly in bulk-import files and manual forms.**
  Rejected outright — this isn't a real alternative, since no admin or
  teacher filling in a spreadsheet has access to a student's UUID at
  all. This would make the bulk-import feature (and manual entry for any
  person-reference field) non-functional in practice, not just
  inconvenient.
- **A bespoke resolution fix per table, built as each feature needing it
  comes up.** Rejected — the actor-FK pattern's whole point is that
  dozens of columns share the same reference shape
  (`SCHEMA_DESIGN_DECISIONS.md` §2); solving this once per table as it's
  encountered means writing the same lookup logic dozens of times, with
  dozens of chances for it to drift out of sync with itself. One shared
  mechanism, called from every entry point that needs it, is the direct
  application of `universal_prompt.md`'s own "reuse before creating"
  principle to this exact situation.
- **Store usernames instead of UUIDs in these columns, skip resolution
  entirely.** Rejected — this would abandon the actor-FK pattern's
  actual benefit (a real, enforced FK constraint with `CASCADE`/
  `RESTRICT`/`SET NULL` behavior) in exchange for avoiding a translation
  step at the import/entry boundary. The right fix is at the boundary
  where humans and the database meet, not a schema-wide redesign to
  avoid needing one.

## Consequences

- **Import ordering becomes a real, enforced constraint:** identity
  tables (`users`/`students`/`teachers`/`staff`) must be bulk-imported
  before anything referencing them, since resolution requires the
  referenced person to already exist. This needs documenting wherever
  import instructions live, not left implicit.
- **Export must mirror import**, or editing an exported file and
  re-importing it hits the same problem in reverse — building only the
  import direction is an incomplete fix, not a smaller version of a
  complete one.
- **Batch resolution (not one lookup per row) is a real performance
  requirement, not a micro-optimization** — a several-hundred-row
  import file has far fewer distinct usernames than rows, and resolving
  once per distinct value instead of once per row is the difference
  between one query and hundreds.
- **One open sub-question, not blocking:** whether the resolution lookup
  itself tolerates case/whitespace variation (a data-entry-error
  accommodation) or requires exact match. Recommended: tolerant lookup,
  unchanged canonical storage/comparison everywhere else — but this is
  explicitly left as a decision to confirm, not assumed. Tracked in
  `BUSINESS_LOGIC.md` §8, Open Items.
- **Generalizes beyond usernames** — the same mechanism shape (a
  lookup-table concept, not hardcoded to one column) should extend
  cleanly to any future natural-key reference (e.g. `programs` by
  `degree`+`branch`, ADR-043) without a second implementation. Not
  building that now; noting it so the mechanism isn't accidentally
  built too narrowly to extend later.

## References

- `BUSINESS_LOGIC.md` §7.1 (bulk import — the primary consumer), §7.2
  (this ADR's full mechanism design)
- `SCHEMA_DESIGN_DECISIONS.md` §1 (CTI pattern), §2 (actor-FK pattern —
  the reason this problem is schema-wide, not one table's issue)
- ADR-001 (SIC as opaque auth identifier — the resolution lookup's
  optional case/whitespace tolerance doesn't change this rule elsewhere)
- ADR-043 (decisions.md — `programs` degree+branch, the noted future
  generalization target)
- `universal_prompt.md` ("reuse before creating" — the principle this
  ADR's core decision directly applies)
