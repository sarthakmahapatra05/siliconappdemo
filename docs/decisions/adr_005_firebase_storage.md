# ADR-005: Firebase Storage Not S3/Google Drive

**Status:** Decided
**Deciders:** Debansu, Sarthak

## Context

The system needs file storage for campus map SVGs, speaker avatars, club
logos/banners, and bulk import/export files (see
`file_upload_policies` in the schema doc, and the Firebase Storage Path
Conventions in `MASTER_REFERENCE_INDEX.md` Section 1).

## Decision

Firebase Cloud Storage, `asia-south1` (Mumbai) region.

## Alternatives Considered

- **Amazon S3.** Rejected: would mean paying for or managing a second
  cloud provider's free-tier account alongside Oracle Cloud, for no
  functional benefit — the project already needs Firebase for FCM push
  notifications (there's no free alternative to FCM for this project's
  needs), so Firebase Storage piggybacks on an account that has to exist
  anyway.
- **Google Drive (via API).** Rejected: Drive's API is designed around
  personal/shared-drive document semantics, not application file storage
  — awkward path structure, sharing-permission model, and rate limits
  that don't fit a backend serving files to an app.

## Consequences

- One Google account (`silicon.induction.dev@gmail.com`, per
  `manual_steps.md` Part 1) covers Firebase Storage, FCM, and Google AI
  Studio together — a deliberate simplification, not a coincidence.
- Region is Mumbai, not Hyderabad, because Google Cloud has no Hyderabad
  region — see the "Region split" glossary entry and ADR-003. This
  creates a genuine latency split between compute (Hyderabad) and
  storage (Mumbai) that was evaluated and accepted, not overlooked.

## References

- `manual_steps.md` Part 1.4, Part 5
- `MASTER_REFERENCE_INDEX.md` Section 1 (Firebase Storage Path Conventions)
- `_GLOSSARY.md` "Region split"
- ADR-003 (Oracle Cloud VM, Hyderabad)
