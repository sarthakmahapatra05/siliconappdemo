# SiliconInduction — Complete Context Document
**Captured from:** Long-running design session (schema, PRD, skills, architecture)
**Date captured:** 2026-07-11
**Purpose:** Continuity document — read this at the start of any new session
**Author:** Debansu (decisions) + Claude (documentation)

---

## 1. Project Identity

**Name:** SiliconInduction
**Type:** Smart Campus Induction App for Silicon University, Bhubaneswar, Odisha (formerly Silicon Institute of Technology (SIT) — renamed to Silicon University in 2024; both names may appear in older materials, but "Silicon University" is current)
**Kind:** Final-year B.Tech CSE project
**Team:** Debansu (lead, sole account owner) · Sarthak
**Note:** Arunanshu was originally on the team but is no longer part of the project.

**What it does:**
Replaces paper-based induction processes with three integrated surfaces:
1. Flutter Android app — students: schedules, campus nav, Q&A, AttendX, quiz
2. React (Vite) Admin Dashboard — system management, data ops, oversight
3. React (Vite) Faculty Incharge Dashboard — club/cell-scoped management

**Target scale:** 1000–2000 students on induction day
**Monthly cost:** $0 (Oracle Free + Firebase free tiers)
**Google Play one-time:** $25

---

## 2. Tech Stack (Locked)

| Service | Version | Purpose | Notes |
|---|---|---|---|
| PostgreSQL | 16-alpine | Primary DB (silicon_app) | Drizzle Kit migrations |
| Valkey | 9-alpine | Cache · Nonce · PubSub | Redis-compatible, password-protected, 512MB, allkeys-lru |
| PgBouncer | Latest | Connection pooler | Transaction mode, 500 client → 20 real connections |
| Bun | Latest | Backend runtime | Hono HTTP framework |
| Drizzle ORM | ^0.29 | Type-safe queries | No SEQUENCE-based PKs — PgBouncer transaction mode incompatible |
| Drizzle Kit | ^0.20 | Migrations | Files in db/migrations/ |
| Strapi | v5 CE | CMS | silicon_cms DB (separate from silicon_app), :1337 |
| React (Vite) | Latest | Dashboards | PWA-installable via vite-plugin-pwa |
| Flutter | Latest | Mobile app | Android only (v1) |
| Nginx | Alpine | Reverse proxy | /api/, /ws/, /cms/ — no file serving (Firebase Storage handles it) |
| Cloudflare Tunnel | cloudflared | External HTTPS | No open ports. Free. |
| Firebase FCM | HTTP v1 | Push notifications | Free at institute scale |
| Firebase Storage | asia-south1 | File storage | 5GB free. Direct download (backend not in path) |
| Firebase Crashlytics | — | Crash reporting | Free |
| Firebase Analytics | — | Usage metrics | Free |
| Firebase App Distribution | — | APK distribution | Testing + faculty |
| Gemini 3.5 Flash | — | AI features | Free tier. Corrected 2026-07-19 from Gemini 1.5 Flash, which is fully shut down — see §20. Phase G-8+. |
| Oracle Cloud ARM VM | ap-hyderabad-1 | Compute | 4 OCPU, 24GB RAM, 200GB storage, PERMANENT free |
| Prometheus + Grafana + Loki | Latest | Monitoring | Metrics, dashboards, log aggregation |

**Why Hyderabad not Mumbai (corrected 2026-07-19 — see also §19):** The
institute is Silicon University, Bhubaneswar, Odisha — NOT Pune. This
section originally assumed a Pune location and recommended Mumbai on that
basis; that assumption was wrong. Verified straight-line distance from
Bhubaneswar: Oracle Hyderabad (ap-hyderabad-1) ~837km vs. Oracle Mumbai
(ap-mumbai-1) ~1362km — Hyderabad is substantially closer. Oracle Cloud
Always Free tenancies are locked to one home region at signup with no
transfer path afterward, so this must be decided correctly before
provisioning (see §19 for the full decision record, including why Firebase
stays on Mumbai/asia-south1 despite the VM moving to Hyderabad — Google
Cloud has no Hyderabad region; Mumbai and Delhi/asia-south2 are the only
two India options for Firebase, and Mumbai is the better of those two).
Exact millisecond latency figures should be measured after the VM is
actually provisioned, not assumed — the ~5-8ms/~18-25ms figures in the
original version of this section were unverified estimates and have been
removed rather than reused with the corrected city, since they may not
hold for the new distances.

**Why Valkey not Redis:** Same protocol, same clients, Linux Foundation maintained,
truly free (not BSL-licensed), version 9 available.

**Why React (Vite) not Next.js:** Dashboards are internal admin tools (no SEO need),
simpler deployment (static build served by Nginx), no server-component complexity,
easier to maintain at small team scale.

**Why Oracle Cloud not college server:** College server had IT dept dependency,
firewall constraints, shared infrastructure risk. Oracle Free is permanent ($0),
4 OCPU/24GB, independent uptime.

---

## 3. Infrastructure Details

**Deployment:** Everything in Docker Compose on Oracle ARM VM.
**External access:** Cloudflare Tunnel (cloudflared container in Compose).
**Domains:**
- api.siliconinduction.in → Bun API
- dashboard.siliconinduction.in → Faculty Dashboard (React)
- admin.siliconinduction.in → Admin Dashboard (React)
- cms.siliconinduction.in → Strapi

**Firebase Storage path conventions:**
- /modules/ — Strapi module resources
- /maps/ — Campus floor plan SVGs
- /speakers/ — Speaker avatars
- /clubs/logos/ — Club logos
- /clubs/banners/ — Club banners
- /import-export/ — Admin bulk import/export files

**Valkey configuration:**
- requirepass [password]
- maxmemory 512mb
- maxmemory-policy allkeys-lru
- save 60 1 (persistence)
- Connection string: redis://:PASSWORD@valkey:6379

**PostgreSQL tuning (from Recovery.txt):**
- shared_buffers = 6GB
- effective_cache_size = 18GB
- max_connections = 100

**Backup strategy (from backup_flow.md):**
- Daily: pg_dump on VM, 7-day rolling retention
- Weekly: rclone → Google Drive
- FCM alert on backup failure
- Git for code (branches: main, staging, develop)

**PgBouncer rule:** Never use SEQUENCE-based PKs. Always use
gen_uuidv7() (for identity tables) or gen_random_uuid() (for operational tables).
SEQUENCE calls require connection-level state, incompatible with transaction mode.

---

## 4. Two Database Architecture

**silicon_app** (Drizzle Kit managed):
- All student/teacher/auth/operational data
- 67 active + 10 deferred tables (updated 2026-07-24 for schema v4.3 —
  was 65+10; see SiliconInduction_DB_Schema_v4_2.md header for the
  authoritative count. v4.3 is pending institute confirmation — see
  decisions.md)
- Owned by the Bun backend

**silicon_cms** (Strapi managed):
- 9 content types (see Section 7 — corrected 2026-07-19, was 8; club-page
  added when Clubs gained rich Strapi-backed content)
- Separate PostgreSQL service
- Owned by Strapi v5 CE
- ADR-009: Strapi owns content authoring; silicon_app owns progress tracking

The bridge between them:
- cms_permissions (which teacher can submit which content type)
- cms_submissions (approval workflow audit trail)
- content_progress (student progress, uses content_ref_id TEXT = Strapi document_id)
- No cross-database FK — intentional to preserve DB isolation

---

## 5. Complete v4.0 Schema Summary

**⚠ Added 2026-07-24 — this entire section is a historical v4.0 snapshot, now stale in its specifics.** The counts below (51/12/63, 29 ENUMs, 51+ indexes) are the v4.0 baseline and were never updated when the schema moved to v4.1/v4.2/v4.3, unlike §4 above (which was corrected in place). **Current, authoritative counts: 67 active + 10 deferred = 77 tables (+ 2 archived), 29 active ENUMs — see the schema doc's own header (SiliconInduction_DB_Schema_v4_2.md §1/§2), or §18/§19/§20 below for the delta history.** (Note: schema doc is v4.3 as of 2026-07-24, pending institute confirmation — see decisions.md.) This section is kept as-is for its historical value (what v4.0 looked like before the v4.1/v4.2/v4.3 deltas), not as a current reference — do not cite the numbers immediately below as today's state.

