# ADR-025: Mentor-Revocation Grant-Cascade Trigger Added (Reworked for v4.3)

**Status:** Decided 2026-07-24 — reworked the same day into
`trg_fa_group_mentor_revoke_grants` when v4.3's Faculty Advisor Group
restructuring changed the table shape this trigger watches
**Deciders:** Debansu, Sarthak (via documentation review); rework by the
independent v4.3 thread's restructuring, reconciled same day

## Context

`BUSINESS_LOGIC.md` §4.3 had long identified a real access-control gap:
when a student mentor stopped being a mentor, nothing automatically
revoked the `session_display_grants` (QR-display access) they'd been
given. The design (a DB trigger, not app-layer logic — deliberately,
since a rare event like a mentor change is exactly the kind of thing a
busy advisor or admin is likely to forget to handle manually) was agreed
but not yet implemented as of the 2026-07-24 documentation review.

## Decision

Add the trigger to the schema DDL. **Originally**
(`trg_student_mentors_revoke_grants`, watching `student_mentors.revoked_at`
and querying `attendx_sessions.faculty_advisor_id`). **Reworked the same
day** into `trg_fa_group_mentor_revoke_grants` — watching
`faculty_advisor_groups.student_mentor_id` for a change, and querying
`attendx_sessions.faculty_advisor_group_id` — when the v4.3 Faculty
Advisor Group restructuring (from an independent, concurrent work thread)
removed the standalone `student_mentors` table this trigger was
originally built against. Same intent, adapted to the new table shape;
see schema doc §6 for the current trigger's exact SQL.

## Alternatives Considered

- **Leave it as app-layer logic instead of a DB trigger**, as originally
  proposed before this ADR closed the gap. Rejected per
  `BUSINESS_LOGIC.md` §4.3's own reasoning: a structural guarantee
  enforced by Postgres doesn't depend on every code path that
  changes a mentor also remembering to clean up grants.
- **Leave the v4.2-era trigger name/logic in place and just note it's
  "for the old table" once v4.3 landed.** Rejected — a trigger that
  silently does nothing (because the table/column it watches no longer
  exists) is worse than either fully working or being visibly absent;
  reworking it in place was the only option that actually closes the
  gap this ADR exists to close.

## Consequences

- This is a concrete, real example of two concurrent work threads
  (a documentation review, and a separate schema-restructuring thread)
  needing reconciliation — caught and fixed the same day rather than
  left as a silently broken trigger. See `_MANIFEST.md`'s change log for
  the full account.
- Trigger count implications ripple through `context.md` §8, `TAD.md`
  §3, and `tasks.md` Session 11 — all updated in the same reconciliation
  pass.

## References

- Schema: `SiliconInduction_DB_Schema_v4_2.md` §6 (current trigger SQL), §9
- `BUSINESS_LOGIC.md` §4.3 (original gap identification and rationale)
- `SACD.md` §7 (Content Access Control — Faculty Advisor Group/Student
  Mentor permissions)
- ADR-026 (decisions.md — the v4.3 restructuring that necessitated the rework)
