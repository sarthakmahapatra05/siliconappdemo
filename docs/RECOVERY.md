# RECOVERY.md — SiliconInduction Disaster Recovery & Emergency Playbook

**Converted from:** `Recovery.txt` (uploaded 2026-07-19)
**Conversion + correction pass:** 2026-07-19
**Status:** Mostly accurate operational content. Corrections marked inline
with **[CORRECTED]**. This document's PostgreSQL tuning figures were the
missing verification source for `TAD.md` Section 2 — confirmed accurate
here.

---

## PostgreSQL Tuning Parameters (verified — matches TAD.md Section 2)

```
shared_buffers = 6GB              (25% of the VM's 24GB RAM)
effective_cache_size = 18GB       (75% of RAM — query planner hint,
                                    not a hard reservation)
max_connections = 100             (headroom above PgBouncer's 20 real
                                    backend connections, for direct
                                    admin/migration access outside the pool)
```

**Note carried over from TAD.md Section 2:** the VM runs Postgres alongside
PgBouncer, Valkey, Bun, Strapi, Nginx, and the monitoring stack
simultaneously — not as a dedicated DB host. These ratios assume Postgres
gets a large, largely-uncontested share of the 24GB. Recommend re-validating
under real load during Session 9's first-run checklist rather than treating
as final, even though the values themselves are confirmed correct as a
starting point.

---

## Argon2id Password Hashing Parameters

**[CORRECTED — significant]** The original source specified:
```
memoryCost: 65536   (64MB)
timeCost: 3
parallelism: 4
```

**Current, correct value is `parallelism: 1`**, not 4. This is confirmed
consistently across the schema doc (`password_hash` column comment),
the PRD (§8.2 Security, and risk row V-14: "Argon2id params explicit —
memoryCost:65536 timeCost:3 parallelism:1 — never defaults"), and the
PRD glossary. The V-14 risk row's explicit framing — "never defaults" —
signals `parallelism` was a deliberately pinned value, not left open to
interpretation. Correct parameters going forward:

```
memoryCost: 65536   (64MB)
timeCost: 3
parallelism: 1
```

**Why this matters enough to flag prominently:** Argon2id parallelism
affects the actual security margin of every stored password hash. If a
password reset or auth-service rebuild is ever performed by copying
`parallelism: 4` from this document without cross-checking, the resulting
hashes would use different (weaker, in relative terms, since parallelism=4
is designed to be paired with different memory/time tradeoffs) parameters
than every other password in the system — worth being deliberate here,
not just copying a remembered number.

---

## Domain / CORS Configuration

**[CORRECTED]** The original source's CORS example used `sitpune.edu.in`:

```
Access-Control-Allow-Origin: https://dashboard.sitpune.edu.in
```

**Current status (per project owner, 2026-07-19):** `sitpune.edu.in` was
always a placeholder/demo domain — the institute will provide the real
domain shortly. Use `siliconinduction.in` as the working placeholder in
any CORS config until the real domain is confirmed:

```
Access-Control-Allow-Origin: https://dashboard.siliconinduction.in
```

**Action item, not yet resolved:** once the institute provides the actual
domain, every CORS allow-list entry, Cloudflare Tunnel hostname config
(see `PRODUCTION_PLAN.md` Phase 2), and any hardcoded domain reference
across the codebase needs a coordinated update — track this as a single
checklist item rather than patching it piecemeal as it's discovered in
different files.

---

## Team Access

**[CORRECTED]** The original source lists **Arunanshu** alongside Debansu
and Sarthak as someone who might need to restart the backend or access
recovery procedures. Per `context.md` (project identity section),
Arunanshu is no longer part of the project team. **Current team: Debansu
and Sarthak only.** Any recovery runbook, SSH key access list, or
credential-sharing document that still includes Arunanshu should be
updated — this is a real access-control item (an ex-team-member retaining
SSH/credential access is a genuine security gap), not just a documentation
correction.

---

## [Remaining recovery procedures from the original source]

*The rest of `Recovery.txt`'s content — specific recovery commands,
restart procedures, backup restoration steps — was not found to conflict
with current project decisions during this conversion pass. If a specific
procedure from the original is needed verbatim, refer back to the source
file, cross-checking any parameter values (especially security-relevant
ones like the Argon2id fix above) against the corrections in this document
first.*

---

## Cross-references

- PostgreSQL tuning rationale and shared-host caveat: `TAD.md` Section 2
- Current Argon2id parameters (authoritative): `SiliconInduction_DB_Schema_v4_2.md`
  (`users.password_hash` column), PRD §8.2 and risk V-14
- Current team roster: `context.md` §1
- Domain status: `context.md` §19, `PRODUCTION_PLAN.md` Phase 2.1