**Version:** 4.0 (major redesign from v3.7)
**Active tables:** 51
**Deferred tables:** 12
**Grand total:** 63
**ENUMs:** 29 active (2 retired: user_role, location_type)
**Indexes:** 51+

### Group ① Identity & Auth (7 active + 1 deferred)

**users** (base — all user types share this)
- id UUID PK gen_uuidv7()
- username VARCHAR(30) NOT NULL UNIQUE — institute SIC, opaque, never parsed
- password_hash TEXT — Argon2id (memoryCost:65536, timeCost:3, parallelism:1)
- mobile_number VARCHAR(15) NOT NULL — E.164
- user_type user_type NOT NULL — 'student'|'teacher'|'guest'
- is_active BOOLEAN NOT NULL DEFAULT TRUE
- fcm_token TEXT NULL — col-level privilege: REVOKE SELECT FROM app_role
- last_login_at, last_seen_at, created_at, updated_at

**students** (1-to-1 with users WHERE user_type='student')
- user_id UUID PK FK→users CASCADE
- display_name VARCHAR(100) NOT NULL
- batch_year SMALLINT NOT NULL — e.g. 2024. Seeded independently, NOT parsed from SIC
- batch_year_end SMALLINT NOT NULL — batch_year + programs.duration_years, stored at seeding
- section VARCHAR(10) NULL — e.g. 'H'. Institute-seeded.
- roll_number SMALLINT NULL — numeric (1-150). Institute-seeded.
- semester SMALLINT NOT NULL DEFAULT 1 — admin-incremented via semester_advance_log
- program_id UUID NULL FK→programs SET NULL
- gender VARCHAR(20) NULL CHECK (IN ('male','female','other','prefer_not_to_say'))
- is_hostelier BOOLEAN NULL
- faculty_advisor_id UUID NULL FK→teachers(user_id) SET NULL
- is_profile_completed BOOLEAN NOT NULL DEFAULT FALSE
- profile_completed_at TIMESTAMPTZ NULL

**teachers** (1-to-1 with users WHERE user_type='teacher')
- user_id UUID PK FK→users CASCADE
- display_name VARCHAR(100) NOT NULL
- employee_id VARCHAR(20) NULL UNIQUE — nullable, may differ from SIC
- program_id UUID NULL FK→programs SET NULL — their department
- designation VARCHAR(150) NULL
- is_hod BOOLEAN NOT NULL DEFAULT FALSE
- is_faculty_incharge BOOLEAN NOT NULL DEFAULT FALSE
- is_faculty_advisor BOOLEAN NOT NULL DEFAULT FALSE
- is_admin BOOLEAN NOT NULL DEFAULT FALSE — col-level: REVOKE UPDATE FROM app_role
- is_developer BOOLEAN NOT NULL DEFAULT FALSE — col-level: REVOKE UPDATE FROM admin_role; GRANT to developer_role ONLY; NEVER in API response
- is_profile_completed BOOLEAN NOT NULL DEFAULT FALSE
- CONSTRAINT: CHECK (NOT is_developer OR is_admin)
- TRIGGER: trg_prevent_self_elevation

**guests** (1-to-1 with users WHERE user_type='guest')
- user_id UUID PK FK→users CASCADE
- name VARCHAR(100) NOT NULL
- location, organisation, purpose (CHECK: parent/industry/media/alumni/prospective_student)
- batch_year_interest SMALLINT NULL
- is_profile_completed BOOLEAN NOT NULL DEFAULT FALSE

**programs** (departments/courses)
- duration_years SMALLINT NOT NULL DEFAULT 4 — used to compute batch_year_end
- degree degree_level, branch VARCHAR (v4.3 — replaces program_code/dept_code, see decisions.md ADR-043/044)
- program_type: ug/pg/phd (v4.3 — now GENERATED from degree)
- ~~dept_code~~, ~~parent_id~~ — both DROPPED v4.3 (ADR-044, ADR-053)

**refresh_tokens** — 7-day expiry (extended during induction), rotation on every use
**role_change_audit** — logs change_type (is_admin_grant/revoke, etc.) + old/new value
**password_reset_tokens** ◇ DEFERRED — email not provisioned

### Group ② Sub-roles & Relationships (5 active)

**faculty_advisories** — teacher↔student advisory
- UNIQUE (partial): uq_active_advisor ON (student_id, academic_year) WHERE revoked_at IS NULL
- Max 15 students per teacher per academic_year (trigger)
- academic_year SMALLINT (start year, e.g. 2024 = AY 2024-25)

**class_representatives** — one CR per section per year
- UNIQUE (program_id, section, academic_year)

**event_volunteers** — student+event volunteer
- UNIQUE (student_id, event_id)

**student_field_edit_permissions** — admin grants per-field edit access
- PRIMARY KEY (student_id, field_name)

**semester_advance_log** — immutable audit of batch-wide semester increments

### Group ③ Campus Structure (13 active — replaces 4 old tables)

**Dropped:** locations, floor_maps, location_nodes, location_edges

**campus_nodes** — UUID PK (ADR-011), name TEXT UNIQUE, is_accessible, placed GENERATED
**campus_floor_nodes** — FK→campus_nodes, FK→campus_floor_assets, placed GENERATED
**campus_floor_assets** — storage_type ENUM (file/legacy-svg/file-pending), Firebase Storage URL
**campus_edges** — node_a/node_b UUID FKs, canonical ordering (node_a < node_b by UUID string)
**campus_floor_edges** — floor_node_a/b, stairwell_node FK→campus_nodes (bridge to outdoor graph)
**campus_edge_preferences** — sparse per-edge weight overrides (preference, preference_floor, preference_locked)
**campus_floor_edge_costs** — per-floor-edge cost override
**campus_edge_shapes** — bend_points JSONB for curved path rendering
**campus_floor_edge_shapes** — same for floor edges
**campus_floor_permissions** — is_public flag, future role-based columns
**campus_locked_routes** — path JSONB (ordered array of campus_node UUIDs)
**campus_resume_nav** — user_id FK→users, session_data JSONB, expires_at GENERATED (12hr)
**campus_route_optimizations** — audit log for POST /admin/campus/optimize-routes

### Group ④ Induction Events (7 active)

**events** — added: club_id FK→clubs, schedule_id FK→event_schedules, location_id FK→campus_nodes (not old locations)
**event_schedules** ◆ NEW — recurrence_type ENUM, recurrence_rule JSONB, auto_publish_at, reminder_mins SMALLINT[]
**event_instances** ◆ NEW — one row per occurrence of recurring event, UNIQUE(schedule_id, instance_number)
**attendance** — user_id FK→students, is_hostelier BOOLEAN (denormalized at scan time), advisor_id (denormalized), session_feedback_id ON DELETE RESTRICT
**session_feedback** — user_id FK→students, rating CHECK(1-5), UNIQUE(session_id, user_id)
**speakers** — avatar_url Firebase Storage, linkedin_url, user_id FK→users NULL (external speakers have no account)
**event_speakers** — composite PK (event_id, speaker_id), role_label

### Group ⑤ QnA (3 active + 2 deferred)

**qna_boards** ◆ NEW — board_type ENUM (college/club/batch/event/schedule/standalone)
- event_id, schedule_id, club_id, batch_year — exactly one set per board_type (CHECK constraint)
- Auto-created when events.is_live_session=TRUE

**questions** — board_id FK→qna_boards (replaces event_id), tags TEXT[] GIN-indexed, student_id col-level privilege
**question_votes** — user_id FK→users, API enforces student/teacher only (not guests)
**question_answers** ◇ DEFERRED — multi-answer model, is_official boolean
**question_answer_votes** ◇ DEFERRED

