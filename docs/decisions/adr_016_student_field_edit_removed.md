# ADR-016: student_field_edit_permissions Table Removed

**Status:** Decided (v4.2)
**Deciders:** Debansu, Sarthak

## Context

An earlier design had a `student_field_edit_permissions` table, modeled
as a per-student database grant: which fields (e.g. `gender`,
`is_hostelier`) a given student was allowed to edit on their own profile.
On review, this was recognized as the wrong shape for what it actually
represented — a **global editability policy** (which fields are
student-editable at all), not a fact that varies per student.

## Decision

`student_field_edit_permissions` is removed. The policy moves to backend
configuration: `STUDENT_EDITABLE_FIELDS = ['gender', 'is_hostelier', ...]`,
checked at the API layer on `PATCH /students/me`. No database table.

## Alternatives Considered

- **Keep the per-student grant table, just populate it uniformly for
  everyone.** Rejected — if every student ends up with the identical set
  of grants, the table isn't modeling per-student variation at all; it's
  a policy constant wearing a per-row table's clothing. That's needless
  query overhead and an extra table to migrate/maintain for zero
  modeling benefit.
- **Hardcode the editable fields directly in application code with no
  config layer.** Rejected as slightly worse than a config constant —
  the config approach at least keeps the policy in one named, greppable
  place without requiring a schema migration to adjust it.

## Consequences

- If a genuine **per-student** (not per-role, not global) override need
  is ever confirmed — e.g., an admin manually unlocking one specific
  field for one specific student due to a data-entry error — that's
  handled as a one-off direct `UPDATE` by admin, not by reintroducing
  this table. Reintroducing it would repeat the original modeling
  mistake unless the need is genuinely per-row, not policy-level.
- This ADR is cited as the precedent for a broader project pattern: see
  `SiliconInduction_DB_Schema_v4_2.md`'s `dept_code` removal notes
  (v4.3, ADR-044) and `faculty_advisor_groups`' reassignment-history
  design (v4.3, ADR-028), both of which explicitly reference this
  ADR's policy-vs-data distinction.

## References

- Schema: `SiliconInduction_DB_Schema_v4_2.md` §3.2 (removal note), §9
- `SCHEMA_DESIGN_DECISIONS.md` §9 (the policy-vs-data distinction this
  decision illustrates, in depth)
