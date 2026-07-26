# _TRACKER.md — SiliconInduction Feature Registry

**Maintained by:** Coordinator only
**Last updated:** Sync #0 — 2026-07-19 (Session 3)
**Purpose:** Collision detection before integration. Smoke test definitions after verification.
**Template base:** `skills/BuildSafety/templates/feature_registry.md`, updated for schema v4.2/PRD v1.7 (the template itself is stale — v3.7 table names, old 8-feature list — do not use it directly as a reference; this file supersedes it going forward).

---

## Feature Status Matrix

15 features per tasks.md's session plan. Status columns: Prototype (✓/✗/partial), Schema (version tag), Migration/API/Frontend (✗ until built), Smoke Test (defined/not), Verified (✓/✗).

| Feature | Prototype | Schema | Migration | API | Frontend | Smoke Test | Verified |
|---|---|---|---|---|---|---|---|
| Auth | ✗ | ✓ v4.2 | ✗ | ✗ | ✗ | ✗ | ✗ |
| Campus Navigator | ✓ standalone HTML (SU Campus Navigator, modular 9-file architecture) | ✓ v4.2 | ✗ | ✗ | ✗ | ✗ | ✗ |
| CMS/Modules | ✗ | ✓ v4.2 (Strapi-owned, 9 content types) | ✗ | ✗ | ✗ | ✗ | ✗ |
| Announcements | ✗ | ✓ v4.2 (incl. advisory_group, Gap B) | ✗ | ✗ | ✗ | ✗ | ✗ |
| Live Q&A | ✓ HTML/CSS/JS (local test only) | ✓ v4.2 (qna_boards model, question_answers activated) | ✗ | ✗ | ✗ | ✗ | ✗ |
| AttendX (+ Feedback Gate + Student Mentor Attendance) | ✓ HTML | ✓ v4.3 (chk_session_mode incl. v4.3 group-scope relaxation, session_slot, faculty_advisor_groups — replaces student_mentors/faculty_advisories, ADR-026) | ✗ | ✗ | ✗ | ✗ | ✗ |
| Clubs | ✗ | ✓ v4.2 (incl. strapi_page_id rich content) | ✗ | ✗ | ✗ | ✗ | ✗ |
| Live Quiz | ✗ | ✓ v4.2 (Kahoot-style, event_document_id link) | ✗ | ✗ | ✗ | ✗ | ✗ |
| Admin Dashboard | ✗ | ✓ v4.2 | ✗ | ✗ | ✗ | ✗ | ✗ |
| Faculty Dashboard | ✗ | ✓ v4.2 (incl. Advisor Group, Document Release views) | ✗ | ✗ | ✗ | ✗ | ✗ |
| Guest Access | ✗ | ✓ v4.2 | ✗ | ✗ | ✗ | ✗ | ✗ |
| Event Documents | ✗ | ✓ v4.2 (released_at pre/post-event release) | ✗ | ✗ | ✗ | ✗ | ✗ |
| Content Access Tracking | ✗ | ✓ v4.2 (content_access_log) | ✗ | ✗ | ✗ | ✗ | ✗ |
| Induction Marks | ✗ | ✓ v4.2 | ✗ | ✗ | ✗ | ✗ | ✗ |
| App Feedback | ✗ | ✓ v4.2 | ✗ | ✗ | ✗ | ✗ | ✗ |

**Note on Announcements' scope (v4.2):** this feature entry also covers `direct_messages` (Gap A — any authority to any user) per the note added in tasks.md's Session 4 section. Not broken out as a separate row since no new table was added — flagging here so Session 4's cross-reference build doesn't miss it.

**Note on schema readiness vs. build readiness:** "Schema ✓ v4.2" means the tables exist in the reference document — it does NOT mean migrations have been run. Every feature is Migration ✗ until Session 10/11 actually creates the tables in a running Postgres instance. Do not read the Schema column as build progress.

---

## Valkey Key Namespace Registry

*All key patterns must be unique. Register before implementing. Source: context.md §11 (verified current — this list is longer/more accurate than the stale feature_registry.md template, which is missing 5 of these 13 patterns).*

