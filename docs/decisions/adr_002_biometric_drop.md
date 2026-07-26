# ADR-002: Biometric Verification Removed from AttendX

**Status:** Decided
**Deciders:** Debansu, Sarthak

## Context

An early concept for AttendX considered biometric verification (face or
fingerprint match against a stored template) as an additional anti-proxy
check on top of QR scanning — the concern being that a QR code, however
well-signed, can be shown to someone else to scan on a student's behalf.

## Decision

No biometric verification anywhere in AttendX. Anti-proxy protection
comes entirely from the five-check pipeline (HMAC, timestamp freshness,
nonce single-use, session window, device dedup) plus `device_hash`-based
one-device-per-session enforcement — see `SACD.md` §6.

## Alternatives Considered

- **On-device biometric match (face/fingerprint) before each scan.**
  Rejected: meaningfully worse student experience for a marginal
  anti-proxy improvement over device dedup, requires storing or
  comparing sensitive biometric data (even "on-device only" claims need
  careful scrutiny), and adds a hard dependency on every student's device
  actually having working biometric hardware — a real availability risk
  at induction-week scale where "the app doesn't work on my phone" is
  the worst possible failure mode.
- **Server-side biometric template storage.** Rejected even more firmly
  than the on-device option — see ADR-007, which independently confirms
  no biometric hash is ever stored, for a design that never got this far
  in the first place.

## Consequences

- Proxy attendance (one student scanning for another) is deterred by
  `device_hash` one-device-per-session dedup, not eliminated by biometric
  proof-of-presence. This is an accepted tradeoff, not an oversight — the
  dispute/override flow (`attendx_disputes`, `attendx_overrides`) exists
  precisely to handle edge cases and appeals rather than trying to make
  the scan itself biometrically airtight.
- No biometric hardware/library dependency in the Flutter app at all.

## References

- Schema: `SiliconInduction_DB_Schema_v4_2.md` §3.8 (AttendX group)
- `SACD.md` §6 (AttendX Security — five-check pipeline)
- ADR-007 (biometric hash never stored)