### Group ⑥ Content & CMS Bridge (8 active)

**content_progress** — replaces module_progress. content_type ('strapi_module'|'quiz'), content_ref_id TEXT (no FK, preserves DB isolation), optimistic locking (version INT)
**cms_permissions** — teacher_id, content_type cms_content_type, workflow ('direct'|'approval')
**cms_submissions** — strapi_doc_id TEXT, status (pending/approved/rejected)
**announcements** — added: category announcement_category ENUM, is_emergency BOOLEAN, club_id FK→clubs, is_deleted BOOLEAN, lost_found fields (item_description, found_location, contact_info)
**notification_log** — FCM delivery audit trail (separate from notifications)
**notifications** ◆ NEW — in-app inbox (separate from notification_log), type TEXT, payload JSONB
**notification_preferences** — user_id + category TEXT, enabled BOOLEAN
**static_content_versions** ◆ NEW — key TEXT PK, version INT, updated_at. App checks on launch.

### Group ⑦ Community (2 active)

**clubs** — added: logo_url, banner_url, category TEXT CHECK, founded_year, instagram_url, website_url, meeting_location_id FK→campus_nodes (not old locations)
**club_members** — user_id FK→students (only students), role club_role ENUM, status member_status ENUM

### Group ⑧ AttendX (6 active)

**attendx_sessions** — faculty_id FK→teachers, dispute_window_secs SMALLINT DEFAULT 300 (ADR-012), dispute_deadline GENERATED via make_interval(secs=>dispute_window_secs), feedback_enabled BOOLEAN DEFAULT TRUE, warn_threshold SMALLINT NULL, undo_deadline GENERATED (30s)
**attendx_nonce_log** — cleanup after 30 days
**attendx_disputes** — student_id FK→students, teacher_note TEXT NULL (resolution note), denial_reason separate
**attendx_overrides** — immutable audit, ON DELETE RESTRICT on all FKs
**attendx_scan_summary** ◆ NEW — per-session failure analytics (qr_expired, nonce_invalid, device_conflict, hmac_invalid etc.), flushed from Valkey at session close
**session_display_grants** ◆ NEW — QR display delegation, revoked_at NULL=active

### Group ⑨ Quiz — Live Sessions (5 active)

**quiz_questions** — JSONB options (not separate table), correct_option_id col-level privilege (NEVER sent to app), source quiz_source ENUM, is_deleted (soft delete)
**quiz_sessions** — session_code VARCHAR(6) UNIQUE (app-generated, PgBouncer-safe), allowed_program_ids JSONB, status quiz_session_status ENUM, leaderboard_reveal_top_n DEFAULT 5
**quiz_session_questions** — position, status quiz_question_status ENUM, activated_at/locked_at/revealed_at, updated_at
**quiz_participants** — student_id SET NULL on delete (preserves analytics), final_score/final_rank
**quiz_answers** — selected_option_id TEXT (refs JSONB option id), is_correct (row-level filtered, NOT col-level privilege), time_taken_ms server-computed

### Group ⑩ System & Admin (6 active)

**app_versions** — version_code INT, min_supported INT, force_update BOOLEAN, platform CHECK
**app_feedback** ◆ NEW — category app_feedback_category ENUM, screen_context (auto-captured), status (open/in_review/resolved/wont_fix/duplicate), never hard-deleted
**direct_messages** ◆ NEW — sender FK→teachers, recipient FK→students, priority ann_priority
**data_import_jobs** ◆ NEW — mode (import_append/import_overwrite/import_update/export/bulk_update), target_columns TEXT[] (for import_update), error_log JSONB
**file_upload_policies** ◆ NEW — category PK, allowed_mime_types, max_size_mb, storage_path_prefix, requires_admin
**induction_marks** ◆ NEW — attendance_pts (max 25) + report_pts (max 25) + mcq_pts (max 50), total_pts GENERATED, finalized BOOLEAN

### Group ⑪ Deferred/Future (12 tables)

| Table | Reason |
|---|---|
| class_enrollment_cache | ERP access not confirmed |
| question_answers | Phase 2 multi-answer QnA |
| question_answer_votes | Depends on question_answers |
| user_points | Gamification not yet wired |
| point_events | Depends on user_points |
| ai_query_log | Phase G-8+ Gemini Text-to-SQL |
| ai_conversations | Phase G-8+ RAG student chat |
| password_reset_tokens | Email not provisioned |
| class_attendance_sessions | Normal class AttendX (no login) |
| class_attendance_records | Depends on above |
| floor_assistant_alerts | Post-induction feature |
| user_passkeys | WebAuthn passkey login |

---

## 6. Complete ENUM List (29 active — updated 2026-07-24 for schema v4.3:
dept_code retired, degree_level + event_mode added, net +1 from the
previous 28)

| ENUM | Values |
|---|---|
| user_type ◆ | student, teacher, guest |
| event_status | draft, pending_review, published, live, completed, cancelled |
| q_status | pending, approved, answered, rejected |
| ann_priority | low, normal, high, urgent |
| ann_audience | all, students, faculty, volunteers, admin |
| checkin_method | qr, manual, self (LEGACY) |
| club_role | member, core_member, lead, co-lead |
| member_status | pending, active, rejected, left |
| progress_status | not_started, in_progress, completed |
| notif_channel | fcm_push, in_app, email |
| notif_status | pending, sent, failed, read |
| node_type | gate, building, floor_connector, room, facility, landmark |
| edge_type | walking, lift, staircase, escalator |
| session_mode | class, event |
| attend_method | qr_scan, manual_override, dispute_approved, pwa_fallback, fallback_approved |
| program_type | ug, pg, phd (v4.3 — now GENERATED from degree, values unchanged) |
| degree_level ◆ | B.Tech, M.Tech, M.Sc, MCA, IMCA (v4.3, new — replaces dept_code alongside programs.branch) |
| event_mode ◆ | online, offline (v4.3, new — no hybrid) |
| flush_status | active, report_generated, flushed |
| dispute_status | pending, approved, denied |
| point_reason | module_completed, event_attended, question_answered, club_joined, admin_grant, admin_deduct, quiz_completed |
| cms_content_type ◆ | food-court-menu, campus-notice, ed-cell-event, placement-news, induction-schedule, startup-story, rd-news, club-event, club-page |
| announcement_category ◆ | general, lost_found, emergency, event, club, placement, academic |
| board_type ◆ | college, club, batch, event, standalone |
| campus_storage_type ◆ | file, legacy-svg, file-pending |
| app_feedback_category ◆ | feedback_suggestion, bug_report, misleading_info, feature_request, other |
| quiz_source ◆ | library, injected |
| quiz_session_status ◆ | waiting, active, ended |
| quiz_question_status ◆ | queued, active, locked, revealed, skipped |

**Retired:** user_role (replaced by user_type + boolean flags), location_type (orphaned), recurrence_type (removed in v4.2 along with event_schedules/event_instances), dept_code (v4.3 — nothing else in the schema referenced it; programs.hod_id already sat directly on individual programs, so it was never anchoring a real administrative relationship)

---

## 7. Strapi CMS — 9 Content Types (corrected 2026-07-19, was 8)

All in silicon_cms database. Content-type names (Strapi collection API IDs):

1. food-court-menu — monthly menu updates
2. campus-notice — building-level operational notices
3. ed-cell-event — entrepreneurship cell events
4. placement-news — placement announcements
5. induction-schedule — induction timetable (editorial management)
6. startup-story — startup profiles
7. rd-news — R&D department news
8. club-event — club-specific event posts
9. club-page — rich editorial content for a club's detail page (history,
   achievements, photo gallery, faculty message — see clubs.strapi_page_id
   bridge column in schema doc §3.7). Missing from this list before this
   correction pass.

**Content tiers (from Content Strategy v2):**
- Tier 1 (Static): Bundled Flutter JSON assets — grading rules, conduct, static contacts. Versioned via static_content_versions table.
- Tier 2 (Dynamic): silicon_app DB — attendance %, induction marks, notifications, student profile
- Tier 3 (CMS): Strapi — above 9 content types

