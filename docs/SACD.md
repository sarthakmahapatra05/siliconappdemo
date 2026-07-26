# SACD.md — SiliconInduction Security & Access Control Document

**Purpose:** single authoritative reference for every security decision in
the project. Anyone touching auth, permissions, or data access reads this
first — before writing code, not after something goes wrong.

**Status:** written Session 6, 2026-07-24. Schema basis: v4.3 (content of
`SiliconInduction_DB_Schema_v4_2.md` as of 2026-07-24 — filename unchanged,
67 active tables, 29 ENUMs). v4.3 itself is pending institute confirmation
(see `decisions.md`) — the one section below with a direct v4.3 dependency
(§2, the `antiragging_reports` privilege row) is flagged accordingly; every
other section here is unaffected by that pending confirmation, since role/
privilege/auth policy is orthogonal to the Faculty Advisor Group /
programs-table content of the v4.3 revision.

**Sources:** `context.md` §8/§9/§18.5, `SiliconInduction_DB_Schema_v4_2.md`
§3.1/§7, `SiliconInduction_PRD_v1_7.md` §8.2 (V-01–V-19), `TAD.md` §3,
`BUSINESS_LOGIC.md`, `VALKEY_SETUP.md`, `RECOVERY.md`, `decisions/adr_010_developer_role_flag.md`.

---

## 1. DB Role Hierarchy

Four PostgreSQL roles used by the running system, plus one narrower role
added 2026-07-24 for a specific worker process:

```
developer_role       → everything. Never used by the app in production —
                        reserved for direct DB access by Debansu/Sarthak
                        (the only two people with credentials for this
                        role). This is the ONLY role that can write
                        staff.staff_role (see §3).

admin_role           → can read questions.student_id and
                        quiz_questions.correct_option_id (both otherwise
                        blocked from app_role — see §2). Everything else
                        it has is inherited from being a superset-ish
                        read role for admin-facing dashboard queries; it
                        does not have write access beyond what app_role
                        has for the tables an admin dashboard touches.

app_role             → the main Bun backend's connection. Used for all
                        normal request handling. This is the role that
                        matters most day to day — restricted from the 6
                        privileged columns/tables in §2, otherwise has
                        normal read/write access needed for the API to
                        function, including legitimate password_hash
                        writes (password change/reset — see §5).

notif_service_role   → reads users.fcm_token only. Nothing else. Used by
                        whatever process actually calls the FCM API, kept
                        separate from app_role so a bug in the general
                        backend can't leak push tokens through an
                        unrelated query path.

import_role          → added 2026-07-24. Used ONLY by the data_import_jobs
                        background worker (BUSINESS_LOGIC.md §7.1) — same
                        general table access as app_role, MINUS UPDATE on
                        users.password_hash and ALL access to staff/
                        refresh_tokens. This exists because the bulk-import
                        feature is explicitly designed to let an admin
                        write broadly to the database from a spreadsheet,
                        and that power needs a narrower blast radius than
                        the general app_role — see §2 for why a blanket
                        REVOKE on app_role itself wasn't the right fix.
```

**Why five roles, not fewer:** each one exists because something needs a
*different* set of restrictions, not a subset of an existing role's
restrictions. `notif_service_role` isn't "app_role minus some things" —
it's a narrow-purpose role for one specific process (whatever calls FCM)
that needs exactly one column and nothing else. `import_role` isn't
"app_role plus more" either — it's the same general shape as `app_role`
with two specific things carved out. Treat these as five independent
grants, not a strict privilege ladder — `admin_role` and
`notif_service_role`, for instance, aren't comparable to each other at
all; they serve completely different processes.

**Rotation and credential handling:** `developer_role` and `import_role`
credentials are the two most sensitive in this list (the former because
of its scope, the latter because it's the one role explicitly designed to
write broadly). Both should be generated fresh per environment (never
copied from a template `.env.example` value) and stored only in the
password manager referenced in `manual_steps.md` Part 6 — never
hardcoded, never committed, never logged.

---

## 2. Column-Level Privileges

**6 privileged columns/tables as of 2026-07-24** (grew from the original
4 — see history below). This is the complete, current list — anywhere
else in the project's documentation that states a different count is
stale relative to this section.

