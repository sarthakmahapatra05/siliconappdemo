# ADR-021: announcements Gains faculty_advisor_group_id + 'advisory_group' Audience (Gap B)

**Status:** Decided (v4.2; retargeted v4.3 — see ADR-029 in decisions.md)
**Deciders:** Debansu, Sarthak

## Context

The second gap demo feedback surfaced in the messaging model
(`BUSINESS_LOGIC.md` §3.1): a faculty advisor had no dedicated way to
broadcast to exactly their own advisory group. The existing `announcements`
audience options (`all`, `students`, `faculty`, `volunteers`, `admin`)
covered fixed named categories, and 1:1 `direct_messages` don't scale to
"announce to my ~15 students" without looping a message per student.

## Decision

Add `'advisory_group'` to the `ann_audience` ENUM, plus a column on
`announcements` linking to the advisory-group source of truth (originally
`faculty_advisor_id → teachers`, v4.2 — since retargeted to
`faculty_advisor_group_id → faculty_advisor_groups` under v4.3's
restructuring, ADR-029). Recipients are resolved **live at send time**
from the group membership, not stored as a static list —
`SELECT user_id FROM students WHERE faculty_advisor_group_id = :group_id`
(current, post-ADR-029 form). Enforced via `chk_announcement_advisory_scope`:
the group-linking column is set if and only if
`audience = 'advisory_group'`.

## Alternatives Considered

- **A recipient junction table listing each announcement's actual
  recipients at send time.** Rejected — the group membership is already
  the canonical source of truth (also used by AttendX advisor-group
  sessions); persisting a separate recipient list would mean the
  announcement's audience could drift stale if group membership changes,
  exactly the failure mode live resolution avoids.
- **Route advisory-group announcements through `direct_messages` in a
  loop, one per student.** Rejected — `BUSINESS_LOGIC.md` §3.1
  identifies this as needlessly expensive and loses the "this is a
  broadcast to a named group" semantic that `announcements`' audience
  model is built to express.

## Consequences

- A teacher leading more than one Faculty Advisor Group (possible across
  different academic years post-v4.3/ADR-045) now correctly sends
  separate announcements per group, since the group — not the teacher —
  is the actual recipient scope after the ADR-029 retarget.
- This ADR's original v4.2 form (keyed on the teacher directly) would
  have been ambiguous the moment a teacher could lead more than one
  group — which is exactly why ADR-029 retargeted it to the group itself
  rather than leaving the teacher-keyed version in place once v4.3's
  restructuring made multi-group leadership possible.

## References

- Schema: `SiliconInduction_DB_Schema_v4_2.md` §3.6 (`announcements`,
  `chk_announcement_advisory_scope`), §9
- `BUSINESS_LOGIC.md` §3.1 (cardinality table), §3.2 (full send logic,
  current post-v4.3 form)
- ADR-029 (decisions.md — the v4.3 retarget to `faculty_advisor_group_id`)
- ADR-026, ADR-045 (decisions.md — Faculty Advisor Groups, one per
  teacher per year)
