# SiliconInduction — Task Sessions Plan
**Version:** 1.1 — revised 2026-07-19: eliminated the multi-free-account
model (Session 8 removed, Sessions 3-7 simplified to a single Claude Pro
account, Sessions 9-12 reframed for Claude Code in a real repo — see the
TRANSITION section for the actual hand-off point)
**Date:** 2026-07-11 (original), revised 2026-07-19
**Covers:** Session 3 through Session 12
**Assumes:** Session 1 (schema v4.2) and Session 2 (PRD v1.7) already complete.

---

## Key Decision: Virtual Split via MASTER_REFERENCE_INDEX

Physical file splitting (Phase D from implementation-plan.md) is **cancelled**.
Instead, the MASTER_REFERENCE_INDEX.md acts as the navigation layer —
it maps every feature to its exact line ranges in the monolithic schema and PRD files,
so any Claude session can instantly find what it needs without reading 1500+ lines.

This means:
- No atomic file creation sessions
- No manifest dependency edge population
- No AUDIT-XFILE after split
- Sessions 7–10 (file split) from implementation-plan.md → REMOVED
- Phase E (Claude project setup) → REMOVED ENTIRELY (2026-07-19): the
  institute now provides a Claude Pro account, eliminating the multi-
  free-account constraint this phase existed to work around. See the
  TRANSITION section (between Session 7 and Session 9) for what replaces
  it — a straightforward repo hand-off to Claude Code, not a manual
  "which files go in which account" setup process.

**What replaces the split (Sessions 3–7, Claude Pro chat):**
Every session in this range gets:
1. `context.md` — full project memory
2. `_BRIEFING.md` — current state
3. `MASTER_REFERENCE_INDEX.md` — navigation map
4. The relevant monolithic file (schema v4.2 OR PRD v1.7, not both unless needed)

The reference index tells the session exactly which lines to read.
The session reads only those lines. Focused, no noise, no hallucination from
reading irrelevant sections.

**From Session 9 onward (Claude Code, in the repo):** the same principle
applies, but there's no "upload" step at all — every document above lives
in the repo's `docs/` directory, and Claude Code reads whatever it's told
to read directly from the filesystem.

---

## FDS (Frontend Design System) — When It Arrives

Upload it whenever you have it. It is NOT a blocker for Sessions 3–12.
It becomes relevant at Session 12 (first feature build — Auth), specifically for:
- Flutter widget library choices
- Color tokens and typography
- Component patterns (forms, cards, bottom sheets, navigation)
- React Vite dashboard component library

When you upload FDS: do a dedicated 30-minute session to extract
`docs/FDS_reference.md` — a concise 2-3 page summary of the tokens and
component decisions. This is what gets uploaded to task sessions, not the
full FDS document. Full FDS → designers. Reference summary → Claude sessions.

---

## SESSION 3 — Root Files (Why This Session Exists)

**Why this is required:**
These four files are the operating memory of the entire multi-session system.
Without them, every new Claude session starts blind — no shared state,
no record of what's done, no pending decisions tracked.

Specifically:
- `_BRIEFING.md` — the "git pull" equivalent. Every session reads this first
  to know current state. Without it, sessions repeat work or make stale decisions.
- `_GLOSSARY.md` — single source of truth for 40+ technical terms unique to
  this project (SIC, qna_boards, content_ref_id, dispute_window_secs etc.).
  Without it, Claude invents inconsistent definitions.
- `_TRACKER.md` — feature status matrix + Valkey namespace registry +
  environment variables registry. BuildSafety skill reads this before every
  feature integration. Without it, collision detection doesn't work.
- `_MANIFEST.md` — document version registry. Without it, sessions don't know
  which version of each document is canonical.

**Goal:** Create all four root files.

**Session type:** Claude Pro chat (consolidated single account — see note
below)

**Upload to this session:**
- `SiliconInduction_DB_Schema_v4_2.md`
- `SiliconInduction_PRD_v1_7.md`
- `decisions/adr_008.md` through `decisions/adr_014.md` (7 files)
- `context.md`
- `skills/PDG/templates/briefing_template.md`
- `skills/PDG/templates/manifest_template.md`
- `skills/BuildSafety/templates/feature_registry.md`

**First message:**
```
Read context.md fully first. Then create the four root files for
SiliconInduction in this order:

1. _GLOSSARY.md — extract all technical terms from schema v4.2 §15
   and PRD v1.7 §15, merge and deduplicate. Add any terms from context.md
   Section 5 (ENUM list) and Section 11 (Valkey namespaces) that aren't
   already in the glossary sections.

2. _TRACKER.md — use feature_registry.md template as base.
   Add all 15 features with current status.
   Populate Valkey namespace registry from context.md Section 11.
   Populate environment variables registry from context.md Section 12.

3. _BRIEFING.md — use briefing_template.md. Fill Sync #0.
   Key decisions: all 21 ADRs (001-007 as yet unwritten but decisions
   documented in context.md Sections 9 and 18.10).
   Feature status from _TRACKER.md.
   Deployment stack from context.md Section 2.

4. _MANIFEST.md — use manifest_template.md. This is a SIMPLIFIED version:
   Section A lists only the monolithic files (v4.2 schema, v1.7 PRD,
   context.md, the four root files, all ADR files).
   Section B is minimal — no atomic file edges (we are not splitting).
   Section D: first entry "Session 3 — root files created".

Start with _GLOSSARY.md. Show me the complete file before moving to next.
```

**Deliverables:**
- `_GLOSSARY.md`
- `_TRACKER.md`
- `_BRIEFING.md`
- `_MANIFEST.md`

**Checkpoint trigger:** After each file is confirmed, paste 4-line checkpoint.

---

## SESSION 4 — MASTER_REFERENCE_INDEX.md

**Goal:** Build the navigation map that replaces physical file splitting.
This is the most important document for enabling focused task sessions.

**Session type:** Claude Pro chat

**Upload to this session:**
- `SiliconInduction_DB_Schema_v4_2.md`
- `SiliconInduction_PRD_v1_7.md`
- `context.md`
- `_GLOSSARY.md` (from Session 3)

**What this file contains:**

**Section 1 — Foundational Reference Block**
Everything every session needs regardless of which feature it's working on.
Extracted once, referenced in every task session's first message.
Includes: deployment stack summary, DB role hierarchy, Valkey key conventions,
PgBouncer constraints (no SEQUENCE), Firebase Storage paths, Drizzle Kit rules,
column-level privilege summary, ENUM complete list, SIC format rule.