| Column/Table | Table | Restriction | Rationale |
|---|---|---|---|
| `fcm_token` | `users` | `REVOKE SELECT FROM app_role; GRANT SELECT TO notif_service_role` | Push tokens are effectively a device identifier — no reason for the general backend to ever read them back out; only the notification-sending path needs them. |
| `staff_role` | `staff` | `REVOKE INSERT, UPDATE FROM app_role; GRANT TO developer_role` | See §3 — this is the load-bearing restriction behind ADR-015's entire security model. |
| `student_id` | `questions` | `REVOKE SELECT FROM app_role; GRANT TO admin_role` | Prevents Q&A deanonymization — students post questions without their identity being visible through the normal API read path, even to staff, unless they're specifically using the admin-level connection. |
| `correct_option_id` | `quiz_questions` | `REVOKE SELECT FROM app_role; GRANT TO admin_role` | The correct answer must never be servable to the Flutter app during an active quiz session — scoring happens server-side by comparing `quiz_answers.selected_option_id` against this column via `admin_role`/a scoring service, never by sending the answer key to the client. |
| `password_hash` | `users` | `REVOKE UPDATE FROM import_role` (added 2026-07-24) | Closes a real gap: the bulk-import feature previously relied on an application-layer allowlist alone (BUSINESS_LOGIC.md §7.1) to keep spreadsheet imports from touching this column. **Deliberately scoped to `import_role`, not `app_role`** — `app_role` still needs UPDATE on this column for the legitimate password-change/reset endpoints (§5); a blanket revoke on `app_role` would have broken those. |
| (whole table) | `antiragging_reports` | `REVOKE SELECT FROM app_role` entirely (added 2026-07-24, v4.3/ADR-040/048 — **pending institute confirmation on the feature itself**, not on this privilege pattern) | Table-wide rather than column-specific, since every column on this table is sensitive (reporter identity, report content, handling status). Visibility restricted further to `staff_role='admin'` at the application layer on top of this DB-level block — two independent layers, not one. |

**Count history, for anyone reconciling against an older document:** 4
originally → 5 when `password_hash`/`import_role` was added → 6 when
`antiragging_reports` was added, both on 2026-07-24. (An unrelated dip to
4 happened once, pre-ADR-015, when `teachers.is_admin`/`is_developer`
were two separate privileged columns later consolidated into
`staff.staff_role` — see §3. That transition is not part of the count
history above, which starts from post-ADR-015.)

**Enforcement is DB-level, not just documented convention** — every row
above is a real `REVOKE`/`GRANT` statement in `scripts/column_privileges.sql`
(Session 9), not a code-review rule. This matters because it means a bug
in application code cannot leak these columns even if the bug bypasses
every API-layer check — the database itself refuses the query.

---

## 3. Staff Table Security (ADR-015)

The single most load-bearing security decision in this schema: **`staff`
is a separate `user_type`, not a set of flags on `teachers`.**

- `staff.staff_role IN ('admin', 'developer', 'it_support')`
- `REVOKE INSERT, UPDATE ON staff FROM app_role` — the running application,
  using its normal database connection, **cannot create or modify staff
  accounts under any circumstances, through any endpoint.** There is no
  API route that can grant someone admin or developer access — that
  capability doesn't exist in the app layer at all, because the
  underlying database connection the app uses doesn't have the privilege
  to do it.
- Only `developer_role` — a direct database credential, not something
  reachable through the API — can write to this table.
- Every change is logged to `role_change_audit` regardless of which role
  performed it.

**Why this matters more than a typical "admin-only" check:** most
privilege-escalation bugs in web applications happen because the
*application logic* that's supposed to gate a sensitive action has a flaw
— a missing check, a logic error, an edge case. Those bugs are real risks
here too, everywhere else in this document. But for the single most
sensitive capability in the whole system (becoming staff), the protection
doesn't depend on application logic being correct at all. Even a
catastrophic bug in the API — someone finds a way to call an internal
function that would normally require admin approval — still can't create
a staff account, because the database connection the API uses is
physically incapable of performing that write. This is defense at the
lowest practical layer, not an additional check on top of application logic.

**What this replaced (ADR-010, superseded):** the original design put
`is_admin`/`is_developer` boolean flags directly on `teachers`, with a
`trg_prevent_self_elevation` trigger to stop a teacher from granting
themselves admin. That design is gone — there's no self-elevation
trigger anymore because there's nothing left for it to guard against:
`teachers` has no admin-adjacent columns at all now, and `app_role` can't
write the one table that does.

**Debansu and Sarthak are the only two staff accounts currently seeded**
(both `staff_role='developer'`) — see `manual_steps.md` Part 7, step 10.

---

## 4. JWT Security

```
Access token:  15 minutes, signed with JWT_SECRET
Refresh token: 7 days (extended during induction week per PRD glossary),
               signed with JWT_REFRESH_SECRET — a DIFFERENT key from
               JWT_SECRET, not a shared secret
```