**CMS flow:** Teacher submits via Flutter form → cms_permissions check → if workflow='approval': creates cms_submissions row → admin approves → Strapi publishes. If workflow='direct': publishes immediately.

---

## 8. Security Model

**[Corrected 2026-07-19 — this section previously showed the pre-ADR-015
privilege model. Updated to match schema doc §7 / TAD.md Section 3, the
current authoritative source.]**

### DB Role Hierarchy

```
developer_role  → everything (never used by app in production)
admin_role      → can read student_id (questions), correct_option_id
                  (quiz_questions); cannot write staff_role
app_role        → main Bun backend; restricted columns listed below
notif_service_role → only reads fcm_token
```

### Column-Level Privileges (4 columns, not 5 — is_admin/is_developer on
teachers were removed by ADR-015; staff_role on the separate staff table
replaced them)

| Column | Table | Restriction |
|---|---|---|
| fcm_token | users | REVOKE SELECT FROM app_role; GRANT to notif_service_role |
| staff_role | staff | REVOKE INSERT/UPDATE FROM app_role; GRANT to developer_role only. All changes logged to role_change_audit. |
| student_id | questions | REVOKE SELECT FROM app_role; GRANT to admin_role (prevents Q&A deanonymization) |
| correct_option_id | quiz_questions | REVOKE SELECT FROM app_role; GRANT to admin_role (server-side scoring only) |

### Auth Security
- Argon2id: memoryCost:65536, timeCost:3, parallelism:1
- JWT access: 15 min. Refresh: 7 days (extended during induction).
- Different secrets: JWT_SECRET and JWT_REFRESH_SECRET
- Refresh token rotation on every use. Reuse detection → revoke all sessions.
- Valkey cache: auth:role:{user_id} (60s TTL) — invalidated explicitly on
  any role_change_audit write, never left to passively expire on a role
  change
- Rate limit: 5 attempts/min per IP, 15-min lockout
- Self-elevation: N/A as of ADR-015 — staff_role is REVOKE INSERT/UPDATE
  FROM app_role entirely, so no self-elevation path exists to guard
  against at the trigger level. (Previously: trg_prevent_self_elevation
  on teachers.is_admin/is_developer — that trigger and those columns no
  longer exist.)

### AttendX Security
- QR payload: HMAC-SHA256 signed with ATTENDX_HMAC_SECRET
- Five-check pipeline (all in Valkey before any Postgres write):
  1. HMAC signature verification
  2. Timestamp freshness (server clock only, never client)
  3. Atomic nonce GETDEL (consumed once, replayed nonce fails)
  4. Session window check
  5. device_hash dedup (one device per session)
- device_hash wire vs store:
  - WIRE (in transit): HMAC-SHA256(JWT, device_string) — prevents forgery
  - STORED (in DB): SHA-256(android_id:app_install_uuid) — stable identifier
  - Backend verifies HMAC, extracts, stores only SHA-256

### Triggers (6, not 7 — updated 2026-07-24 for schema v4.3: trg_programs_no_cycle
and faculty_advisories_max15 both dropped along with what they guarded
(programs.parent_id, and the faculty_advisories table itself, archived);
trg_fa_group_max_students added as faculty_advisories_max15's replacement;
trg_student_mentors_revoke_grants reworked in place into
trg_fa_group_mentor_revoke_grants when the faculty_advisor_groups
restructuring removed the student_mentors table it originally watched —
same slot in the count, new name and logic)
1. trg_progress_no_downgrade — cannot downgrade 'completed' content_progress status
2. trg_content_progress_score_check — quiz+completed requires score; non-quiz cannot have score
3. trg_announcement_expiry — sets is_expired based on expires_at
4. trg_attendx_session_updated — auto-maintains updated_at
5. trg_fa_group_max_students — raises exception if a students.faculty_advisor_group_id assignment would exceed that group's max_students (replaces faculty_advisories_max15)
6. trg_fa_group_mentor_revoke_grants — auto-revokes a mentor's session_display_grants when faculty_advisor_groups.student_mentor_id changes to a different value (reworked from trg_student_mentors_revoke_grants, see schema §6)

### pg_cron Jobs
- Every 5 min: expire announcements
- Every 5 min: auto-transition events (published→live, live→completed)
- Every 30 days: clean attendx_nonce_log

---

## 9. First 14 ADRs — Summary (of 25 total as of 2026-07-24 — see below)

**⚠ Added 2026-07-24:** this section's header originally said "All 14
ADRs," accurate only through this document's own initial scope. ADR-015
(§18.5/§18.10 below), ADR-016–021 (schema doc §9), and ADR-022–025 (added
2026-07-24 — AI model, hosting, `uq_one_official_answer`,
`trg_student_mentors_revoke_grants`) bring the real total to 25. **For the
complete, current list, see `MASTER_REFERENCE_INDEX.md` Section 5** — this
table is kept as the original 14 for historical value, not as a current
reference.