**Section 2 — Schema Line Map**
For every group and every table in schema v4.2:
```
Group ① Identity & Auth
  §3.1 entire section: lines [X]–[Y]
  users table: lines [X]–[Y]
  students table: lines [X]–[Y]
  teachers table: lines [X]–[Y]
  staff table: lines [X]–[Y]
  guests table: lines [X]–[Y]
  programs table: lines [X]–[Y]
  refresh_tokens table: lines [X]–[Y]
  role_change_audit table: lines [X]–[Y]

Group ② Sub-roles
  §3.2 entire section: lines [X]–[Y]
  faculty_advisor_groups table: lines [X]–[Y]
  ...etc for all 67 active tables
```

Also: ENUM section lines, Index section lines, FK map lines,
Triggers section lines, Privileges section lines, Migration notes lines.

**Section 3 — PRD Line Map**
For every section in PRD v1.7:
```
§1–3 Overview: lines [X]–[Y]
§4 Users & Roles: lines [X]–[Y]
§5.1 Auth: lines [X]–[Y]
§5.3 Campus Nav: lines [X]–[Y]
§5.4 Q&A: lines [X]–[Y]
§5.5 Announcements: lines [X]–[Y]
§5.6 CMS: lines [X]–[Y]
§5.7 Clubs: lines [X]–[Y]
§5.9 AttendX: lines [X]–[Y]
§5.10 Feedback Gate: lines [X]–[Y]
§5.11 Admin Dashboard: lines [X]–[Y]
§5.12 Faculty Dashboard: lines [X]–[Y]
§5.13 Guest: lines [X]–[Y]
§5.14 AI: lines [X]–[Y]
§5.15 Quiz: lines [X]–[Y]
§5.16 Event Scheduling (v1.4: describes removal of event_schedules/event_instances — see ADR-017): lines [X]–[Y]
§5.17 Sub-roles: lines [X]–[Y]
§5.18 Student Mentor: lines [X]–[Y]
§5.19 Event Documents: lines [X]–[Y]
§6.1 Tech Stack: lines [X]–[Y]
§6.2 Deployment: lines [X]–[Y]
§6.3 DB Schema Overview: lines [X]–[Y]
§7.1–7.9 API Endpoints: lines [X]–[Y]
§8 NFRs: lines [X]–[Y]
§9 Screens: lines [X]–[Y]
§10 Phases: lines [X]–[Y]
§11–13 Constraints/Risks: lines [X]–[Y]
§15 Glossary: lines [X]–[Y]
```

**Section 4 — Feature Cross-Reference**
For each of the 15 features:
```
### Auth
Schema lines: [list specific line ranges]
PRD lines: [list specific line ranges]
Tables involved: users, students, teachers, staff, guests,
                 refresh_tokens, role_change_audit, programs
ADRs: ADR-001, ADR-006, ADR-008, ADR-010(superseded), ADR-015
Valkey namespaces: auth:role:{uid}, auth:lockout:{ip}, auth:refresh:{hash}
Build phase: G-0
Dependencies: none (first feature)
```

Repeat for: Auth, Campus Navigator, CMS/Modules, Announcements,
Live Q&A, AttendX (+ Feedback Gate + Student Mentor Attendance),
Clubs, Live Quiz, Admin Dashboard, Faculty Dashboard, Guest Access,
Event Documents, Content Access Tracking, Induction Marks, App Feedback,
Anti-Ragging Reporting (16 features total as of v4.3 — see below)