**Rotation and reuse detection:** every refresh consumes the old refresh
token and issues a new pair — the old token is revoked immediately, not
left valid until natural expiry. If a revoked (already-used) refresh
token is ever presented again, that's treated as a signal the token was
stolen and replayed — **all of that user's active sessions are revoked**,
not just the one request rejected. This is a stronger response than
simply denying the single reused request, because a reuse event means an
attacker likely has a valid copy of a token that was supposed to be
single-use, and there's no way to know which of the user's sessions is
compromised versus legitimate.

**Where revocation state lives:** Valkey, not a database round-trip on
every request — `auth:refresh:{token_hash}` (revocation check),
`auth:role:{user_id}` (60s TTL role cache, revalidated from the DB on
expiry, invalidated explicitly on any `role_change_audit` write rather
than left to passively expire — see §1's note on why passive expiry alone
isn't good enough for role changes specifically). `auth:lockout:{ip}` for
login rate limiting (§5).

**WebSocket sessions get extra scrutiny (V-04):** a WS connection is
validated at handshake, but authorization doesn't stop there — sessions
are periodically revalidated (every 5 minutes) and there's an instant
Valkey-based revoke channel, so a role change or session revocation
doesn't have to wait for the next periodic check to take effect on an
already-open WebSocket.

---

## 5. Argon2id Password Security

```
memoryCost:   65536 (64MB)
timeCost:     3
parallelism:  1
```

**Never use library defaults for these three parameters.** This is
explicit and deliberate (PRD V-14, framed as "never defaults" precisely
because a library upgrade silently changing its default parameters would
change the security margin of every future password hash without anyone
noticing). **`parallelism: 1` specifically has a documented history of
being gotten wrong** — an earlier source document (`Recovery.txt`, before
its `RECOVERY.md` conversion) specified `parallelism: 4`, paired with
different memory/time tradeoffs than the ones actually in use here. If a
password-hashing code path is ever rebuilt from an old reference without
cross-checking this document, that's the parameter most likely to
regress — it's the deliberately correct value, not a leftover to be
"fixed" back to 4.

**Comparison:** constant-time, not a simple `===`/`equals()` check — a
timing side-channel on password comparison defeats much of the point of
hashing the password in the first place.

**Rate limiting:** 5 attempts per minute per IP, 15-minute lockout (PRD
V-09, HIGH priority). Implemented via the `auth:lockout:{ip}` Valkey key
— `VALKEY_SETUP.md`'s reference `checkRateLimit()` implementation is the
canonical code for this; if that file and this document ever disagree on
the number, this document's PRD citation (V-09) is the one to trust, and
the code should be fixed to match, not the other way around.

**Where this comes up again:** `PATCH /users/me/password` (self-service
change, requires the current password) and `PATCH /admin/users/:id/reset-password`
(staff-initiated reset — the fallback until email-based reset is
provisioned, PRD V-02, deferred) are the two write paths for
`password_hash`. Both go through `app_role`, which retains UPDATE access
on this column specifically because these are legitimate uses — see §2's
`import_role` row for why the *bulk-import* path is blocked instead of
this one.

---

## 6. AttendX Security

**The five-check pipeline** (PRD V-11) — the most security-critical,
highest-throughput write path in the system, entirely in Valkey before
any Postgres write:

```
① HMAC signature verification — qr_payload's HMAC-SHA256, checked
   against ATTENDX_HMAC_SECRET. Fail → hmac_invalid++
② Timestamp freshness — checked against SERVER clock only, never a
   client-supplied timestamp. Fail → qr_expired++
③ Atomic nonce consumption — GETDEL attendx:nonce:{session_id}:{nonce}.
   Get-and-delete in one atomic operation, so a replayed nonce (already
   consumed) reliably returns nil rather than racing another request for
   the same nonce. Fail → nonce_invalid++
④ Session window check — confirms the session is still active and
   within its configured window. Fail → window_closed++
⑤ Device dedup — one device per session, checked via device_hash
   (see below). Fail → device_conflict++
```

All five checks happen in Valkey; Postgres is only written to once every
check has passed. Each failure increments a per-session counter in
`attendx_scan_summary` for later analytics — failures are data, not just
rejections.

**`device_hash` wire-vs-store separation (V-12):** the value that travels
over the wire is `HMAC-SHA256(JWT, device_string)`, signed so it can't be
forged in transit. The backend verifies that HMAC, then extracts and
stores only `SHA-256(android_id_or_identifierForVendor:app_install_uuid)`
— a stable value for cross-session dedup, but never the wire format
itself, and never returned in any API response. Two different values,
two different purposes: the wire format proves authenticity for this one
request; the stored hash is what dedup checks actually compare against
across requests.

**Nonce atomicity is the load-bearing guarantee, not the HMAC:** the HMAC
proves the QR payload wasn't tampered with, but by itself does nothing to
stop the *same, validly-signed* QR from being scanned twice (a
screenshot, a shared photo). `GETDEL`'s atomicity — get and delete as one
operation — is what actually prevents that: there is no window between
"check if consumed" and "mark as consumed" for two concurrent requests to
race through.

---

## 7. Content Access Control

**Role-based creation permissions (API-layer, not DB-level — see the note
at the end of this section for why that's an intentional choice here):**

| Content type | Staff (admin/developer) | HOD | Faculty Incharge | Faculty Advisor | Normal Teacher |
|---|---|---|---|---|---|
| Announcements | Any audience, any scope | Dept-scoped | Club-scoped | Advisory-group scoped (`faculty_advisor_group_id` must be a group where they're `faculty_advisor_id` — v4.3, ADR-029; was checked against `faculty_advisor_id` directly pre-v4.3) | Limited |
| Events | Any | Dept-scoped | Club-scoped | — | Limited, requires `pending_review` |

**`event_documents.released_at` enforcement (V-18) is server-side only —
this is a deliberate, necessary constraint, not an oversight:** the check
is `WHERE released_at IS NULL OR released_at <= NOW()`, evaluated against
the API server's clock at request time. It cannot be a DB `CHECK`
constraint, because `CHECK` constraints can't reference a dynamic `NOW()`
comparison in a way that changes truth value over time without a row
update — this has to be an application-layer read-time filter. **Never
trust a client-supplied time for this decision** — a modified client
claiming "it's past the release time" is exactly the attack this guards
against.

**Faculty Advisor Group / Student Mentor permissions (v4.3):** a Student
Mentor can *display* the rotating QR for their group's AttendX sessions
(via `session_display_grants`) and nothing more — they cannot create
sessions, cannot see other groups' data, cannot modify
`faculty_advisor_groups`. Creating a session, granting display access,
and reassigning the mentor are all Faculty-Advisor-or-above actions. See
`BUSINESS_LOGIC.md` §4.3 for the trigger
(`trg_fa_group_mentor_revoke_grants`) that automatically revokes a
mentor's display grants the moment they're no longer the mentor —
this is a DB trigger specifically because it's the kind of rare event a
human is likely to forget to handle manually (see §1 of
`BUSINESS_LOGIC.md`'s rationale for that choice).

**Live QR access, resolved 2026-07-24 (BUSINESS_LOGIC.md §4.2):**
- The session creator can grant `session_display_grants` to **any
  student mentor present, or to teacher colleagues** — not limited to
  one designated mentor. No schema change needed: `granted_to` already
  targets `users(id)` generically.
- **Staff (`staff_role IN ('admin', 'developer')` — explicitly not
  `it_support`) need no grant at all** and can view/display the live
  rotating QR for *any* active session, regardless of who created it.
  This is a blanket bypass at the API layer, not an emergency-only path
  with an audit-trail requirement — resolved in favor of simplicity over
  restriction. See `BUSINESS_LOGIC.md` §4.2 for the full implementation
  note, including why an earlier proposal to retarget
  `session_display_grants.granted_by` turned out to be unnecessary
  (staff bypass the grants table entirely rather than using it).

**Why API-layer for content permissions but DB-level for §2/§3's list:**
the distinction is deliberate, not inconsistent. §2 and §3 protect against
a *compromised or buggy application* still being unable to reach certain
data — a last line of defense that has to live below the app. Content
creation permissions in this section are about normal, expected,
frequently-changing business rules (who can post what, scoped by
role/department/club) — encoding those as DB constraints would mean a
schema migration every time a permission rule changes, which is the
wrong tool for policy that's expected to evolve. The one place this
project deliberately added a DB-level backstop for a content rule
anyway is `chk_announcement_advisory_scope` — because that's a structural
invariant (does this row make internal sense at all), not a permission
policy (who's allowed to create it).

---

## 8. AI Security (future — Phase G-8+, deferred)

**SELECT-only SQL validation:** Gemini-generated SQL for the Text-to-SQL
admin-analytics feature is validated to be `SELECT`-only before execution
— no `INSERT`/`UPDATE`/`DELETE`/`DROP`, parameterized, never string-built
from the natural-language query directly.

**Blocked table/column list (updated 2026-07-24 for v4.3):**
```
users.password_hash
refresh_tokens (whole table)
password_reset_tokens (whole table)
staff.staff_role         — added v4.3, same reasoning as §2/§3
antiragging_reports (whole table) — added v4.3, ADR-040/048
```
This list should be kept in sync with §2's DB-level privilege list — if a
future schema change adds another `REVOKE SELECT FROM app_role` row to
§2, it belongs on this list too, since the AI query path is exactly the
kind of secondary, easy-to-forget access route those DB-level revokes are
meant to close off even when application-layer logic (this validation
list) also exists as a first line of defense.

**Query logging before execution:** every generated query is written to
`ai_query_log` (promoted from deferred to active, v4.3/ADR-037 — no
schema change needed, it was already fully designed for exactly this)
*before* it runs, with `was_executed`/`rejection_reason` populated after
validation — so a rejected query is still in the audit trail, not just a
silent failure.

**Access:** admin/faculty only, per the table's own documented
restriction (schema §3.10).

---

## 9. Guest Security

Guests are **not** in the `user_type` ENUM's RBAC-bearing sense the way
students/teachers/staff are — they authenticate through a **separate
auth middleware**, and a guest token never touches the `users` table at
all. This is a deliberate isolation, not a gap: a guest account existing
in a completely separate identity space means a bug in guest
authentication cannot, by construction, grant access to anything in the
`users`/`students`/`teachers`/`staff` identity space, because there's no
shared code path between them to have a bug in.

**What guests CAN access:** published events only (never `draft`/
`pending_review`), announcements with `audience='all'` only, read-only
campus navigation.

**What guests CANNOT do:** submit questions, join clubs, mark attendance,
post announcements, or reach any endpoint that assumes a `user_type` of
student/teacher/staff.

---

## 10. API Security

**Rate limiting strategy, by endpoint category:**
- Auth endpoints (login, register, refresh): 5/min per IP + account
  lockout — see §5.
- Q&A upvotes: 15/10s per user (`qna:ratelimit:upvote:{user_id}`).
- App feedback submission: 1/hour per user
  (`feedback:ratelimit:{user_id}`).
- Everything else: no dedicated rate limit yet documented — worth a
  deliberate pass rather than assuming "covered" by omission; flag for
  Session 12 (Auth) to confirm which additional endpoints need one before
  induction-week traffic arrives.

**File upload validation (V-10):** MIME type is verified by reading the
file's actual magic bytes (the `file-type` package), never by trusting
the client-supplied `Content-Type` header — a renamed `.exe` claiming to
be `image/png` is caught here, not waved through because the header said
so.

**File upload allowlist — `file_upload_policies` table, one row per
category:**
```
category IN ('module_resource', 'speaker_avatar', 'floor_map',
              'cms_asset', 'quiz_attachment', 'import_export')
allowed_mime_types  — TEXT[], sourced from magic-byte detection
max_size_mb         — enforced before the Firebase Storage upload starts,
                       not after
requires_admin      — TRUE means only staff_role IN ('admin','developer')
                       can upload to this category (API-layer check)
```
Six categories, six independent policies — a new upload feature that
doesn't fit one of these six needs a new `file_upload_policies` row
before it can go live, not a bypass of the existing allowlist mechanism.

**CORS:** allow-list is domain-specific
(`https://dashboard.siliconinduction.in`, etc.) — see `RECOVERY.md` for
the placeholder-domain history and the standing action item to update
every CORS entry, Cloudflare Tunnel hostname, and hardcoded domain
reference together, as one checklist item, once the institute provides
the real domain.

---

## Cross-references

- Full DB role/privilege detail, with SQL: `TAD.md` §3, schema doc §7.
- Staff table history and the ADR-010→ADR-015 transition: `context.md`
  §18.5, schema doc §9 (ADR-010, ADR-015).
- Argon2id parameter history and the parallelism 4→1 correction:
  `RECOVERY.md`.
- Rate-limit reference implementation: `VALKEY_SETUP.md`.
- AttendX pipeline detail and sequence diagram: `TAD.md` §6.
- Content permission business logic, including open items:
  `BUSINESS_LOGIC.md` §3, §4.
- Bulk-import security model: `BUSINESS_LOGIC.md` §7.1.
- Full security NFR list (V-01 through V-19): PRD §8.2.
- v4.3 schema changes referenced throughout (Faculty Advisor Groups,
  antiragging_reports, import_role): `decisions.md`.

**Note for Session 7:** tasks.md's original Session 6 outline said "all 4
privileged columns" — that count is stale as of this document (now 6,
see §2). If Session 7 also touches this figure anywhere, reconcile
against §2 above, not the original tasks.md wording.