| Pattern | Feature | TTL | Description |
|---|---|---|---|
| auth:role:{user_id} | Auth | 60s | Role cache — revalidated on every request |
| auth:lockout:{ip} | Auth | 15min | Failed login lockout counter |
| auth:refresh:{token_hash} | Auth | 7 days | Refresh token revocation check (7 days — extended during induction week, per PRD glossary; template said 24hr, that's stale) |
| attendx:nonce:{session_id}:{nonce} | AttendX | = QR rotation interval | Single-use nonce — consumed on scan via GETDEL |
| attendx:session:{session_id}:state | AttendX | = session duration | active / ended state for quick check |
| attendx:device:{session_id}:{device_hash} | AttendX | = session duration | One-device-per-session dedup |
| attendx:session:{id}:failures | AttendX | = session duration | HASH of per-check failure counters (five-check pipeline) |
| attendx:session:{id}:response_ms | AttendX | = session duration | Running sum for average response time |
| qna:upvotes:{question_id} | Live Q&A | until 10s sync | Upvote count buffer — synced to DB every 10s |
| qna:session:{event_id}:live | Live Q&A | = event duration | Whether Q&A is live for this event |
| qna:ratelimit:upvote:{user_id} | Live Q&A | 10s | Rate limit: 15 upvotes/10s |
| qna:pubsub:{board_id} | Live Q&A | — | Valkey PubSub channel — keyed on board_id (qna_boards model), NOT event_id. The stale template still shows an event_id-keyed pattern; that's pre-v4.0 and wrong. |
| feedback:ratelimit:{user_id} | App Feedback | 1hr | Spam prevention |

**Not yet registered (add when built):** Live Quiz will need its own namespace (session state, live leaderboard) — not in context.md §11 yet. Flag for whoever builds Live Quiz to register new keys here before implementing, per BuildSafety's collision-detection requirement.

---

## Environment Variables Registry

*Source: context.md §12.*

| Variable | Required by | Set in | Notes |
|---|---|---|---|
| DATABASE_URL | All services | .env | postgresql://siapp:[password]@pgbouncer:5432/silicon_app (corrected 2026-07-24 — was "siliconinduction," which doesn't match the actual database name; see context.md §12 and TAD.md's healthcheck command) |
| REDIS_URL | All services | .env | redis://:PASSWORD@valkey:6379 — variable name is inherited from Redis-compatible client libraries; the value always points at the self-hosted Valkey container (free, ADR-004), never a paid Redis service. Confirmed 2026-07-19: project is 100% free tier — no Railway, no paid Redis/managed cache of any kind. Template shows an unauthenticated URL; context.md's version with a password is current. |
| JWT_SECRET | Auth | .env | Min 64 chars. Rotate requires all sessions invalidated. |
| JWT_REFRESH_SECRET | Auth | .env | Separate secret from JWT_SECRET. |
| ATTENDX_HMAC_SECRET | AttendX | .env | HMAC-SHA256 key for QR payload signing. Min 32 chars. |
| FIREBASE_SERVICE_ACCOUNT | Firebase | .env | Full service account JSON as single-line string. |
| FIREBASE_STORAGE_BUCKET | Firebase | .env | e.g. siliconinduction.appspot.com. Region: asia-south1 (Mumbai) — see context.md §19. |
| GEMINI_API_KEY | AI features (Phase G-8+, deferred) | .env | From Google AI Studio. Free tier. Model: gemini-3.5-flash — see context.md §20 (corrected 2026-07-19 from Gemini 1.5 Flash, which is shut down). |
| CLOUDFLARE_TUNNEL_TOKEN | Cloudflare | .env | From Cloudflare Zero Trust dashboard. |
| NODE_ENV | Backend | .env | development / production |
| PORT | Backend | .env | Default 3000 |

---

## Feature Detail Cards

*Filled in when a feature reaches "API" status or higher. Used for PRE-BUILD collision detection and POST-BUILD smoke tests per BuildSafety.*

*As of Session 3, no feature has reached API status yet — Session 12 (Auth) will be the first. The two cards below are pre-filled from schema/PRD content so Session 12 doesn't start from zero, but they are NOT verified against a running build and must be checked against actual implementation once Session 12 executes.*

---

### AUTH

**Tables read:** users, students, teachers, staff, guests, refresh_tokens
**Tables write:** users, students, teachers, staff, guests, refresh_tokens, role_change_audit
**API routes (per PRD §7.1):**
  - POST /auth/register (student self-registration only — user_type always 'student')
  - POST /auth/login
  - POST /auth/refresh
  - POST /auth/logout
  - PATCH /users/me/password (password change, old→new — see BUSINESS_LOGIC.md §1.1; NOT the same as forgot-password/reset)
  - PATCH /admin/users/:id/reset-password (staff-initiated reset — fallback until password_reset_tokens/email is activated)
**Valkey keys:** auth:role:{user_id}, auth:lockout:{ip}, auth:refresh:{token_hash}
**Docker services:** api, postgres, pgbouncer, valkey
**Env vars required:** DATABASE_URL, REDIS_URL, JWT_SECRET, JWT_REFRESH_SECRET
**Migration:** CREATE TABLE users, students, teachers, staff, guests, refresh_tokens, role_change_audit (Session 10, files 02_auth.ts)
**Smoke test:** (define when API is implemented — Session 12)
**Prototype:** ✗ not yet built
**Note:** Faculty, Staff, and Volunteer accounts are pre-seeded (not self-registered) — see PRD §5.1/§7.1.

---

### ATTENDX

**Tables read:** attendx_sessions, users, students, teachers, attendance, session_feedback, faculty_advisor_groups (v4.3 — replaces faculty_advisories/student_mentors), session_display_grants
**Tables write:** attendance, attendx_nonce_log, attendx_sessions, attendx_disputes, attendx_overrides, attendx_scan_summary, session_feedback, session_display_grants
**API routes (per PRD §7.4, §7.5):**
  - POST /sessions (creates attendx_sessions row — event-linked or standalone, per chk_session_mode)
  - PATCH /sessions/:id/end
  - POST /sessions/:id/feedback
  - POST /sessions/:id/scan (five-check pipeline)
  - GET /sessions/:id/attendance
  - POST /sessions/:id/disputes
  - PATCH /disputes/:id/resolve (teacher_note field, covers both approve/deny)
  - POST /sessions/:id/overrides
  - GET /sessions/:id/feedback/summary
  - POST /faculty/sessions/:id/display-grant (delegate QR display — CR/volunteer)
  - POST /sessions/:id/display-grant (delegate QR display — student mentor)
  - PATCH /admin/faculty-advisor-groups/:id (set/clear student_mentor_id — v4.3, replaces POST/DELETE /admin/mentors against the old standalone student_mentors table)
  - GET /faculty/advisor/group
**Valkey keys:** attendx:nonce:{sid}:{nonce}, attendx:session:{sid}:state, attendx:device:{sid}:{hash}, attendx:session:{id}:failures, attendx:session:{id}:response_ms
**Docker services:** api, postgres, pgbouncer, valkey
**Env vars required:** DATABASE_URL, REDIS_URL, JWT_SECRET, ATTENDX_HMAC_SECRET
**Migration:** CREATE TABLE attendx_sessions (+ chk_session_mode CHECK), attendx_nonce_log, attendx_disputes, attendx_overrides, attendx_scan_summary, session_display_grants + all related indexes (Session 10, file 09_attendx.ts; Session 11 for the CHECK constraint and trg_attendx_session_updated trigger)
**Smoke test:** (define when API is implemented)
**Prototype:** ✓ HTML/CSS/JS (local test only, per template — verify this is still accurate; may be stale)
**Open items:** none remaining. (History: the mentor-revocation grant-cascade trigger was added to schema §6 as `trg_fa_group_mentor_revoke_grants` — reworked from `trg_student_mentors_revoke_grants` when v4.3's Faculty Advisor Group restructuring changed the underlying table shape. Staff live-QR access was resolved 2026-07-24: staff (admin/developer) bypass `session_display_grants` entirely, no schema change needed — see BUSINESS_LOGIC.md §4.2.) AttendX is schema-complete; API/frontend still not built.

---

*Add remaining feature cards as features reach API status. Card template:*

```
### [FEATURE NAME]

**Tables read:** [list]
**Tables write:** [list]
**API routes:** [list METHOD /path]
**Valkey keys:** [list patterns with TTL — register above BEFORE implementing]
**Docker services:** [list]
**External:** [Firebase Storage / FCM / Gemini — if used]
**Env vars required:** [list]
**Migration:** [DDL summary, which Session 10/11 file]
**Smoke test:** (define when API is implemented)
**Prototype:** [✓ HTML location / ✗ not yet built]
```

---

## Cross-references

- Feature list source: `tasks.md` Session 4 "Repeat for" line (15 features).
- Full table/column definitions: `SiliconInduction_DB_Schema_v4_2.md`.
- Full computed-rule catalog: `BUSINESS_LOGIC.md`.
- This file is read by the BuildSafety skill before every feature integration — keep the Valkey and env var registries current as new keys/vars are introduced, or collision detection will silently miss them.
