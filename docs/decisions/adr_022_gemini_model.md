# ADR-022: AI Model — Gemini 3.5 Flash (Free Tier)

**Status:** Decided (2026-07-19; formally assigned an ADR number 2026-07-24)
**Deciders:** Debansu, Sarthak

## Context

The deferred AI features (Text-to-SQL for admin analytics, RAG-based
student chat — Phase G-8+) need an LLM. The original plan specified
Gemini 1.5 Flash. By the time this was revisited, Gemini 1.5 Flash was
fully shut down. A first-pass replacement, Gemini 2.5 Flash-Lite, was
also considered and rejected once its own retirement date (October 16,
2026) came to light — too close to this project's timeline to build on.

## Decision

**Gemini 3.5 Flash**, free tier, via Google AI Studio (same Google
account as Firebase — see `manual_steps.md` Part 1.5).

## Alternatives Considered

- **Gemini 1.5 Flash (original plan).** Rejected — fully shut down,
  not available at all.
- **Gemini 2.5 Flash-Lite.** Rejected — retires October 16, 2026, too
  close to this project's build/deployment timeline to be worth building
  against.
- **A non-Google LLM provider.** Not seriously evaluated — the project
  already standardizes on one Google account for Firebase (ADR-005) and
  FCM; adding a second AI provider's credentials/billing account for a
  deferred, not-yet-built feature wasn't judged worth the complexity.

## Consequences

- **Rate limits should never be hardcoded from memory** — this project
  already had one instance of a stale cached rate-limit figure ("15 RPM",
  belonging to the shut-down 1.5 Flash) surviving in a Risks table well
  after the model itself changed. Check `aistudio.google.com/rate-limit`
  directly when actually building this feature, not a remembered number
  from this or any other document.
- This decision predates being assigned an ADR number — it was documented
  informally in `context.md` §20 for months before this project's ADR
  numbering caught up to formalize it on 2026-07-24, alongside ADR-023.

## References

- `context.md` §20 (original decision record and rejected alternatives)
- `_BRIEFING.md` Key Decisions table
- `SACD.md` §8 (AI Security — blocked table list, query logging)
- Schema: `SiliconInduction_DB_Schema_v4_2.md` §9