**For the actual day-by-day sequencing and parallel-stream assignment of
all 16 features, see `SEVEN_DAY_PLAN.md`** (added 2026-07-24, once the
project's timeline compressed from an estimated 9 weeks to 7 days) — this
list is the complete feature inventory; that document is the schedule.

**Note (v4.2, retargeted v4.3):** The "Announcements" feature entry now also covers
`direct_messages` (Gap A — recipient_id retargeted to users(id), any
authority to any user) and the new `advisory_group` audience value on
`announcements` (Gap B — faculty advisor group broadcast to its own
students, sourced from `students.faculty_advisor_group_id` — v4.3,
ADR-029; was `faculty_advisories` in v4.2). No new feature or table was
added — both changes extend existing tables — but the feature's schema
line range and ADR list (ADR-020, ADR-021, ADR-029) should be included when this
entry is built in Session 4. (Also new since v4.2: "Anti-Ragging
Reporting" — antiragging_reports table, ADR-040/048/050 — is now the
16th feature, scheduled in `SEVEN_DAY_PLAN.md` Day 6; not part of the
original 15-feature list since it postdates it, but no longer an
if/when-scheduled item.)

**Section 5 — ADR Index**
```
ADR-001: SIC not email [PENDING FILE — decision in context.md §9]
ADR-002: Biometric removed [PENDING FILE]
...
ADR-008: users split [FILE: decisions/adr_008.md]
...
ADR-015: Staff user type [PENDING FILE — decision in context.md §18.5]
ADR-016: student_field_edit_permissions removed — moved to backend config [FILE: SiliconInduction_DB_Schema_v4_2.md §9]
ADR-017: event_schedules/event_instances removed — no recurrence use case [FILE: SiliconInduction_DB_Schema_v4_2.md §9]
ADR-018: question_answers/question_answer_votes activated (multi-answer QnA) [FILE: SiliconInduction_DB_Schema_v4_2.md §9]
ADR-019: attendx_sessions.chk_session_mode CHECK constraint added [FILE: SiliconInduction_DB_Schema_v4_2.md §9]
ADR-020: direct_messages.recipient_id retargeted to users(id) — Gap A [FILE: SiliconInduction_DB_Schema_v4_2.md §9]
ADR-021: announcements gains faculty_advisor_id + 'advisory_group' audience — Gap B [FILE: SiliconInduction_DB_Schema_v4_2.md §9]
```

**Note:** ADR-016 through ADR-021 are currently documented only inline in the schema doc's §9 ADR Reference table (status "Decided" but no dedicated standalone file yet, same situation as ADR-001–007 before Session 7). If Session 7's scope is extended to also produce standalone files for ADR-016–021, add them to that session's file list and first-message instructions.

**First message:**
```
Read context.md fully. Then build MASTER_REFERENCE_INDEX.md.

Step 1: Scan SiliconInduction_DB_Schema_v4_2.md and output the start
and end line number of every section heading and every table definition
(#### tablename lines). Do this completely before writing any other section.

Step 2: Scan SiliconInduction_PRD_v1_7.md and output the start and end
line number of every ## section heading.

Step 3: Build the full MASTER_REFERENCE_INDEX.md using the four sections
described above. Use the line numbers from Steps 1 and 2.

Start with Step 1. Show me the complete line number extraction before
moving to Step 2.
```

**Deliverable:** `MASTER_REFERENCE_INDEX.md`

---

## SESSION 5 — TAD (Technical Architecture Document)

**Goal:** Single authoritative document describing HOW the system is built.
Answers: service boundaries, API patterns, Valkey usage, WebSocket protocols,
migration strategy, backup plan, deployment runbook.

**Session type:** Claude Pro chat

**Upload to this session:**
- `SiliconInduction_PRD_v1_7.md` (§6 System Architecture)
- `context.md` (Sections 2, 3, 4, 7, 11, 12)
- `SiliconInduction_DB_Schema_v4_2.md` (§6 Triggers, §7 Privileges, §8 Migration)
- Original infra files if available: Production_Plan.txt, Valkey_Setup.txt,
  Recovery.txt, backup_flow.md

**Sections to produce:**

1. System Overview — three surfaces, two databases, one VM
2. Infrastructure — Oracle ARM VM, Docker Compose service list and startup order,
   Cloudflare Tunnel, domains
3. Service Architecture
   - Bun + Hono: routing conventions, middleware stack, error shape
   - PgBouncer: transaction mode, pool sizing, why no SEQUENCE-based PKs
   - Valkey 9: 4 logical uses, key namespace registry (from _TRACKER.md),
     TTL policy, 512MB maxmemory, allkeys-lru, password-protected
   - Strapi v5 CE: silicon_cms DB, 9 content types, /api/cms/* proxy pattern,
     cms_permissions + cms_submissions bridge
   - Firebase: FCM, Storage path conventions, Crashlytics, App Distribution
4. API Design Patterns
   - Auth middleware: JWT → Valkey role cache (60s TTL)
   - Error response shape: {error, code, details?}
   - Pagination: cursor vs offset decisions
   - Optimistic locking (content_progress.version)
   - WebSocket protocol: Q&A events, Quiz session events (message shapes)
   - AttendX async write queue (Valkey → worker → Postgres)
5. Database Conventions
   - Two databases: silicon_app (Drizzle Kit) vs silicon_cms (Strapi)
   - Migration naming convention, transaction rules
   - Trigger list (6 triggers, updated 2026-07-24 for schema v4.3 —
     trg_programs_no_cycle and faculty_advisories_max15 both dropped,
     trg_fa_group_max_students added, trg_student_mentors_revoke_grants
     reworked into trg_fa_group_mentor_revoke_grants, see schema §6 — +
     pg_cron jobs with schedules. Note: chk_session_mode and
     chk_announcement_advisory_scope are CHECK constraints, not
     triggers — do not count them here)
   - Column-level privilege setup script structure
   - PostgreSQL tuning parameters
   - Backup strategy: daily pg_dump, weekly rclone → Google Drive
6. Feature-Specific Architecture
   - AttendX five-check pipeline (sequence diagram in text)
   - Quiz WebSocket session state machine
   - Campus Navigator two-level graph (outdoor/indoor bridge)
   - CMS content flow (Strapi → cms_submissions → approved → published)
7. Deployment Runbook
   - Docker Compose startup order
   - First-run checklist (pg_trgm, DB roles, privileges, seed data)
   - Health check endpoints

**First message:**
```
Read context.md fully, focusing on Sections 2, 3, 4, 7, 11, 12.
Then read PRD v1.7 §6 (System Architecture).
Write TAD.md section by section. Show each section for confirmation
before moving to the next. Start with Section 1 (System Overview).
```

**Deliverable:** `docs/TAD.md`

---

## SESSION 6 — SACD (Security & Access Control Document)

**Goal:** Single authoritative reference for every security decision.
Anyone touching auth, permissions, or data access reads this first.

**Session type:** Claude Pro chat

**Upload to this session:**
- `context.md` (Sections 8, 9, 18.5)
- `SiliconInduction_DB_Schema_v4_2.md` (§7 Privileges, §3.1 users/teachers/staff)
- `SiliconInduction_PRD_v1_7.md` (§8 NFRs)
- `decisions/adr_010_developer_role_flag.md` (superseded but has security rationale)

**Sections to produce:**

1. DB Role Hierarchy
   - developer_role, admin_role, app_role, notif_service_role
   - What each can and cannot do
2. Column-Level Privileges (complete table — all 6 privileged columns/
   tables as of 2026-07-24, updated from the original 4: fcm_token,
   staff_role, student_id, correct_option_id, password_hash (import_role,
   added 2026-07-24), antiragging_reports (v4.3, added 2026-07-24) — see
   SACD.md §2 for the authoritative current list)
3. Staff Table Security (ADR-015)
   - REVOKE INSERT/UPDATE FROM app_role on staff table
   - Only developer_role can create/modify staff accounts
   - All changes logged to role_change_audit
4. JWT Security
   - Access token: 15min, JWT_SECRET
   - Refresh token: 7 days, JWT_REFRESH_SECRET (different key)
   - Rotation, reuse detection, Valkey revocation
5. Argon2id Password Security
   - Parameters: memoryCost:65536, timeCost:3, parallelism:1
   - Why these parameters
   - Constant-time comparison
   - Rate limiting: 5 attempts/min per IP, 15-min lockout
6. AttendX Security
   - Five-check pipeline detail
   - HMAC signing (ATTENDX_HMAC_SECRET)
   - device_hash wire vs store protocol
   - Nonce atomicity (Valkey GETDEL)
7. Content Access Control
   - Role-based announcement/event creation (API-layer rules)
   - event_documents.released_at enforcement (server-side only, V-18)
   - student_mentor permissions (display only, no create)
8. AI Security (future)
   - SELECT-only SQL validation
   - Blocked table list (password_hash, refresh_tokens etc.)
   - Query logging before execution
9. Guest Security
   - Separate auth middleware
   - What guests can/cannot access
10. API Security
    - Rate limiting strategy per endpoint category
    - Magic bytes file validation
    - File upload allowlist (file_upload_policies table)

**First message:**
```
Read context.md Section 8 (Security Model) and Section 18.5 (Staff User Type)
fully. Then read PRD v1.7 §8 NFRs (V-01 through V-18).
Write SACD.md section by section. Show each section for confirmation.
Start with Section 1 (DB Role Hierarchy).
```

**Deliverable:** `docs/SACD.md`

---

## SESSION 7 — ADR Files (001–007, 015–025 — 18 files; scope extension resolved 2026-07-24)

**Goal:** Write all 18 missing ADR files. ADR-008 through ADR-014 already exist.
(**Resolved 2026-07-24** — this session's scope was originally just the 8
files below the first table; per `_BRIEFING.md` Q-1, extended to cover
ADR-016–021 and ADR-022–025 too, closing the gap where some ADRs had
standalone files and others were inline-only in the schema doc. ADR-016
onward already has full decision text written out — this session is a
formatting/consolidation pass into the ADR template for those, not fresh
authoring the way ADR-001–007 needs.)

**Session type:** Claude Pro chat

**Upload to this session:**
- `context.md` (Sections 9, 18.10)
- `SiliconInduction_DB_Schema_v4_2.md` (§9 ADR Reference, §8 "v4.1.1 → v4.2 Changes")
- `MASTER_REFERENCE_INDEX.md` (Section 5 — has the full current ADR list with exact source lines for 016-025)
- `skills/PDG-Sync/templates/adr_template.md`
- `decisions/adr_008_user_type_split.md` (as style reference)

**ADRs to write — batch 1 (original 8, source: context.md):**

| ADR | Decision Summary | Source in context.md |
|---|---|---|
| ADR-001 | SIC not email as auth identifier | Section 9 + Section 13 (SIC Format) |
| ADR-002 | Biometric removed from AttendX | Section 9 |
| ADR-003 | Oracle Cloud VM not college server (Hyderabad — corrected 2026-07-19, was Mumbai; see context.md §19) | Section 2, Section 19 |
| ADR-004 | Valkey 9 not Redis/Dragonfly/KeyDB | Section 2 (tech stack), Section 9 |
| ADR-005 | Firebase Storage not S3/Google Drive | Section 2, Section 9 |
| ADR-006 | Password reset via email deferred | Section 9 |
| ADR-007 | Biometric hash never stored | Section 9 |
| ADR-015 | Admin/Developer as separate staff user type (supersedes ADR-010) | Section 18.5 |

**ADRs to write — batch 2 (extension, source: schema doc §9 and §8's v4.1.1→v4.2 migration notes — NOT context.md, which predates all of these):**

| ADR | Decision Summary | Source in schema doc |
|---|---|---|
| ADR-016 | student_field_edit_permissions removed — moved to backend config allowlist | §9, §8 v4.1.1→v4.2 notes |
| ADR-017 | event_schedules/event_instances removed — no genuine recurrence use case | §9, §8 |
| ADR-018 | question_answers/question_answer_votes activated (multi-answer QnA) | §9, §8 |
| ADR-019 | attendx_sessions.chk_session_mode CHECK constraint added | §9, §8 |
| ADR-020 | direct_messages.recipient_id retargeted to users(id) — Gap A | §9, §8 |
| ADR-021 | announcements gains faculty_advisor_id + advisory_group audience — Gap B | §9, §8 |

**ADRs to write — batch 3 (added 2026-07-24, source: schema doc §9 rows added same day):**

| ADR | Decision Summary | Source |
|---|---|---|
| ADR-022 | AI model: Gemini 3.5 Flash, free tier | schema §9; context.md §20 |
| ADR-023 | Hosting platform: free tier only, no Railway | schema §9; context.md §20.2 |
| ADR-024 | uq_one_official_answer partial unique index — closes a concurrent-write race on question_answers.is_official | schema §9, §3.5 |
| ADR-025 | trg_student_mentors_revoke_grants added to schema §6 DDL — closes the mentor-revocation grant-cascade gap | schema §9, §6; BUSINESS_LOGIC.md §4.3 |

**First message:**
```
Read context.md Sections 9 and 18.10 fully.
Read SiliconInduction_DB_Schema_v4_2.md §9 (ADR Reference) and §8's
"v4.1.1 → v4.2 Changes" section fully.
Read adr_template.md to understand the required format.
Read adr_008_user_type_split.md as a style reference.

Write all 18 ADR files in order: ADR-001 through ADR-007, ADR-015,
ADR-016 through ADR-021, ADR-022 through ADR-025.

For ADR-015: status = "Decided (supersedes ADR-010)". Include
consequences section noting teachers.is_admin and teachers.is_developer
were REMOVED and moved to the staff table.

For ADR-016 through ADR-025: source from the schema doc, not context.md
— context.md predates all of these. Keep the same template rigor as the
batch-1 ADRs (Context/Decision/Alternatives/Consequences), don't
shorthand these just because the decision itself is already documented
elsewhere.

Show each ADR for confirmation before writing the next.
```

**Deliverables (18 files):**
- `decisions/adr_001_auth_username.md`
- `decisions/adr_002_biometric_drop.md`
- `decisions/adr_003_oracle_cloud_vm.md`
- `decisions/adr_004_valkey_not_redis.md`
- `decisions/adr_005_firebase_storage.md`
- `decisions/adr_006_password_reset_deferred.md`
- `decisions/adr_007_no_biometric_hash.md`
- `decisions/adr_015_staff_user_type.md`
- `decisions/adr_016_student_field_edit_removed.md`
- `decisions/adr_017_event_schedules_removed.md`
- `decisions/adr_018_question_answers_activated.md`
- `decisions/adr_019_chk_session_mode.md`
- `decisions/adr_020_direct_messages_retargeted.md`
- `decisions/adr_021_announcements_advisory_group.md`
- `decisions/adr_022_gemini_model.md`
- `decisions/adr_023_free_tier_hosting.md`
- `decisions/adr_024_official_answer_constraint.md`
- `decisions/adr_025_mentor_revocation_trigger.md`

---

## TRANSITION — Repo Creation & Claude Code Hand-off

*Formerly "SESSION 8 — Claude Project Setup." That session existed to
solve a problem this project no longer has: distributing files across
multiple free Claude accounts, each with its own upload limits, via
manually-configured Claude Projects with hand-written system prompts.
As of 2026-07-19, the institute is paying for a single Claude Pro
account — there's no more "which files go in which account" problem to
solve, and `PROJECT_SETUP.md` (Session 8's deliverable) is no longer
needed. This transition note replaces it.*

**What actually changes at this point:** everything through Session 7
(root files, MASTER_REFERENCE_INDEX.md, TAD.md, SACD.md, ADR files) is
still produced in **Claude Pro chat**, the same way Sessions 3-7 always
worked — just in one continuous account rather than juggling separate
free ones. The real transition happens *after* Session 7, once all
documentation is finished: that's the point where the project moves from
"a set of markdown files in a chat" to "a real repository," and Sessions
9-12 (previously "Build Task Project" sessions with per-session uploads)
become **Claude Code sessions working directly in that repo**.

**What to do at this point, once Sessions 3-7 are complete:**

1. **Create the repository** (GitHub, or wherever the project will live)
   — empty, just `git init` plus a `.gitignore` (Node/Bun + Python if
   any tooling scripts need it; `.env` excluded, `.env.example` included).
2. **Add every document produced in Sessions 1-7 to the repo directly**
   — `SiliconInduction_DB_Schema_v4_2.md` (content is v4.3 as of
   2026-07-24 — filename unchanged), `SiliconInduction_PRD_v1_7.md`,
   `context.md`, `SCHEMA_DESIGN_DECISIONS.md`, `BUSINESS_LOGIC.md`,
   `tasks.md` (this file), `_GLOSSARY.md`, `_TRACKER.md`, `_BRIEFING.md`,
   `_MANIFEST.md`, `MASTER_REFERENCE_INDEX.md`, `TAD.md`, `SACD.md`,
   `PRODUCTION_PLAN.md`, `RECOVERY.md`, `VALKEY_SETUP.md`,
   `PAID_DEPLOYMENT_PLAN.md`, `manual_steps.md`, `decisions.md` (the v4.3
   log — ADR-026–054, added 2026-07-24, not yet given standalone files),
   and `decisions/adr_*.md` (updated 2026-07-24 — 18 files: ADR-001–007,
   ADR-015–021, ADR-022–025; ADR-008–014 already existed as separate
   files from an earlier session) — into a `docs/` directory at the repo
   root. No manual "which project" decision needed; Claude Code reads
   whatever's in the repo.
3. **Open Claude Code in that repo.** No system prompt to hand-write —
   Claude Code reads `_BRIEFING.md` and `MASTER_REFERENCE_INDEX.md`
   directly from the filesystem when told to, the same way it would read
   any other file in the project. If a durable, repo-wide instruction is
   wanted (equivalent to what the old system prompts tried to encode —
   "read _BRIEFING.md first," "use BuildSafety before writing code"),
   that's a `CLAUDE.md` file at the repo root — Claude Code reads it
   automatically at the start of every session in that repo. A starting
   draft:
   ```markdown
   # CLAUDE.md

   Before any task: read docs/_BRIEFING.md.
   For any schema or PRD question: use docs/MASTER_REFERENCE_INDEX.md
   to find the relevant line range — don't read the entire schema or
   PRD file unless the task genuinely needs the whole thing.
   Before integrating any feature: read the BuildSafety skill's
   PRE-BUILD checklist.
   End every work session with a Session Output Note
   (docs/decisions/session_output_note.md as the template).
   Never make an architectural decision unilaterally — surface it and
   ask, the same discipline this project has followed throughout its
   documentation phase.
   ```
   This is a starting draft, not a final one — refine it once Claude Code
   is actually in use and it's clear what instructions are actually
   needed repeatedly versus assumed.
4. **Sessions 9-12 proceed as documented below**, with one change to
   read throughout: every "Upload to this session" list becomes "these
   files are already in the repo at `docs/...` — Claude Code reads them
   directly, no upload step." The task breakdowns, goals, and deliverables
   themselves are unchanged — only the mechanism for getting source
   material in front of Claude changed, not what each session does.

---

## SESSION 9 — Infrastructure: Docker Compose + Institute Server (was "Oracle VM" — see ADR-055, 2026-07-26)

**⚠ Not yet fully reworked for the server switch — flagging rather than
guessing.** Oracle Cloud is out (credit-card signup blocker, ADR-055);
switching to an institute-provided server. This session's Docker Compose
content below is still accurate for *what* gets containerized — that
doesn't change. What needs re-verification once institute IT provides
server details: resource limits (this session's scripts assumed Oracle's
4 OCPU/24GB), and whatever access process replaces Oracle's console
(SSH key setup, etc., wherever this session references it). See
`SEVEN_DAY_PLAN.md` Day 1 and `ADR-055`'s Open Questions for what's
still pending.

**Goal:** Running Docker Compose with all services healthy on Oracle VM.

**Session type:** Claude Code, in the repo

**Reference material (already in the repo — no upload needed):**
- `docs/context.md` (Sections 2, 3)
- `docs/TAD.md` (Section 2 Infrastructure, Section 3 Service Architecture,
  Section 7 Deployment Runbook)
- BuildSafety skill (however skills are made available in Claude Code —
  confirm the mechanism when this session starts; may differ from the
  Claude.ai skills system)

**Tasks:**

**9-A: Generate docker-compose.yml**
First message:
```
Read TAD.md Section 2 (Infrastructure) and Section 3 (Service Architecture).
Generate a complete docker-compose.yml for SiliconInduction with these services
in startup order: postgres, valkey, pgbouncer, strapi, api, dashboard, nginx,
cloudflared, prometheus, grafana, loki.

Include: named volumes, health checks, restart:unless-stopped for all services,
correct dependency order (depends_on with condition: service_healthy where possible).
Use Valkey 9-alpine. Use PostgreSQL 16-alpine.
```

**9-B: Generate DB setup scripts**
```
Generate three SQL scripts:
1. scripts/create_roles.sql — creates app_role, admin_role, developer_role,
   notif_service_role, import_role (import_role added 2026-07-24 — narrower
   role for the bulk-import worker only, see TAD.md Section 3) with correct
   GRANT/REVOKE sequences
2. scripts/column_privileges.sql — applies all 6 column/table-level REVOKE/GRANT
   statements from SACD.md Section 2 (updated 2026-07-24 from "5" — a new
   statement was added: REVOKE SELECT ON antiragging_reports FROM app_role
   entirely, v4.3/ADR-040/048. Count history: was 5 before ADR-015 for an
   unrelated reason — is_admin/is_developer on teachers were two separate
   privileged columns then — ADR-015 reduced it to 4 by consolidating those
   into staff_role; back to 5 when REVOKE UPDATE (password_hash) ON users
   FROM import_role was added; now 6 for antiragging_reports. See TAD.md
   Section 3 "Column-Level Privileges" and Section 5 "Column-Level
   Privilege Setup Script Structure")
3. scripts/seed_staff.sql — creates the initial developer staff accounts
   (Debansu and Sarthak) as users with user_type='staff' and staff_role='developer'
   [NOTE: Leave password_hash as a placeholder — fill manually with actual Argon2id hash]
```

**9-C: Generate .env.example**
```
Generate .env.example with all required environment variables from
context.md Section 12. Mark which are required vs optional.
Include format examples for FIREBASE_SERVICE_ACCOUNT (single-line JSON).
```

**9-D: First migration run checklist**
```
Generate the exact Bun commands and psql commands to:
1. Enable pg_trgm extension
2. Run Drizzle Kit migrations (bun run db:migrate)
3. Run create_roles.sql
4. Run column_privileges.sql
5. Run seed data
6. Verify: list all tables, check all services healthy
```

**Deliverables:**
- `docker-compose.yml`
- `scripts/create_roles.sql`
- `scripts/column_privileges.sql`
- `scripts/seed_staff.sql`
- `.env.example`
- `docs/FIRST_RUN_CHECKLIST.md`

---

## SESSION 10 — Infrastructure: Drizzle Schema + First Migration

**Goal:** All 67 active tables exist in the running PostgreSQL instance.
Drizzle Kit schema definitions written. Migration runs successfully.

**Session type:** Claude Code, in the repo

**Reference material (already in the repo — no upload needed):**
- `docs/SiliconInduction_DB_Schema_v4_2.md` (content is v4.3 as of 2026-07-24 — filename unchanged, see its own version header)
- `docs/MASTER_REFERENCE_INDEX.md` (Section 2 for line ranges — still
  worth reading targeted ranges rather than the whole file,
  even with no upload-size constraint; it's still the fastest way to
  find the right section)
- `docs/context.md` (Section 5 for complete table reference — historical v4.0 snapshot only, see its own forward-pointer note; use the schema doc for current state)
- `docs/TAD.md` (Section 5 Database Conventions)
- `docs/decisions.md` (the v4.3 restructuring — Faculty Advisor Groups, programs rebuild, etc. — read this if a table's shape looks unfamiliar relative to older docs)

**Tasks — build Drizzle schema group by group:**

For each group, read the relevant line range from the schema doc using
MASTER_REFERENCE_INDEX.md Section 2, then write the Drizzle schema file.

```
db/schema/
├── 01_enums.ts          — all 29 ENUM definitions (v4.3 adds degree_level,
│                          event_mode; drops dept_code)
├── 02_auth.ts           — users (incl. email — new in v4.3, ADR-034),
│                          students, teachers (incl. is_advisor_head — new
│                          in v4.3, ADR-032; employee_id DROPPED, ADR-033),
│                          staff, guests, refresh_tokens, role_change_audit,
│                          programs (REBUILT in v4.3 — degree/branch replace
│                          program_code/dept_code/parent_id, see ADR-043/044/053)
├── 03_subroles.ts       — faculty_advisor_groups (v4.3 — REPLACES
│                          faculty_advisories + student_mentors, ADR-026),
│                          class_representatives, event_volunteers,
│                          semester_advance_log
│                          (student_field_edit_permissions REMOVED in v4.2 —
│                          policy moved to backend STUDENT_EDITABLE_FIELDS config.
│                          faculty_advisories/student_mentors ARCHIVED in v4.3,
│                          not dropped — renamed _archive, not app-referenced,
│                          don't include in this file, but don't lose them either)
├── 04_campus.ts         — all 13 campus_* tables (campus_nodes gains
│                          description — new in v4.3, ADR-039)
├── 05_events.ts         — events (incl. series_label, auto_publish_at,
│                          reminder_mins; mode — new in v4.3, ADR-036;
│                          primary_location_id — renamed from location_id
│                          in v4.3, ADR-054), event_documents,
│                          faculty_advisor_group_rooms (new in v4.3, ADR-031),
│                          attendance, session_feedback, speakers, event_speakers
│                          (event_schedules, event_instances REMOVED in v4.2 —
│                          no rule-based recurrence use case; see ADR-017)
├── 06_qna.ts            — qna_boards, questions, question_votes,
│                          question_answers, question_answer_votes
│                          (question_answers/question_answer_votes ACTIVATED
│                          in v4.2 — were deferred; see ADR-018. questions.answer/
│                          answered_by/answered_at are deprecated read-only columns —
│                          include them in the schema file but do not write to them)
├── 07_content.ts        — content_progress, content_access_log,
│                          cms_permissions, cms_submissions, announcements
│                          (faculty_advisor_group_id — v4.3, retargeted from
│                          faculty_advisor_id, ADR-029),
│                          notification_log, notifications,
│                          notification_preferences, static_content_versions
├── 08_community.ts      — clubs (program_id DROPPED in v4.3, ADR-038), club_members
├── 09_attendx.ts        — attendx_sessions (incl. chk_session_mode CHECK,
│                          relaxed in v4.3 for group-scoped event sessions,
│                          ADR-051; faculty_advisor_group_id — v4.3, retargeted
│                          from faculty_advisor_id, ADR-029), attendx_nonce_log,
│                          attendx_disputes, attendx_overrides,
│                          attendx_scan_summary, session_display_grants
├── 10_quiz.ts           — quiz_questions, quiz_sessions,
│                          quiz_session_questions, quiz_participants,
│                          quiz_answers
├── 11_system.ts         — app_versions, app_feedback, direct_messages
│                          (recipient_id retargeted to users(id) in v4.2,
│                          ADR-020 — no longer student-only),
│                          data_import_jobs, file_upload_policies,
│                          induction_marks, antiragging_reports (new in v4.3,
│                          ADR-040 — see its own REVOKE SELECT privilege,
│                          Session 9-B), ai_query_log (promoted from deferred
│                          in v4.3, ADR-037 — no schema change from its
│                          original design)
└── 12_deferred.ts       — 9 deferred tables (was 10 — ai_query_log promoted
                           to active above, see 11_system.ts)
```

**Critical rules for Drizzle schema:**
- No pgEnum name conflicts — prefix all ENUMs with table/domain context
- Use pgTable() not sql`` for all definitions
- All UUID fields: uuid() with .$defaultFn(() => generateUUID())
  (gen_uuidv7 via custom function, gen_random_uuid for operational tables)
- All GENERATED columns: use .generatedAlwaysAs() syntax
- PARTIAL unique indexes: use .unique() with .where() clause
- Column-level privileges NOT in Drizzle schema — applied via SQL scripts

**First message:**
```
Read MASTER_REFERENCE_INDEX.md Section 2 to find the line ranges for
Group ① Identity & Auth in schema v4.2.
Read only those lines from SiliconInduction_DB_Schema_v4_2.md.
Write db/schema/01_enums.ts and db/schema/02_auth.ts as Drizzle ORM
TypeScript schema files.

Rules:
- Import from 'drizzle-orm/pg-core'
- Use pgEnum for all ENUMs defined in 01_enums.ts
- Use pgTable for all tables
- No SEQUENCE-based defaults (PgBouncer transaction mode)
- Export all table definitions as named exports

Show 01_enums.ts first for confirmation, then 02_auth.ts.
```

**Continue for each group** with the same pattern: read line range → write schema file → confirm → next group.

**After all schema files written:**
```
Generate drizzle.config.ts for Drizzle Kit:
- dialect: 'postgresql'
- schema: './db/schema/*'
- out: './db/migrations'
- dbCredentials from DATABASE_URL env var

Then provide the command to run the first migration:
bun run drizzle-kit generate && bun run drizzle-kit migrate
```

**Deliverables:**
- `db/schema/*.ts` (12 schema files)
- `drizzle.config.ts`
- First migration file in `db/migrations/`

---

## SESSION 11 — Infrastructure: Triggers + Seed Data

**Goal:** All 6 triggers active (updated 2026-07-24 for schema v4.3 — see schema §6). DB roles and privileges applied.
Seed data loaded (programs, test users, file_upload_policies).

**Session type:** Claude Code, in the repo

**Reference material (already in the repo — no upload needed):**
- `docs/SiliconInduction_DB_Schema_v4_2.md` (§6 Triggers section — use line range from MASTER_REFERENCE_INDEX; content is v4.3 as of 2026-07-24)
- `docs/MASTER_REFERENCE_INDEX.md`
- `docs/context.md` (Section 8 — Triggers list, updated 2026-07-24 to match schema §6)
- `docs/TAD.md` (Section 5 — same trigger list, also current)
- `docs/SACD.md`
- `scripts/create_roles.sql` (from Session 9)
- `scripts/column_privileges.sql` (from Session 9)

**Tasks:**

**11-A: Write trigger SQL file**
```
db/triggers/triggers.sql — all 6 triggers (updated 2026-07-24 for schema
v4.3 — was 7. trg_programs_no_cycle DROPPED along with programs.parent_id
(ADR-053); faculty_advisories_max15 DROPPED along with the faculty_advisories
table itself, archived (ADR-026) — replaced by trg_fa_group_max_students.
trg_student_mentors_revoke_grants REWORKED into trg_fa_group_mentor_revoke_grants
when the faculty_advisor_groups restructuring removed the student_mentors
table it originally watched — same slot, new name/logic, see schema §6 for
the full SQL. trg_prevent_self_elevation is still NOT in this list — removed
post-ADR-015, nothing left for it to guard against.):
1. trg_progress_no_downgrade
2. trg_content_progress_score_check (renamed from trg_module_score)
3. trg_announcement_expiry
4. trg_attendx_session_updated
5. trg_fa_group_max_students (replaces faculty_advisories_max15)
6. trg_fa_group_mentor_revoke_grants (replaces trg_student_mentors_revoke_grants)

Also write pg_cron job setup SQL:
- Every 5min: expire announcements
- Every 5min: events status transitions
- Every 30 days: clean attendx_nonce_log
```

**11-B: Write seed data**
```
db/seeds/
├── seed_programs.ts     — Silicon University's 15 real programs (degree +
│                          branch per the institute's Degree/Branch/Program/
│                          Program_Type/Duration table, v4.3 — dept_code no
│                          longer exists, do not seed it)
│                          Include duration_years for each program
├── seed_file_policies.ts — file_upload_policies rows for all 6 categories
│                          (module_resource, speaker_avatar, floor_map,
│                          cms_asset, quiz_attachment, import_export)
├── seed_static_versions.ts — initial static_content_versions rows
│                          (handbook_2024, grading_scale, attendance_rules)
└── seed_staff.ts        — developer accounts (Debansu, Sarthak)
                           NOTE: password_hash left as placeholder
```

**11-C: Write db:seed script in package.json**
```json
"scripts": {
  "db:migrate": "drizzle-kit migrate",
  "db:seed": "bun run db/seeds/seed_programs.ts && bun run db/seeds/seed_file_policies.ts && bun run db/seeds/seed_static_versions.ts && bun run db/seeds/seed_staff.ts",
  "db:setup": "bun run db:migrate && bun run db:setup:triggers && bun run db:setup:roles && bun run db:seed"
}
```

**11-D: Health check endpoint**
```
src/routes/health.ts
GET /api/health → {
  status: 'ok',
  timestamp: ISO string,
  db: 'ok' | 'error',
  valkey: 'ok' | 'error',
  version: string (from package.json)
}
```

**Deliverables:**
- `db/triggers/triggers.sql`
- `db/seeds/seed_programs.ts`
- `db/seeds/seed_file_policies.ts`
- `db/seeds/seed_static_versions.ts`
- `db/seeds/seed_staff.ts`
- Updated `package.json` scripts
- `src/routes/health.ts`

---

## SESSION 12 — First Feature Build: Auth (G-0)

**Goal:** Complete auth system working end-to-end. Every other feature depends on this.

**Session type:** Claude Code, in the repo
**Skill:** BuildSafety — run its PRE-BUILD checklist first (confirm how
skills are invoked in Claude Code when this session starts; the
mechanism may differ from Claude.ai's skill system).

**Reference material (already in the repo — no upload needed):**
- `docs/_BRIEFING.md`
- `docs/MASTER_REFERENCE_INDEX.md`
- `docs/context.md` (Section 8 Security Model for Argon2id/JWT details)
- `docs/SACD.md` (Sections 3, 4, 5 — JWT, password, rate limiting)
- `docs/TAD.md` (Section 3 Service Architecture — Bun/Hono patterns)
- FDS reference summary (if available by this point)

**Session start — simplified from the old multi-account ritual.** The
original 3-message ritual below existed because every new Claude Project
session started with zero context and had to be manually re-oriented.
Claude Code working in the actual repo doesn't have that problem — it
can read any file directly when asked. A single instruction is enough:
```
Read docs/_BRIEFING.md, then docs/MASTER_REFERENCE_INDEX.md's Auth
feature entry (Section 4) to find the Auth line ranges in the schema
and PRD. Read those ranges from docs/SiliconInduction_DB_Schema_v4_2.md
and docs/SiliconInduction_PRD_v1_7.md. Then run BuildSafety's PRE-BUILD
checklist for the Auth feature before writing any code.
```
If a `CLAUDE.md` file was set up at the repo root (see the Transition
section above), most of this is already standing instruction and doesn't
need repeating each session — confirm what's already covered before
re-stating it.

**Feature Ticket List (generated at start of this session):**

Ask Claude to generate the FTL for Auth before coding:
```
Generate the Feature Ticket List for Auth (G-0).
Format each ticket as:
  AUTH-NNN: [title]
  Files: [which files to create/modify]
  Task: [what to implement]
  Acceptance: [how to verify it works]

Cover: Drizzle schema verification, DB roles setup, Argon2id hashing utility,
JWT issue/verify utilities, POST /auth/register, POST /auth/login,
POST /auth/refresh, POST /auth/logout, PATCH /admin/users/:id/reset-password,
Valkey role cache middleware, rate limiting middleware, Bun route setup.
```

**Deliverables:**
- `src/lib/argon2.ts` — Argon2id hash/verify with exact parameters
- `src/lib/jwt.ts` — access + refresh token issue/verify
- `src/middleware/auth.ts` — JWT → Valkey role cache → DB revalidation
- `src/middleware/rateLimit.ts` — per-IP rate limiting via Valkey
- `src/routes/auth.ts` — all 5 auth endpoints
- Auth FTL tickets (AUTH-001 through AUTH-NNN)

**After this session: run POST-BUILD verification from BuildSafety SKILL.md.**

---

## DOCUMENT STATE (as of 2026-07-19, mid-Session 5/pre-Session 6)

```
docs/
├── SiliconInduction_DB_Schema_v4_2.md     ✅ complete
├── SiliconInduction_PRD_v1_7.md           ✅ complete
├── context.md                              ✅ complete — corrected 2026-07-19:
│                                              §8 Security Model updated to match
│                                              ADR-015/schema §6 (no longer stale);
│                                              §19/§20 dated correction sections
│                                              added for the institution location/
│                                              region and Gemini model fixes
├── SCHEMA_DESIGN_DECISIONS.md              ✅ complete — 12 sections incl. formal
│                                              1NF–5NF audit
├── BUSINESS_LOGIC.md                       ✅ complete — growing document; has an
│                                              Open Items tracker (§8) for not-yet-
│                                              built items (mentor-revocation trigger,
│                                              staff live-QR gap, pg_trgm verification
│                                              for the paid deployment plan)
├── PRODUCTION_PLAN.md                      ✅ complete — converted from an uploaded
│                                              Production_Plan.txt, corrected for
│                                              current architecture (Hyderabad region,
│                                              React/Vite not Next.js, Valkey 9, etc.)
├── RECOVERY.md                             ✅ complete — converted from uploaded
│                                              Recovery.txt, corrected (Argon2id
│                                              parallelism, team roster, domain)
├── VALKEY_SETUP.md                         ✅ complete — converted from uploaded
│                                              Valkey_Setup.txt, corrected (version,
│                                              namespaced key convention)
├── PAID_DEPLOYMENT_PLAN.md                 ✅ complete, NOT ACTIVE — AWS Lightsail
│                                              (compute + managed database) alternative
│                                              to PRODUCTION_PLAN.md, for a separate
│                                              repo branch if the free-tier plan is
│                                              ever reconsidered. One open verification
│                                              item: pg_trgm on Lightsail (§2.4)
├── _GLOSSARY.md                            ✅ complete (Session 3)
├── _BRIEFING.md                            ✅ complete (Session 3)
├── _TRACKER.md                             ✅ complete (Session 3)
├── _MANIFEST.md                            ✅ complete (Session 3) — Section E/F are
│                                              the live open-items/CR tracker; check
│                                              here first for current known gaps
├── MASTER_REFERENCE_INDEX.md              ✅ complete (Session 4)
├── TAD.md                                  ✅ complete, all 7 sections (Session 5)
├── SACD.md                                 ⏳ NEXT — Session 6
├── FIRST_RUN_CHECKLIST.md                 ⏳ Session 9 (Claude Code)
├── AUDIT_REPORT_Phase0.md                 ✅ (existing, pre-dates this session log)
│
├── decisions/
│   ├── adr_001 through adr_007 + adr_015  ⏳ Session 7
│   ├── adr_016 through adr_021             ⏳ Session 7 (OPTIONAL scope extension —
│   │                                          see note in Session 7 section;
│   │                                          not part of the original 8-ADR scope)
│   └── adr_008 through adr_014            ✅ (existing)
│
└── audits/
    └── AUDIT_REPORT_Phase0.md             ✅ (existing)

codebase/  (exists only after the repo is created — see the TRANSITION
            section above. Everything below is built via Claude Code,
            working directly in this repo, not via chat-session uploads.)
├── docker-compose.yml                      Session 9
├── .env.example                            Session 9
├── drizzle.config.ts                       Session 10
├── db/schema/*.ts (12 files)              Session 10
├── db/migrations/ (first migration)       Session 10
├── db/triggers/triggers.sql               Session 11
├── db/seeds/*.ts (4 files)               Session 11
├── scripts/create_roles.sql               Session 9
├── scripts/column_privileges.sql          Session 9
└── src/
    ├── lib/argon2.ts                       Session 12
    ├── lib/jwt.ts                          Session 12
    ├── middleware/auth.ts                  Session 12
    ├── middleware/rateLimit.ts             Session 12
    └── routes/auth.ts                      Session 12
```

---

## QUICK REFERENCE — FIRST MESSAGE FOR EACH SESSION

*Sessions 3-7: Claude Pro chat, same "first message" pattern as before —
just one continuous account now instead of juggling separate free ones.
Sessions 9-12: Claude Code, working directly in the repo — "first
message" here means the first instruction given to Claude Code in that
repo, not an upload+prompt combination.*

| Session | First line of first message |
|---|---|
| 3 | "Read context.md fully. Then create _GLOSSARY.md from schema v4.2 §15 and PRD v1.7 §15..." |
| 4 | "Read context.md fully. Scan schema v4.2 and output line numbers for every section and table..." |
| 5 | "Read context.md Sections 2,3,4,7,11,12. Read PRD v1.7 §6. Write TAD.md section by section..." |
| 6 | "Read context.md Section 8 and 18.5. Read PRD v1.7 §8 NFRs. Write SACD.md section by section..." |
| 7 | "Read context.md Sections 9 and 18.10. Read adr_template.md and adr_008.md as reference. Write ADR-001..." |
| *(repo transition — see TRANSITION section above; create the repo, add docs/, open Claude Code)* | |
| 9 | "Read docs/TAD.md Sections 2, 3, 7. Generate docker-compose.yml with all services in correct startup order..." |
| 10 | "Read docs/MASTER_REFERENCE_INDEX.md Section 2 for Group ① line ranges. Read those lines from docs/SiliconInduction_DB_Schema_v4_2.md. Write db/schema/01_enums.ts..." |
| 11 | "Read docs/MASTER_REFERENCE_INDEX.md for the triggers section line range. Read those lines. Write db/triggers/triggers.sql..." |
| 12 | "Read docs/_BRIEFING.md. Read docs/MASTER_REFERENCE_INDEX.md Section 4 — Auth entry only. Run BuildSafety's PRE-BUILD checklist..." |
