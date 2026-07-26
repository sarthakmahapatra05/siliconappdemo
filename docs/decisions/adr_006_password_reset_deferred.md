# ADR-006: Password Reset via Email Deferred

**Status:** Decided (deferred, not abandoned)
**Deciders:** Debansu, Sarthak

## Context

Self-service, email-based password reset (the standard "forgot password"
flow) requires a working SMTP setup — sending an email with a time-boxed
reset token — which the institute has not provisioned for this project.
Students and teachers still need *some* way to recover a forgotten
password before that's available.

## Decision

Email-based self-service reset is deferred. `password_reset_tokens` is a
schema-ready but currently deferred table (see schema doc §3.11). The
interim path is **staff-initiated reset**:
`PATCH /admin/users/:id/reset-password` (staff_role IN admin/developer)
— see `SACD.md` §5 and §3.

## Alternatives Considered

- **Build a minimal SMTP integration just for password reset.** Rejected
  for now: adds a new external dependency and failure mode (a misconfigured
  or rate-limited SMTP relay silently breaking account recovery) for a
  feature that has a working, if less convenient, interim path already.
  Revisit once the institute actually provisions SMTP for other reasons.
- **No password recovery at all until email is available.** Rejected —
  leaves users with no path to recover a lost password at all, which is
  worse than the staff-initiated fallback for a population (students,
  during induction week) where forgotten passwords are a near-certainty.

## Consequences

- `password_reset_tokens` exists in the schema (deferred group) so that
  turning on email-based reset later is additive — no migration needed,
  just activating the table and building the endpoint.
- PRD risk V-02 (CRITICAL: "Password reset single-use") is currently
  satisfied by the admin-initiated path being the only path — there's no
  reset-token reuse risk to guard against yet, since no token-based flow
  is live. This changes once email-based reset is built; V-02's
  single-use requirement will need to be verified against the actual
  `password_reset_tokens` implementation at that point.
- Admin-initiated reset itself is logged to `role_change_audit` (see
  ADR-047, decisions.md) — the interim path isn't an unaudited backdoor.

## References

- Schema: `SiliconInduction_DB_Schema_v4_2.md` §3.11 (`password_reset_tokens`)
- `SACD.md` §5 (Argon2id Password Security)
- PRD §8.2, risk V-02
- ADR-047 (decisions.md — admin-reset logging confirmed)
