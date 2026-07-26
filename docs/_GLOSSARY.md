# _GLOSSARY.md — SiliconInduction Term Definitions

**Single source of truth for all project terminology.**
Sourced from: SiliconInduction_DB_Schema_v4_2.md, SiliconInduction_PRD_v1_7.md §15, context.md §5/§11/§19/§20.
Created: Session 3, 2026-07-19.

If a term used anywhere in the project isn't here, add it here first — never invent an inconsistent definition inline in another file.

---

## A

| Term | Definition |
|---|---|
| **ADR** | Architectural Decision Record. A short document capturing a decision, its alternatives, and why the chosen option won. See `decisions/adr_NNN_*.md`. Full list: context.md §9 (ADR-001–014), §18.5/§18.10 (ADR-015), schema doc §9 (ADR-016–021 and ADR-022–054 — the latter block from a separate v4.3 thread's `decisions.md`, renumbered 2026-07-24 to avoid colliding with ADR-022–025 below), _BRIEFING.md Key Decisions table (ADR-022 AI model, ADR-023 hosting platform — assigned 2026-07-24, previously undocumented as ADRs). |
| **Argon2id** | Password hashing algorithm. GPU-resistant. Parameters: memoryCost=64MB (65536 KB), timeCost=3, parallelism=1 — never use library defaults. |
| **advisor_head** | `teachers.is_advisor_head` (v4.3, ADR-032). The top of the 4-level Faculty Advisor Group hierarchy: Advisor Head → Faculty Advisor Group → Faculty Advisor + Student Mentor → ~15 Students. Denormalized boolean cache, same pattern as is_hod/is_faculty_incharge/is_faculty_advisor (ADR-013) — real authorization checks `faculty_advisor_groups.advisor_head_id` directly. |
| **antiragging_reports** | Table added v4.3 (ADR-040). The Anti-Ragging Cell's confidential reporting form — real relational needs (FK to users, status workflow, restricted visibility), unlike the informational "what is ragging" page, which is CMS content instead (ADR-050). `REVOKE SELECT FROM app_role` at the DB level; visibility restricted to `staff_role='admin'` at the application layer (ADR-048). Flagged for institute/policy review given its regulatory weight. |
| **attendx_sessions dual mode** | `attendx_sessions` serves two modes via the `mode` ENUM: `'event'` (tied to an `events` row) and `'class'` (standalone advisor-group session, `session_slot`/`faculty_advisor_group_id` set). Enforced mutually exclusive at the DB level by `chk_session_mode`, relaxed in v4.3 (ADR-051) to let event mode optionally carry a group scope too — see "Faculty Advisor Group" below. See SCHEMA_DESIGN_DECISIONS.md §7. |
| **AttendX** | The QR-based attendance system built into SiliconInduction. Five-Check Pipeline runs entirely in Valkey before any Postgres write. |
| **actor-FK pattern** | Columns recording "who performed this action" (`created_by`, `sender_id`, `initiated_by`, etc.) point to `users(id)` rather than a specific type table, with type restriction enforced at the API layer via `user_type IN (...)` checks. Necessary because Postgres has no polymorphic FK. See SCHEMA_DESIGN_DECISIONS.md §2. |
| **advisory_group** | `ann_audience` ENUM value (v4.2, Gap B/ADR-021). Lets a faculty advisor broadcast an announcement to exactly their own currently-assigned advisory group. Recipients resolved live from `faculty_advisor_groups`/`students.faculty_advisor_group_id` (v4.3 — was `faculty_advisories`, retargeted per ADR-029 since a teacher can lead more than one group across different years), not stored as a static list. See BUSINESS_LOGIC.md §3.2. |

## B

| Term | Definition |
|---|---|
| **BuildSafety** | Project skill used before integrating any feature into the real tech stack, running schema migrations, or Docker rebuilds. Runs PRE-BUILD/POST-BUILD checklists. See `skills/BuildSafety/SKILL.md`. |

## C

| Term | Definition |
|---|---|
| **chk_session_mode** | CHECK constraint on `attendx_sessions` (v4.2, ADR-019) enforcing that a session is either event-linked (`event_id` set, `session_slot`/`faculty_advisor_id` NULL) or advisor-group-standalone (`event_id` NULL) — never both. |
| **chk_announcement_advisory_scope** | CHECK constraint on `announcements` (v4.2, ADR-021) enforcing `faculty_advisor_id` is set if and only if `audience='advisory_group'`. |
| **Cloudflare Tunnel** | Encrypted outbound tunnel from the Oracle VM to Cloudflare's edge. Provides public HTTPS access with no inbound ports opened. SSL auto-provisioned. Free. |
| **content_access_log** | Table recording first document view/download per student (`UNIQUE(student_id, content_ref_id, access_type)`). Answers "did this student ever open/download this file" — distinct from `content_progress`, which tracks completion status. |
| **content_progress** | Tracks student completion status (not_started/in_progress/completed) on both Strapi modules and quiz sessions via `content_ref_id` (TEXT, no FK — preserves silicon_app/silicon_cms DB isolation). |
| **CTI (Class Table Inheritance)** | The pattern used for `users`/`students`/`teachers`/`staff`/`guests` — one shared base table plus narrow 1:1 type tables, each keyed on the same PK. See SCHEMA_DESIGN_DECISIONS.md §1. |

## D

| Term | Definition |
|---|---|
| **denormalization (documented)** | 6 specific columns in the schema intentionally violate 3NF for historical-accuracy or performance reasons (e.g. `attendance.advisor_id`, `attendance.is_hostelier`). All are written once at a well-defined moment, never kept in continuous sync. Full register: SCHEMA_DESIGN_DECISIONS.md §12 (3NF section). |
| **degree_level** | ENUM added v4.3 (ADR-043): `'B.Tech','M.Tech','M.Sc','MCA','IMCA'`. Replaces `programs.program_code` alongside `branch` (a VARCHAR, not an ENUM, since the specialization list grows year to year unlike degree). `program_type` (ug/pg/phd) is now GENERATED from this. |
| **dept_code (RETIRED)** | Dropped entirely in v4.3 (ADR-044). Nothing else in the schema referenced it — `programs.hod_id` already sat directly on individual programs, so it was never anchoring a real administrative relationship, just a display tag. |
| **device_hash** | SHA-256 of `{android_id or identifierForVendor}:{app_install_uuid}`. Used for one-device-per-session dedup in AttendX. Wire value is HMAC-SHA256(JWT, device_string) — backend verifies HMAC then stores SHA-256 only. Never returned in any API response. |
| **direct_messages (any-user)** | v4.2 (Gap A/ADR-020) change: `recipient_id` retargeted from `students(user_id)` to `users(id)`. Any teacher/staff sender can message any user type, not just students. |
| **dispute_window_secs** | Configurable per-session field on `attendx_sessions` controlling how long a student has to raise an AttendX dispute after a session ends. `dispute_deadline` is GENERATED from it. Default 300s (ADR-012 — configurable per session, not fixed). |

## E

| Term | Definition |
|---|---|
| **event_documents** | Table linking a Strapi document to an `events` row with a configurable `released_at` timestamp. Enables pre-event (share reading material early) and post-event (release study guide after the session) document release. |
| **event_mode** | ENUM added v4.3 (ADR-036): `'online','offline'`. No `'hybrid'` value, confirmed strictly one or the other. Online events are rare enough that a dedicated `meeting_url` column wasn't worth it — the join link goes in `events.description` instead (ADR-049). |
| **event_schedules / event_instances (REMOVED)** | Dropped in schema v4.2 (ADR-017). No genuine rule-based recurring-event use case existed in induction week. Replaced by plain `events` rows + optional `series_label` for cosmetic grouping. Do not reintroduce without a concrete, confirmed recurrence need. |

## F

| Term | Definition |
|---|---|
| **FCM** | Firebase Cloud Messaging — Google's push notification service. Free at institute scale. |
| **Faculty Advisor Group** | `faculty_advisor_groups` table (v4.3, ADR-026). Replaces `faculty_advisories` + `student_mentors` (both archived, not dropped — ADR-030). One row per group per academic year, modeling the institute's real 4-level hierarchy: Advisor Head → Faculty Advisor Group → Faculty Advisor + Student Mentor → ~15 Students (`max_students`, default 15). `students.faculty_advisor_group_id`, `attendx_sessions.faculty_advisor_group_id`, `announcements.faculty_advisor_group_id` all key off `id` (never `group_name`, ADR-027) — a teacher can lead different groups in different years (never two in the same year, `uq_fa_groups_advisor_year`/ADR-045), so the group is the unambiguous reference, not the teacher (ADR-029). |
| **faculty_advisor_group_rooms** | Table added v4.3 (ADR-031) for event room allocation — dedicated, not a generic polymorphic table (rejected the same way `event_schedules` speculative generality was rejected, ADR-017). `UNIQUE(faculty_advisor_group_id, event_id)` — one room per group per event. |
| **Firebase Storage** | Google Firebase's file storage service. Used for map SVGs, speaker avatars, club logos/banners. Region: `asia-south1` (Mumbai) — see "Region split" below. |
| **Five-Check Pipeline** | AttendX scan validation: ① HMAC ② Timestamp ③ Nonce GETDEL ④ Session window ⑤ device_hash dedup. All in Valkey before Postgres. |

## G

| Term | Definition |
|---|---|
| **Gemini 3.5 Flash** | Google's LLM used for AI features (deferred, Phase G-8+). Free tier — corrected 2026-07-19 from Gemini 1.5 Flash, which is fully shut down; the first-pass replacement (2.5 Flash-Lite) was also rejected since it retires Oct 16, 2026. See context.md §20. Exact current rate limits: check `aistudio.google.com/rate-limit` directly when building, rather than trusting a cached figure. Planned uses: Text-to-SQL (admin analytics) and RAG (student chat). |
| **GETDEL** | Redis/Valkey command: atomically get a key's value and delete it in one operation. Used for AttendX nonces — a nonce can only ever be consumed once. |

## H

| Term | Definition |
|---|---|
| **Hive** | Lightweight key-value store for Flutter. Used as offline cache with AES-256 encryption. |
| **HMAC** | Hash-based Message Authentication Code. Used to sign AttendX QR payloads and device_hash wire values so they can't be forged in transit. |

## I

| Term | Definition |
|---|---|
| **induction_marks** | Final, official, lockable assessment record per student per academic year — `attendance_pts + report_pts + mcq_pts = total_pts` (GENERATED). `finalized` boolean locks the row from further edits. |

## J

| Term | Definition |
|---|---|
| **JWT** | JSON Web Token. Access tokens expire in 15 minutes. Refresh tokens expire in 7 days (extended during induction week). |

## O

| Term | Definition |
|---|---|
| **Oracle ARM VM** | Oracle Cloud Always Free ARM-based VM. 4 OCPU, 24GB RAM, 200GB storage. Permanent free tier. **Region: Hyderabad (ap-hyderabad-1)** — corrected 2026-07-19 from an earlier, incorrect Mumbai recommendation that was based on a wrong assumption that the institute was in Pune. Institute is Bhubaneswar, Odisha; Hyderabad (~837km) is substantially closer than Mumbai (~1362km). See context.md §19 for the full decision record. Always Free tenancies are locked to one home region at signup — verify this is correct before provisioning. |

## P

| Term | Definition |
|---|---|
| **PgBouncer** | PostgreSQL connection pooler. Transaction mode. Maps 500 app connections to 20 real DB connections. |
| **PRD** | Product Requirements Document. Currently `SiliconInduction_PRD_v1_7.md`. |

## Q

| Term | Definition |
|---|---|
| **qna_boards** | Board model for Q&A (ADR-014). Boards can be event/club/batch/college/standalone scoped. All `questions` belong to a board via `board_id`. `schedule` scope was removed in v4.2 along with `event_schedules`. |
| **question_answers / question_answer_votes** | Activated in v4.2 (ADR-018) — multi-answer QnA model, was previously deferred. `questions.answer`/`answered_by`/`answered_at` are now deprecated, read-only legacy columns (not dropped — retain for audit value). See BUSINESS_LOGIC.md and schema §3.5 migration note. |

## R

| Term | Definition |
|---|---|
| **RAG** | Retrieval-Augmented Generation. AI technique: relevant data fetched from DB, passed as context to an LLM with the user's question. Used for the (deferred) student chat assistant. |
| **Region split** | Deliberate v4.2 infrastructure decision: Oracle Cloud VM lives in Hyderabad (ap-hyderabad-1, closer to Bhubaneswar), while Firebase/Google Cloud services stay in Mumbai (asia-south1) because Google Cloud has no Hyderabad region — Mumbai and Delhi (asia-south2) are the only two India options, and Mumbai is the closer of those two. Not an oversight; see context.md §19. |

## S

| Term | Definition |
|---|---|
| **SIC** | Student Identification Code. Institute-assigned opaque username, e.g. `24BCSH86`. Used as the login key. **Never parsed by the app** — treat as an opaque string always. See context.md §13. |
| **session_slot** | Field on `attendx_sessions` (`'morning'`/`'evening'`/`'full_day'`/`'custom'`). Used for advisor-group twice-daily attendance sessions (distinct from event-linked sessions). |
| **session_display_grants** | Table delegating "who can display the live rotating QR" for an AttendX session, separate from who created it. Used for CR/volunteer delegation and student mentor QR display. |
| **SRS** | Software Requirements Specification. A more detailed technical spec — separate document (not yet produced as of Session 3). |
| **staff** | A separate `user_type` (`'staff'`) for system operators, introduced by ADR-015. `staff.staff_role` ∈ `'admin'`, `'developer'`, `'it_support'`. Not teachers — `teachers.is_admin`/`is_developer` were removed when this was introduced. Admin and developer accounts (Debansu, Sarthak) are staff. |
| **Stale-while-revalidate** | Cache strategy: return stale cached data immediately, then update the cache in the background. |
| **student_field_edit_permissions (REMOVED)** | Dropped in schema v4.2 (ADR-016). Was a global editability policy mistakenly modeled as a per-student DB grant. Replaced by a backend config allowlist, `STUDENT_EDITABLE_FIELDS`. Do not reintroduce as a table unless a genuine per-student (not per-role) override need is confirmed. |
| **student_mentor** | A student sub-role, now modeled as `faculty_advisor_groups.student_mentor_id` (v4.3, ADR-026 — was a standalone `student_mentors` table, archived to `student_mentors_archive`). One active mentor per Faculty Advisor Group per academic year. Displays the live QR for the group's twice-daily AttendX sessions via `session_display_grants`. Cannot create sessions. Holds the role until leaving the institute (rare turnover) or explicit reassignment. |
| **Strapi** | Headless CMS (v5 CE), separate Docker service with its own `silicon_cms` DB (no cross-DB FK to `silicon_app` — see "cross-database bridge" pattern). Manages 9 content types including `club-page`. Queried via `/api/cms/*` proxy. |

## T

| Term | Definition |
|---|---|
| **Thundering Herd** | When many clients reconnect to a server simultaneously, overwhelming it. Prevented by jittered backoff. |

## U

| Term | Definition |
|---|---|
| **UUIDv7** | Time-ordered UUID. Sequential B-tree insertions — avoids index fragmentation vs. random UUIDv4. Used for all primary keys in this schema. |

## V

| Term | Definition |
|---|---|
| **Valkey** | Binary-compatible Redis replacement maintained by the Linux Foundation. Same protocol, same clients, same commands, truly free (not BSL-licensed). Deployed as `valkey/valkey:9-alpine` (ADR-004). |
| **Valkey PubSub** | Valkey publish/subscribe. Used to fan out WebSocket Q&A events to all connected API instances. |

---

## Cross-references

- Full ADR list and rationale: `context.md` §9, §18.5, §18.10, §19; schema doc §9.
- Full table-by-table design rationale: `SCHEMA_DESIGN_DECISIONS.md`.
- Full computed-rule catalog (things not visible as a single column): `BUSINESS_LOGIC.md`.
- Complete Valkey key namespace registry: `context.md` §11 (also mirrored in `_TRACKER.md`).
