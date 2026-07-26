# ADR-007: Biometric Hash Never Stored

**Status:** Decided
**Deciders:** Debansu, Sarthak

## Context

Following from ADR-002 (biometric verification removed from AttendX
entirely), this ADR closes a narrower but distinct question: even though
AttendX doesn't *use* biometrics, could some other part of the system
(e.g. a device-level biometric unlock gating the app itself, as opposed
to gating each individual scan) ever end up storing biometric data
server-side?

## Decision

No biometric data of any kind — hash, template, or raw — is ever stored
server-side, anywhere in this system, for any feature. If device-level
biometric app-lock is ever added as a client-side UX feature, it stays
entirely within the device's own secure enclave (e.g. Android
Keystore/BiometricPrompt) and never transmits anything biometric-derived
to the backend.

## Alternatives Considered

- **Store a biometric hash/template for optional convenience login.**
  Rejected outright — biometric data carries a different, generally
  higher, regulatory and ethical weight than a password hash (it's not
  revocable the way a password is if compromised), and this project has
  no operational need that justifies taking on that responsibility.

## Consequences

- No biometric-related column exists anywhere in the schema, and none
  should ever be added without revisiting this ADR explicitly first.
- Device-level biometric unlock (if ever added to the Flutter app) is a
  pure client-side feature with zero backend involvement — the backend
  has no way to know or care whether biometric app-lock is enabled on a
  given device.

## References

- ADR-002 (biometric verification removed from AttendX)
- `SACD.md` §6 (AttendX Security)