| ADR | Decision | Status |
|---|---|---|
| ADR-001 | SIC (username) not email as auth identifier | Decided |
| ADR-002 | Biometric verification removed from AttendX | Decided |
| ADR-003 | Oracle Cloud VM not college server (Hyderabad region — corrected 2026-07-19, was Mumbai) | **SUPERSEDED by ADR-055** (2026-07-26 — Oracle's credit-card signup requirement turned out to be a hard blocker; switching to an institute-provided server. See ADR-055 for the full record, including the open questions on server specs/access still pending institute IT.) |
| ADR-004 | Valkey 9 not Redis/Dragonfly/KeyDB | Decided |
| ADR-005 | Firebase Storage not S3/Google Drive | Decided |
| ADR-006 | Password reset via email deferred | Decided |
| ADR-007 | Biometric hash never stored (device secure enclave) | Decided |
| ADR-008 | users split into base + type tables (not STI) | Decided |
| ADR-009 | Strapi owns content; silicon_app owns progress | Decided |
| ADR-010 | is_developer as boolean flag with col-level DB privilege | **SUPERSEDED by ADR-015** (2026-07-24 — added this flag; teachers.is_admin/is_developer were removed entirely when the staff table + staff_role replaced this approach. Kept here for history, not as current design.) |
| ADR-011 | campus_nodes UUID PK not TEXT | Decided |
| ADR-012 | dispute_window_secs configurable per session (not fixed) | Decided |
| ADR-013 | Context tables for sub-roles (not role_assignments table) | Decided |
| ADR-014 | qna_boards model replaces direct event_id on questions | Decided |

ADR files 008-014 are in decisions/ folder.
ADR files 001-007 need to be written in Phase D using PDG-Sync ADR template.

---

## 10. Feature List and Prototypes

| Feature | Prototype | Schema | Build Phase |
|---|---|---|---|
| Auth (student/teacher/guest) | ✗ | ✓ v4.0 | G-0 |
| Campus Navigator | ✓ HTML/CSS/JS | ✓ v4.0 | G-1 |
| Induction Modules / CMS | ✓ HTML/CSS/JS | ✓ v4.0 (Strapi) | G-2 |
| Announcements + Notifications | ✗ | ✓ v4.0 | G-3 |
| Live Q&A | ✓ HTML/CSS/JS | ✓ v4.0 | G-4 |
| AttendX QR Attendance | ✓ HTML/CSS/JS | ✓ v4.0 | G-5 |
| Session Feedback Gate | ✗ | ✓ v4.0 | G-5 (part of AttendX) |
| Clubs | ✗ | ✓ v4.0 | G-6 |
| Live Quiz (Kahoot-style) | ✓ HTML/CSS/JS | ✓ v4.0 | G-7 |
| Admin Dashboard (React) | ✗ | ✓ v4.0 | G-8 |
| Faculty Dashboard (React) | ✗ | ✓ v4.0 | G-8 |
| Guest Access | ✗ | ✓ v4.0 | G-9 |
| AI Admin Analytics | ✗ | ✓ v4.0 DEFERRED | Phase G-8+ |
| AI Student Chat (RAG) | ✗ | ✓ v4.0 DEFERRED | Phase G-8+ |
| Gamification | ✗ | ✓ v4.0 DEFERRED | Future |
| WebAuthn Passkeys | ✗ | ✓ v4.0 DEFERRED | Phase G-9+ |
| Normal Class AttendX (no login) | ✗ | ✓ v4.0 DEFERRED | Phase 5+ |
| Floor Assistant Alerts | ✗ | ✓ v4.0 DEFERRED | Post-induction |
| ERP Integration (marks, hostel) | ✗ | Stubs only | When ERP access confirmed |

**Important: prototype → production rule:**
Never port prototype code directly. Extract: user flows, data needs, UI decisions.
Rewrite for real stack: auth required, DB queries, error handling, proper types.
Transformation order: Schema → Migration → Backend API → Flutter/React → Verify.

---

## 11. Valkey Key Namespaces (Complete)

| Pattern | Feature | TTL | Notes |
|---|---|---|---|
| auth:role:{user_id} | Auth | 60s | Role cache — revalidated every request |
| auth:lockout:{ip} | Auth | 15min | Failed login lockout counter |
| auth:refresh:{token_hash} | Auth | 7 days | Refresh token revocation check |
| attendx:nonce:{session_id}:{nonce} | AttendX | = QR rotation interval | GETDEL — single-use |
| attendx:session:{session_id}:state | AttendX | = session duration | active/ended |
| attendx:device:{session_id}:{device_hash} | AttendX | = session duration | One-device-per-session |
| attendx:session:{id}:failures | AttendX | = session duration | HASH of failure counters |
| attendx:session:{id}:response_ms | AttendX | = session duration | Running sum for avg |
| qna:upvotes:{question_id} | Live Q&A | until 10s sync | Upvote count buffer |
| qna:session:{event_id}:live | Live Q&A | = event duration | Is Q&A live? |
| qna:ratelimit:upvote:{user_id} | Live Q&A | 10s | Rate limit: 15 upvotes/10s |
| qna:pubsub:{board_id} | Live Q&A | — | Valkey PubSub channel |
| feedback:ratelimit:{user_id} | App Feedback | 1hr | Spam prevention |

---

## 12. Environment Variables (Required)

| Variable | Used By | Notes |
|---|---|---|
| DATABASE_URL | All | postgresql://siapp:[password]@pgbouncer:5432/silicon_app (corrected 2026-07-24 — was "siliconinduction," which doesn't match the actual database name used everywhere else in this project, including TAD.md's own healthcheck command) |
| REDIS_URL | All | redis://:PASSWORD@valkey:6379 |
| JWT_SECRET | Auth | Min 64 chars |
| JWT_REFRESH_SECRET | Auth | Different from JWT_SECRET |
| ATTENDX_HMAC_SECRET | AttendX | HMAC-SHA256 key, min 32 chars |
| FIREBASE_SERVICE_ACCOUNT | Firebase | Full JSON as single-line string |
| FIREBASE_STORAGE_BUCKET | Firebase | e.g. siliconinduction.appspot.com |
| GEMINI_API_KEY | AI | From Google AI Studio |
| CLOUDFLARE_TUNNEL_TOKEN | Cloudflare | From Zero Trust dashboard |
| NODE_ENV | Backend | development / production |
| PORT | Backend | Default 3000 |

---

## 13. SIC Format (Important — Never Parse)

The SIC (Student Identification Code) is the username for students and teachers.
It is an OPAQUE string. The app never parses it.

Example formats:
- 24BCSH86: 24=intake year, BC=B.Tech, CS=CSE, H=section, 86=roll-ish number
- 25MIMD45: 25=intake year, M=Masters, IM=IMCA, D=section, 45=roll-ish number
- FICXXX123: Teacher format

Why opaque: Different programs have different SIC patterns. Parsing logic would
break across programs and years. Instead, all structured data (batch_year, section,
roll_number) is seeded independently by the institute.

batch_year is stored as SMALLINT (e.g. 2024), NOT as a string like "2024-2028".
academic_year is also SMALLINT (start year, e.g. 2024 = AY 2024-25).

---

## 14. Documents Produced in This Session

| Document | Path | Lines | Status |
|---|---|---|---|
| DB Schema v4.0 | docs/SiliconInduction_DB_Schema_v4_0.md | 1536 | ✅ Audited CLEAN |
| PRD v1.2 | docs/SiliconInduction_PRD_v1_2.md | 782 | ✅ Complete |
| DB Schema v3.7 CLEAN | docs/SiliconInduction_DB_Schema_v3_7_CLEAN.md | 849 | ✅ Historical baseline |
| Audit Report Phase 0 | docs/AUDIT_REPORT_Phase0.md | 242 | ✅ CLEAN |
| ADR-008 | decisions/adr_008_user_type_split.md | 93 | ✅ |
| ADR-009 | decisions/adr_009_strapi_content_boundary.md | 99 | ✅ |
| ADR-010 | decisions/adr_010_developer_role_flag.md | 96 | ✅ |
| ADR-011 | decisions/adr_011_campus_nodes_uuid_pk.md | 88 | ✅ |
| ADR-012 | decisions/adr_012_configurable_dispute_window.md | 94 | ✅ |
| ADR-013 | decisions/adr_013_context_tables_subroles.md | 96 | ✅ |
| ADR-014 | decisions/adr_014_qna_boards_model.md | 96 | ✅ |
| Skills (4 skills, 17 files) | skills/ | ~700 | ✅ |
| Implementation Plan | implementation-plan.md | — | ✅ |
| README | README.md | — | ✅ |

Documents still to be created (Phase A-C):
- _MANIFEST.md, _BRIEFING.md, _GLOSSARY.md, _TRACKER.md
- TAD.md, SACD.md, MASTER_REFERENCE_INDEX.md

---

## 15. Skills System Summary

**4 skills built. All in skills/ folder.**

**AUDIT** — Safety gate before any major transition.
- When: before split, before sync, before deploy, after bulk edit
- Produces: Audit Report (CLEAN or ISSUES FOUND)
- 4 procedures: STRUCT (inventory), INTENT (intentionality), SEMANTIC (drift), XFILE (cross-file)
- This session: ran on v3.7 → v4.0 (found 1 issue — deferred table definitions missing, fixed)
- Also ran: v3.6 → v3.7 (found 3 issues, all fixed)

**PDG** — Document structure and change propagation.
- When: working on atomic files, splitting, updating
- Produces: updated files + Session Output Note
- Procedures: SPLIT, CHANGE, CREATE

**PDG-Sync** — Coordinator workflow.
- When: processing Session Output Notes, syncing canonical files
- Produces: updated canonical files + _BRIEFING.md + Sync Summary
- Corrected 2026-07-19: originally scoped to a separate "Coordinator
  project" account under the old multi-free-account model. That model
  is gone (see tasks.md TRANSITION section) — this workflow now runs
  in whatever session is doing coordinator-style work (syncing
  Session Output Notes, updating _BRIEFING.md), regardless of which
  account/project it happens to be, since there's only one account now

**BuildSafety** — Feature integration safety.
- When: before/after integrating any feature into real stack
- Produces: PRE-BUILD checklist result + POST-BUILD verification + _TRACKER.md update

**Workflow pattern:**
- Every session ends with a Session Output Note
- Coordinator syncs after every Session Output Note
- Checkpoint every 30-40 messages
- First message of new session: paste last checkpoint

---

## 16. Open Items / Decisions Pending

| Item | Status | Notes |
|---|---|---|
| ERP integration (marks, hostel, canteen, timetable) | DEFERRED | Needs institute ERP access confirmation. Stub tables ready. |
| Induction Report format (physical submit) | RESOLVED | Not app's responsibility — admin generates reports from existing attendance/quiz/QnA data |
| Password reset via email | DEFERRED | Email not provisioned. Admin-initiated reset active. ADR-006. |
| General Q&A boards (college/club/batch) | SCHEMA READY | qna_boards table supports it. API/Flutter Phase G-4. |
| Coming Soon / Feature Info section | DEFERRED | Strapi content type. No schema needed. |
| About / Contact Us | DEFERRED | Strapi single-type. No schema needed. |
| FDS (Frontend Design System) | PENDING | Debansu will provide. Phase I. |
| ADR-001 through ADR-007 | PENDING | Need to be written in Phase D using PDG-Sync ADR template |
| _MANIFEST.md, _BRIEFING.md, _GLOSSARY.md, _TRACKER.md | PENDING | Phase A |
| TAD.md, SACD.md | PENDING | Phase B |
| MASTER_REFERENCE_INDEX.md | PENDING | Phase C |
| File split (atomic files) | PENDING | Phase D |
| Claude Project setup | PENDING | Phase E |
| Infrastructure setup on Oracle VM | PENDING | Phase F |
| Feature ticket list (FTL) | PENDING | Phase H (after G-0 through G-3 at minimum) |

---

## 17. Workflow — How to Start Any New Session

**Coordinator session:**
```
I'm starting a [Phase X] session for SiliconInduction.
Current state: [describe what's done from this context doc]
Read [relevant skill SKILL.md] before starting.
Task: [specific task from implementation-plan.md]
Checkpoint from last session: [paste if continuing]
```

**Task session:**
```
I'm continuing SiliconInduction development.
Read _BRIEFING.md first (attached), then [relevant SKILL.md].
Last checkpoint: [paste checkpoint]
This session: [specific task]
```

**Critical rules (never break):**
1. AUDIT before any split
2. Session Output Note every session, no exceptions
3. Coordinator owns canonical — task sessions produce drafts
4. Debansu makes all design decisions
5. ADRs are append-only
6. BuildSafety PRE-BUILD before every feature
7. Never parse the SIC username
8. Never use SEQUENCE-based PKs (PgBouncer transaction mode)
9. is_developer never appears in any API response
10. Never port prototype code directly — extract logic, rewrite for real stack

---

## 18. Demo Feedback — New Decisions (Post v4.0)

*All decisions below come from the college authority demo and subsequent discussions.
These are reflected in patch_schema.md (v4.0 → v4.1) and a forthcoming patch_prd.md.*

---

### 18.1 App Download / Adoption Tracking

**Institute requirement:** Know which students have downloaded and set up the app.

**Decision:** No new table needed. Two existing fields are sufficient:
- `students.is_profile_completed` — TRUE when student completes onboarding
- `users.last_login_at` — timestamp of most recent login

Admin dashboard queries: `WHERE is_profile_completed = FALSE` shows students who haven't
onboarded. `users.last_login_at` shows last active date per student.

Firebase Analytics provides aggregate install counts and DAU automatically.

---

### 18.2 Document Download Tracking + Quiz-Document Link

**Institute requirement:**
1. Know if a student downloaded/viewed a document uploaded by faculty
2. Documents can be released before OR after an event (e.g. 1 day before, or after event when students are home)
3. Quizzes can be based on a specific document

**Three new schema additions:**

**content_access_log (new active table, Group ⑥)**
Tracks first view/download per student per document.
UNIQUE(student_id, content_ref_id, access_type) — only first access recorded.
INSERT ON CONFLICT DO NOTHING for subsequent opens.
Fields: student_id, content_ref_id (Strapi doc_id), content_type, access_type (viewed/downloaded), document_name (denormalized), accessed_at.

**event_documents (new active table, Group ④)**
Links Strapi documents to events with a configurable release time.
released_at TIMESTAMPTZ NULL — NULL=immediately available, SET=visible only after this timestamp.
Enables: release 1 day before event, OR release after event ends.
API must enforce: WHERE released_at IS NULL OR released_at <= NOW() (app-layer check).
Fields: event_id FK→events CASCADE, strapi_doc_id TEXT, title (denormalized), description, released_at, created_by FK→users RESTRICT, created_at.

**quiz_sessions.event_document_id (new column)**
Links a quiz to the specific event document it tests.
FK→event_documents(id) ON DELETE SET NULL. NULL = quiz not document-linked.
Replaces the earlier proposal of a raw strapi_doc_id TEXT column.

---

### 18.3 Faculty Advisor + Student Mentor + Twice-Daily Attendance

**Institute requirement:**
- Each faculty advisor has ONE Student Mentor (a student helper)
- Mentor takes morning + evening attendance for the 15 students assigned to the advisor
- This uses the standalone AttendX feature (no event, class-mode session)

**student_mentors (new active table, Group ②)**
One active mentor per advisor per year.
UNIQUE (partial): uq_active_mentor ON (faculty_advisor_id, academic_year) WHERE revoked_at IS NULL
Allows mid-year mentor change via revoke + new assignment.
Fields: id, student_id FK→students RESTRICT, faculty_advisor_id FK→teachers RESTRICT,
academic_year SMALLINT, assigned_by FK→teachers RESTRICT, assigned_at, revoked_at NULL.

**Permission model for attendance sessions:**
- ADVISOR (teacher): CREATE standalone attendx_sessions for their group, GRANT session_display_grants to mentor
- MENTOR (student): DISPLAY QR only via session_display_grants (cannot CREATE sessions)
- ADMIN/DEVELOPER (staff): CREATE sessions for any advisor group, VIEW all existing sessions

**Three-way relationship query (advisor → mentor → 15 students):**
faculty_advisories links teacher→students (max 15 per year).
student_mentors links the mentor student to the same teacher.
Query: JOIN faculty_advisories + student_mentors ON teacher_id to get all three together.

**attendx_sessions additions (two new columns):**
- session_slot TEXT NULL CHECK (IN ('morning','evening','full_day','custom'))
  For advisor group sessions: 'morning' or 'evening'. NULL for event sessions.
- faculty_advisor_id UUID NULL FK→teachers SET NULL
  Set for advisor-group standalone sessions. NULL for event-linked sessions.
  Enables clean reporting: WHERE faculty_advisor_id = :id AND session_slot IN ('morning','evening')

**attendance.event_id — MADE NULLABLE (critical fix)**
Was: NOT NULL FK→events CASCADE
Now: NULL FK→events SET NULL
Reason: Standalone advisor group sessions have no event. event_id is NULL for these rows.
UNIQUE indexes updated: uq_attendance_event_user_legacy adds WHERE event_id IS NOT NULL.

---

### 18.4 Teacher Office Location for Campus Navigator

**Institute will provide:** Teacher name, designation, office location on campus.

**Decision:** Add `office_node_id UUID NULL FK→campus_nodes(id) ON DELETE SET NULL` to teachers table.

Teacher's office is a campus_node (a room or office already in the campus graph).
Campus Navigator: student searches "find Prof. XYZ" → gets office_node_id → runs Dijkstra.
Teacher profile screen: displays office name from campus_nodes.name.
Seeding: admin seeds teachers via data_import_jobs CSV, sets office_node_id to the relevant campus node UUID.

---

### 18.5 Admin and Developer as Separate Staff User Type

**Institute demo insight:** Developers (Debansu, Sarthak) are NOT teachers.
Admins may be dedicated IT/management personnel, also not teachers.
The boolean flags (is_admin, is_developer) on teachers was semantically wrong.

**ADR-015 (supersedes ADR-010):** Admin and Developer are a separate 'staff' user type.

**Changes:**
- user_type ENUM gains 'staff': ('student','teacher','guest','staff')
- New `staff` table added to Group ①:
  - user_id UUID PK FK→users CASCADE
  - display_name VARCHAR(100) NOT NULL
  - staff_role TEXT NOT NULL CHECK (IN ('admin','developer','it_support'))
  - updated_at TIMESTAMPTZ
- teachers.is_admin REMOVED
- teachers.is_developer REMOVED
- trg_prevent_self_elevation trigger REMOVED from teachers
- CHECK (NOT is_developer OR is_admin) constraint REMOVED

**DB privilege model (updated):**
- staff_role = 'developer' → developer_role DB permissions (full access)
- staff_role = 'admin' → admin_role DB permissions
- staff_role = 'it_support' → read-only admin_role permissions
- staff table: REVOKE INSERT/UPDATE FROM app_role (only developer_role can modify)

**Column-level privileges updated:**
- REMOVED: is_admin and is_developer col-level privilege entries
- ADDED: staff.staff_role — entire staff table restricted at DB level

**FK targets updated (many tables):**
All admin-capable actions that were FK→teachers now → FK→users(id):
events.created_by, announcements.created_by, qna_boards.created_by,
campus_locked_routes.created_by, campus_route_optimizations.triggered_by,
data_import_jobs.initiated_by, direct_messages.sender_id,
cms_submissions.reviewed_by, attendx_overrides.faculty_id,
induction_marks.updated_by, semester_advance_log.advanced_by
All have API-layer check: user_type IN ('teacher','staff') or ('staff') as appropriate.

---

### 18.6 Role-Based Content Creation (Announcement + Event Permissions)

**Institute requirement:** Not all teachers have equal content creation rights.

**Permission model (API-layer, no new tables):**

| Role | Announcements | Events |
|---|---|---|
| Staff (admin/developer) | Any audience, any club, any dept | Any event |
| Teacher — HOD | Dept-scoped (their program_id) | Dept-scoped |
| Teacher — Faculty Incharge | Club-scoped (their club only) | Club-scoped |
| Teacher — Faculty Advisor | Advisory-group scoped (their 15 students) | No event creation |
| Teacher — Normal | Limited (subject students, future) | No |

This is enforced entirely at the Bun API middleware layer.
Schema already supports it via announcements.club_id, announcements.program_id, events.created_by.

---

### 18.7 Strapi Club Page (9th Content Type)

**Insight:** Clubs need rich editorial content — history, photo gallery, achievements, testimonials — beyond what the clubs operational table holds.

**Decision:** Add `club-page` as the 9th Strapi content type.

**cms_content_type ENUM updated:** now has 9 values including 'club-page'.

**clubs.strapi_page_id TEXT NULL added:**
Links the operational clubs row to its Strapi rich content page.
NULL = club exists operationally but has no rich page yet.

**Strapi club-page content type fields:**
title, tagline, about (RichText), founded_history (RichText),
achievements (Component: list of {year, achievement, award}),
gallery (Media[]), team_message (RichText), upcoming_focus (RichText),
social_links (Component: instagram/website/linkedin/youtube),
silicon_club_id TEXT (reverse bridge → clubs.id in silicon_app)

**Same pattern available for:** speakers (speaker-profile), programs (program-page),
teachers with public profiles (faculty-profile) — deferred for now.

---

### 18.8 Schema Review Findings (All Confirmed)

Full schema review was done. Issues found and resolved:

**Structural fixes:**
- attendance.event_id: NOT NULL → NULL (standalone sessions have no event)
- campus_floor_assets.is_public REMOVED — campus_floor_permissions is single source (Option A chosen)
- campus_edges.is_accessible ADDED — path accessibility for wheelchair routing
- campus_floor_edges.is_accessible ADDED — same for indoor edges
- attendx_disputes.denial_reason REMOVED — teacher_note covers both approval/denial paths
- attendx_overrides.faculty_id: FK→teachers → FK→users (staff can also perform overrides)

**Quiz additions:**
- quiz_session_questions.time_limit_secs SMALLINT NULL — per-question timer for Kahoot flow
- quiz_sessions.event_document_id — links quiz to the document it tests

**Documentation additions (no structural change):**
- Cascade chain warning on attendx_sessions (cannot DELETE once attendance exists)
- Bidirectional reference documentation for event_schedules ↔ events (safe, no circular cascade)
- content_progress ↔ quiz_participants constraint relationship (both prevent retakes)

---

### 18.9 Complete v4.1 Table Count

| Group | Active | Deferred |
|---|---|---|
| ① Identity & Auth | 8 (users, students, teachers, staff◆, guests, refresh_tokens, role_change_audit, programs) | 1 |
| ② Sub-roles | 6 (+ student_mentors◆) | 0 |
| ③ Campus Structure | 13 | 0 |
| ④ Events | 8 (+ event_documents◆) | 0 |
| ⑤ QnA | 3 | 2 |
| ⑥ Content & CMS | 9 (+ content_access_log◆) | 0 |
| ⑦ Community | 2 | 0 |
| ⑧ AttendX | 6 | 0 |
| ⑨ Quiz | 5 | 0 |
| ⑩ System & Admin | 6 | 0 |
| ⑪ Deferred/Future | 0 | 12 |
| **Total** | **55** | **12** |

**Grand total: 67 tables · 29 ENUMs (with 2 updated) · 55+ indexes**

---

### 18.10 Updated ADR List

| ADR | Decision | Status |
|---|---|---|
| ADR-001 through ADR-007 | (pre-existing, see Section 9) | Decided |
| ADR-008 | users split into base + type tables | Decided |
| ADR-009 | Strapi owns content; silicon_app owns progress | Decided |
| ADR-010 | is_developer as boolean flag | **SUPERSEDED by ADR-015** |
| ADR-011 | campus_nodes UUID PK | Decided |
| ADR-012 | dispute_window_secs configurable | Decided |
| ADR-013 | context tables for sub-roles | Decided |
| ADR-014 | qna_boards model | Decided |
| ADR-015 ◆ | Admin/Developer as separate staff user type (supersedes ADR-010) | Decided |

---

### 18.11 Files Produced in This Extension

| File | Purpose | Status |
|---|---|---|
| patch_schema.md | 736-line patch document for v4.0 → v4.1 | ✅ Ready |
| patch_prd.md | PRD v1.2 → v1.3 patches | ⏳ Next step |
| context.md (this file) | Updated with all new decisions | ✅ This update |

---

### 18.12 Strapi Content Types — Final List (9 types)

1. food-court-menu
2. campus-notice
3. ed-cell-event
4. placement-news
5. induction-schedule
6. startup-story
7. rd-news
8. club-event
9. club-page ◆ (new — rich editorial content for each club)

---

### 18.13 Key Rules Added/Updated

**Never re-litigate (new in this session):**
- Admin and developer are staff, NOT teachers (ADR-015)
- Attendance event_id is nullable (standalone sessions have no event)
- campus_floor_assets.is_public removed — campus_floor_permissions is the only source
- denial_reason removed from disputes — teacher_note covers both paths
- Student mentors can DISPLAY QR but cannot CREATE sessions

**Valkey namespaces (no changes from Section 11)**

**New pattern established:**
- Strapi `silicon_[entity]_id` field bridges back to silicon_app PKs
- operational tables get `strapi_page_id TEXT NULL` for rich editorial content linking
- Same pattern: clubs.strapi_page_id → Strapi club-page document

---

### 18.14 Pending Next Steps (STALE — superseded by §19, kept for history)

| Step | Task | File Needed |
|---|---|---|
| Apply schema patch | Run patch_schema.md on v4.0 to produce v4.1 | patch_schema.md ✅ |
| Apply PRD patch | Run patch_prd.md on v1.2 to produce v1.3 | patch_prd.md ✅ (done — produced v1.3, since superseded by v1.4) |
| Write ADR-015 | Staff user type decision | ✅ (documented, no standalone file yet) |
| Write ADR-001 to ADR-007 | Pre-existing decisions not yet as files | ⏳ Session 7 (see tasks.md) |
| Phase A | _GLOSSARY, _BRIEFING, _TRACKER, _MANIFEST | ⏳ Session 3 (see tasks.md) |
| Phase B | TAD + SACD | ⏳ Sessions 5–6 (see tasks.md) |

**Note:** everything above this table was accurate as of the schema v4.1/PRD v1.3 checkpoint. Substantial further work has happened since — schema is now v4.2, PRD is now v1.4, and two new companion documents (`SCHEMA_DESIGN_DECISIONS.md`, `BUSINESS_LOGIC.md`) exist. See §19 below for the full current-state summary, and `tasks.md` for the actual session-by-session execution plan (which supersedes the "Phase A/B" framing above).

---

## 19. Correction — Institution Name, Location, and Infrastructure Region (2026-07-19)

This section documents a factual correction discovered during a documentation audit, and its infrastructure consequences. It follows the same pattern as §18 — a dated delta, not a rewrite of the sections above (§1–17 have been corrected in place where the fix was purely mechanical — e.g. §1's institution name/city, §2's Oracle region — but the *reasoning* for those corrections lives here for anyone who needs the full trail).

### 19.1 What was wrong

Sections 1 and 2 of this document (and the schema doc's header, and `tasks.md`) previously stated the institution was **"Silicon Institute of Technology (SIT), Pune."** This was incorrect on both counts:

- **Name:** The institution was called Silicon Institute of Technology (SIT) until **2024**, when it was renamed **Silicon University**. Both names may appear in older material or casual references, but "Silicon University" is current and should be used in all new/updated documentation.
- **Location:** The institution is in **Bhubaneswar, Odisha**, not Pune. This was not a minor error — it directly fed into §2's Oracle Cloud region recommendation, which was calculated from a Pune-relative distance.

### 19.2 Infrastructure consequence — Oracle VM region

With the corrected location, the original "Mumbai over Hyderabad" reasoning inverts:

| Service | Available India regions | Distance from Bhubaneswar (straight-line) | Decision |
|---|---|---|---|
| Oracle Cloud (VM) | ap-mumbai-1 (Mumbai), ap-hyderabad-1 (Hyderabad) | Mumbai ~1362km · Hyderabad ~837km | **Switched to Hyderabad (ap-hyderabad-1)** — substantially closer |
| Google Cloud / Firebase (Storage, FCM, Cloud Functions) | asia-south1 (Mumbai), asia-south2 (Delhi) — no Hyderabad option exists | Mumbai ~1362km · Delhi ~1285km | **Kept on Mumbai (asia-south1)** — Google Cloud has no Hyderabad region; of the two real options, Mumbai remains the better choice |

**Result: the VM and Firebase now intentionally live in different regions** — a deliberate tradeoff, not an oversight. The backend-to-Firebase path (VM ↔ Storage/FCM) was always over the public internet regardless of co-location, so this cross-region hop doesn't meaningfully change that path's characteristics. The path that matters most for user-perceived latency — student device ↔ VM (API calls) — gets shorter, since the VM moved closer to the actual user base.

**Explicitly not asserted:** precise millisecond latency figures for either region. The original document stated "Mumbai ~5-8ms, Hyderabad ~18-25ms" as if measured — these were unverified estimates based on the wrong city and have been removed rather than reused. Measure actual latency after the VM is provisioned; don't carry forward invented numbers.

**Why this couldn't be silently patched:** Oracle Cloud Always Free tenancies are locked to a single home region at signup, with no supported transfer path afterward. Since infrastructure was confirmed not yet provisioned as of this correction (2026-07-19), there was a clean window to fix this before it became a costly mistake to reverse. Decision confirmed directly by the project owner rather than assumed.

### 19.3 Documents corrected as part of this pass

- `context.md` (this file) — §1 institution/location, §2 Oracle region + rationale, ADR-003 summary, dept_code labels
- `SiliconInduction_DB_Schema_v4_2.md` — header tagline, Deployment line, dept_code labels, ADR-003 summary
- `SiliconInduction_PRD_v1_4.md` (may need re-versioning to v1.5 if this pushes a version bump — see project owner's call) — Institution field, Project Context box, Phase 0 description, infrastructure glossary entry
- `tasks.md` — ADR-003 cross-reference

### 19.4 What did NOT change

- The institution's core identity, programs, department codes, and every other architectural decision in §1–18 are unaffected — this was a factual correction to two specific fields (name, city) and their one downstream infrastructure consequence (VM region), not a broader redesign.
- Firebase configuration, Cloudflare Tunnel setup, and every other piece of the stack in §2's table are unchanged.

---

## 20. Correction — AI Model Version and Paid-Infrastructure Comparison Findings (2026-07-19)

Second dated correction from the same audit pass as §19, covering two separate findings — one confirmed and applied, one surfaced but explicitly deferred (project stays on free tier).

### 20.1 Gemini model — applied

**What was wrong:** §2's tech stack table specified **Gemini 1.5 Flash** with rate limits "Free: 15 RPM, 1M tokens/day." Verified against Google's own deprecations page (`ai.google.dev/gemini-api/docs/deprecations`, checked 2026-07-19): **Gemini 1.5 (all variants) is fully shut down.**

**What was also wrong, in a first-pass correction that didn't hold up:** a comparative-infrastructure document produced separately proposed `gemini-2.5-flash-lite` as the replacement. Checked against the same source: **`gemini-2.5-flash-lite` retires October 16, 2026** — under 3 months from this correction date. Recommending it would have reintroduced the exact problem being fixed, just on a shorter fuse.

**Applied correction:** **`gemini-3.5-flash`** — GA since May 19, 2026, no shutdown date announced as of this check. Project stays on the free tier (confirmed decision — not moving to a paid Gemini tier). The specific "15 RPM, 1M tokens/day" figures from the old row were **removed rather than reused** — exact current free-tier rate limits live in the AI Studio dashboard (`aistudio.google.com/rate-limit`), which requires login and isn't fetchable as a static page. Verify actual limits there directly when Phase G-8+ AI features are actually being built, rather than trusting any cached figure (including this document's old one, which was itself unverifiable at time of writing).

**Where else this was checked and found NOT to need changes:** `ai_query_log`/`ai_conversations` (§7 table) and the AI Student Chat feature row (§10) only say "Phase G-8+" without naming a specific model version — no correction needed there.

### 20.2 Railway paid-infrastructure claims — surfaced, not applied (project is on free tier)

While fact-checking a separate comparative-statement document (free-tier vs. paid infrastructure, produced for institute review — not part of this context.md's normal scope, but the findings are recorded here since they're infrastructure facts that could matter if the free-tier decision is ever revisited), two claims about a *proposed paid Railway hosting plan* were checked and found materially incorrect:

- **Claimed:** "Railway: 99.9–99.99% uptime SLA by tier." **Found (via Railway's own docs):** Railway's Pro tier carries **no contractual uptime SLA** — SLOs (not contractual SLAs) are offered only to Business Class customers and above; true contractual SLAs are Enterprise-only, negotiated case-by-case. Railway also had a platform-wide ~8-hour outage on May 19, 2026, and 5+ major incidents since November 2025 per third-party status-tracking sources.
- **Claimed:** "~$54–65/month total." **Found:** Railway Pro is billed **$20/seat/month** as a base, plus metered compute on top (per-second billing for RAM/vCPU/egress) — not a flat fee. For a 2-person team (Debansu, Sarthak), base seats alone are $40/month, leaving only $14–25 of the original estimate for compute across 4 containers (API, Strapi, Postgres, Redis) — likely insufficient. Recalculated estimate: **$70–100+/month**, and even that should be treated as a floor, not a ceiling, until measured against real usage.

**Why this is recorded here despite the project being on free tier:** this document is the project's long-term memory. If a future session (or a future person) revisits "should we move to paid infrastructure," these are the verified facts to start from — not the original comparative statement's numbers, which undercount the real cost and overstate the reliability guarantee. No action needed today; this is context preservation only.

### 20.3 Documents corrected as part of this pass

- `context.md` (this file) — §2 Gemini row, this §20
- `comparative-statement.docx` — AI model row, SLA row, compute/cost row, summary paragraph (corrected copy delivered separately, not part of the docs/ tree)
- `_GLOSSARY.md` (Session 3 root file, already reflects Gemini 3.5 Flash as of its initial build — no separate patch needed)

### 20.4 What did NOT change

- The free-tier infrastructure decision itself is unchanged — this section documents findings, it doesn't propose switching to paid hosting.
- No other AI/ML tooling, Firebase configuration, or Oracle VM details are affected by this correction.

