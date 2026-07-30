# SiliconInduction — Database Schema Reference · v4.3

*PostgreSQL 16 · 67 Active Tables · 29 ENUM Types · Silicon University, Bhubaneswar, Odisha*

**Team:** Debansu · Sarthak · B.Tech CSE Batch 2025
**Version:** 4.3 — Faculty Advisor Group restructuring + general schema changes (2026-07-22, applied 2026-07-24): `faculty_advisories`+`student_mentors` replaced by `faculty_advisor_groups` (4-level hierarchy: Advisor Head → Faculty Advisor Group → Faculty Advisor + Student Mentor → ~15 Students), `faculty_advisor_group_rooms` added for event room allocation, `programs` rebuilt around `degree`+`branch` (replaces `program_code`/`dept_code`/`parent_id`), `users.email` added, `antiragging_reports` added, `ai_query_log` promoted from deferred to active, `events.mode` added and `location_id` renamed to `primary_location_id`, `clubs.program_id` and `teachers.employee_id` dropped, `teachers.is_advisor_head` added. Full decision log: ADR-026 through ADR-054 (see §9). **Status: internally decided by the team; not yet cross-verified with the institute** — treat as the working schema, not a final institute-confirmed one; see `decisions.md`.
**Database:** silicon\_app (PostgreSQL 16-alpine)
**ORM:** Drizzle ORM ^0.29 · Drizzle Kit migrations
**Connection:** App → PgBouncer (transaction mode, 500→20) → PostgreSQL
**Cache/Nonce:** Valkey 9-alpine (Redis-compatible)
**File Storage:** Firebase Cloud Storage (asia-south1)
**CMS:** Strapi v5 CE → silicon\_cms DB (separate service)
**Deployment:** Oracle Cloud ARM VM · Hyderabad (ap-hyderabad-1) · Cloudflare Tunnel

---

## Document Notes

| Marker | Meaning |
|---|---|
| ★ | New in v3 |
| ★★ | New/modified in patch v3.1 |
| ★★★ | New in patch v3.3 |
| ★★★★ | New in v3.4 |
| ★★★★★ | New in v3.5 |
| ◆ | New or modified in v4.0 |
| ◇ | DEFERRED — schema-ready, not yet active |
| DROPPED | Removed in v4.0 |

---

## 1. Schema Overview

**v4.3 is a structural revision** (ADR-026–054 — see §9), decided by the team 2026-07-22, applied to this document 2026-07-24, **pending institute confirmation.** Key changes from v4.2:
- `faculty_advisories` + `student_mentors` DROPPED (renamed to `faculty_advisories_archive` / `student_mentors_archive`, frozen, not app-referenced) — replaced by `faculty_advisor_groups`, one row per group per year, modeling the institute's real 4-level hierarchy.
- `faculty_advisor_group_rooms` ADDED — per-event, per-group room allocation.
- `programs` REBUILT — `program_code`/`dept_code`/`parent_id` DROPPED; `degree` (ENUM) + `branch` (VARCHAR) ADDED; `program_type` now GENERATED from `degree`.
- `users.email` ADDED (contact/notification only — SIC/username remains the auth identifier, ADR-001 unchanged).
- `antiragging_reports` ADDED — flagged for institute/policy review.
- `ai_query_log` PROMOTED from deferred to active (no schema change — already fully designed for this use case).
- `events.mode` ADDED (`online`/`offline`, no `hybrid`); `events.location_id` RENAMED to `primary_location_id`.
- `clubs.program_id`, `teachers.employee_id` DROPPED. `teachers.is_advisor_head` ADDED.
- `attendx_sessions`, `announcements` retargeted from `faculty_advisor_id` (teacher) to `faculty_advisor_group_id` (group) — a teacher can lead different groups in different years, so the group is the unambiguous key, not the teacher. `chk_session_mode` relaxed to allow a group scope within event mode (per-group attendance within one shared event).

**v4.2 was a simplification pass.** Key changes from v4.1.1:
- `event_schedules`, `event_instances` DROPPED — no genuine recurring-event use case in induction week; replaced by plain `events` rows + optional `series_label` for grouping similar one-off events. `events.schedule_id` removed. `qna_boards.board_type='schedule'` case removed.
- `student_field_edit_permissions` DROPPED — was a global policy, not a per-student grant; moved to backend config allowlist (`STUDENT_EDITABLE_FIELDS`).
- `question_answers`, `question_answer_votes` ACTIVATED (were deferred) — multi-answer QnA model. `questions.answer`/`answered_by`/`answered_at` are now DEPRECATED (read-only legacy columns, backfilled into `question_answers`).
- `attendx_sessions` gains `chk_session_mode` CHECK constraint enforcing event-linked XOR advisor-group-standalone mutual exclusivity.
- `recurrence_type` ENUM retired (orphaned after event_schedules removal).

**v4.0 was the major version.** Key changes from v3.7:
- `users` + `user_profiles` → `users` (base) + `students` + `teachers` + `guests`
- `user_role` ENUM retired → `user_type` ENUM + boolean flags on teachers
- `locations`, `floor_maps`, `location_nodes`, `location_edges` DROPPED → 13 `campus_*` tables
- `induction_modules`, `module_resources` DROPPED → Strapi CMS owns content
- `module_progress` → `content_progress` (covers Strapi modules + quiz)
- Quiz redesigned: Google-Forms model → Kahoot-style live sessions (5 new tables)
- QnA redesigned: event-scoped → board-based (qna\_boards) supporting college/club/batch/event scopes
- Sub-role context tables added (faculty\_advisories, class\_representatives, event\_volunteers)
- New features: quiz, direct\_messages, app\_feedback, notifications, data\_import\_jobs, induction\_marks
- `location_type` ENUM retired (orphaned after campus table redesign)

| Group | Tables | Active Count |
|---|---|---|
| ① Identity & Auth | users, students, teachers, staff ◆, guests, refresh\_tokens, password\_reset\_tokens ◇, role\_change\_audit, programs | 8 active + 1 deferred |
| ② Sub-roles & Relationships | faculty\_advisor\_groups ◆(v4.3), class\_representatives, event\_volunteers, semester\_advance\_log | 4 (was 5 — faculty\_advisories + student\_mentors merged into 1 table; 2 archived, not counted here) |
| ③ Campus Structure | campus\_nodes, campus\_floor\_nodes, campus\_floor\_assets, campus\_edges, campus\_floor\_edges, campus\_edge\_preferences, campus\_floor\_edge\_costs, campus\_edge\_shapes, campus\_floor\_edge\_shapes, campus\_floor\_permissions, campus\_locked\_routes, campus\_resume\_nav, campus\_route\_optimizations | 13 |
| ④ Induction Events | events, event\_documents ◆, faculty\_advisor\_group\_rooms ◆(v4.3), attendance, session\_feedback, speakers, event\_speakers | 7 (was 6) |
| ⑤ QnA | qna\_boards, questions, question\_votes, question\_answers ◆, question\_answer\_votes ◆ | 5 |
| ⑥ Content & CMS Bridge | content\_progress, content\_access\_log ◆, cms\_permissions, cms\_submissions, announcements, notification\_log, notifications, notification\_preferences, static\_content\_versions | 9 |
| ⑦ Community | clubs, club\_members | 2 |
| ⑧ AttendX | attendx\_sessions, attendx\_nonce\_log, attendx\_disputes, attendx\_overrides, attendx\_scan\_summary, session\_display\_grants | 6 |
| ⑨ Quiz (Live Sessions) | quiz\_questions, quiz\_sessions, quiz\_session\_questions, quiz\_participants, quiz\_answers | 5 |
| ⑩ System & Admin | app\_versions, app\_feedback, direct\_messages, data\_import\_jobs, file\_upload\_policies, induction\_marks, antiragging\_reports ◆(v4.3), ai\_query\_log ◆(v4.3, promoted) | 8 (was 6) |
| ⑪ Deferred / Future | class\_enrollment\_cache ◇, user\_points ◇, point\_events ◇, ai\_conversations ◇, password\_reset\_tokens ◇, class\_attendance\_sessions ◇, class\_attendance\_records ◇, floor\_assistant\_alerts ◇, user\_passkeys ◇ | 9 deferred (was 10 — ai\_query\_log promoted to active) |

**Active: 67 · Deferred: 10 · Archived: 2 (faculty\_advisories\_archive, student\_mentors\_archive — frozen, excluded from Active/Deferred counts) · Grand Total (active+deferred): 77**

---

## 2. ENUM Types (29 active)

| Type | Values | Used On |
|---|---|---|
| **user\_type ◆** | 'student','teacher','guest','staff' | users.user\_type — replaces retired user\_role. 'staff' covers admin/developer/it\_support accounts. |
| **event\_status** | 'draft','pending\_review','published','live','completed','cancelled' | events.status |
| **q\_status** | 'pending','approved','answered','rejected' | questions.status |
| **ann\_priority** | 'low','normal','high','urgent' | announcements.priority, direct\_messages.priority, notifications.priority |
| **ann\_audience ◆** | 'all','students','faculty','volunteers','admin','advisory\_group' | announcements.audience — 'advisory\_group' added v4.2 (Gap B) |
| **checkin\_method** | 'qr','manual','self' | attendance.checkin\_method — LEGACY pre-AttendX records only |
| **club\_role** | 'member','core\_member','lead','co-lead' | club\_members.role |
| **member\_status** | 'pending','active','rejected','left' | club\_members.status |
| **progress\_status** | 'not\_started','in\_progress','completed' | content\_progress.status |
| **notif\_channel** | 'fcm\_push','in\_app','email' | notification\_log.channel |
| **notif\_status** | 'pending','sent','failed','read' | notification\_log.status |
| **node\_type** | 'gate','building','floor\_connector','room','facility','landmark' | campus\_nodes.node\_type, campus\_floor\_nodes.node\_type |
| **edge\_type** | 'walking','lift','staircase','escalator' | campus\_edges.transition\_type, campus\_floor\_edges.transition\_type |
| **session\_mode** | 'class','event' | attendx\_sessions.mode |
| **attend\_method** | 'qr\_scan','manual\_override','dispute\_approved','pwa\_fallback','fallback\_approved' | attendance.method |
| **program\_type** | 'ug','pg','phd' | programs.program\_type — now GENERATED from degree (v4.3), values unchanged |
| **degree\_level ◆** | 'B.Tech','M.Tech','M.Sc','MCA','IMCA' | programs.degree — ◆ NEW v4.3 (ADR-043). Replaces program\_code alongside branch (VARCHAR, not an ENUM — see programs table notes). |
| **event\_mode ◆** | 'online','offline' | events.mode — ◆ NEW v4.3 (ADR-036). No 'hybrid' value, confirmed strictly one or the other. |
| **flush\_status** | 'active','report\_generated','flushed' | attendx\_sessions.flush\_status |
| **dispute\_status** | 'pending','approved','denied' | attendx\_disputes.status |
| **point\_reason** | 'module\_completed','event\_attended','question\_answered','club\_joined','admin\_grant','admin\_deduct','quiz\_completed ◆' | point\_events.reason |
| **cms\_content\_type ◆** | 'food-court-menu','campus-notice','ed-cell-event','placement-news','induction-schedule','startup-story','rd-news','club-event','club-page' | cms\_permissions.content\_type, cms\_submissions.content\_type. club-page: rich editorial content for each club (history, gallery, achievements). Linked via clubs.strapi\_page\_id. |
| **announcement\_category ◆** | 'general','lost\_found','emergency','event','club','placement','academic' | announcements.category |
| **board\_type ◆** | 'college','club','batch','event','standalone' | qna\_boards.board\_type |
| **campus\_storage\_type ◆** | 'file','legacy-svg','file-pending' | campus\_floor\_assets.storage\_type |
| **app\_feedback\_category ◆** | 'feedback\_suggestion','bug\_report','misleading\_info','feature\_request','other' | app\_feedback.category |
| **quiz\_source ◆** | 'library','injected' | quiz\_questions.source |
| **quiz\_session\_status ◆** | 'waiting','active','ended' | quiz\_sessions.status |
| **quiz\_question\_status ◆** | 'queued','active','locked','revealed','skipped' | quiz\_session\_questions.status |

**Retired in v4.0:** `user_role` (replaced by user\_type + boolean flags), `location_type` (orphaned — locations table dropped)
**Retired in v4.2:** `recurrence_type` (orphaned — event\_schedules table dropped)
**Retired in v4.3:** `dept_code` (ADR-044 — nothing else in the schema referenced it; `programs.dept_code` dropped along with it, `hod_id` already sat directly on individual programs so it was never anchoring a real administrative relationship)

---

## 3. Table Definitions

### 3.1 Group ① — Identity & Auth

#### users — BASE TABLE ◆ (redesigned)

*Shared auth fields for all user types. Type-specific data in students/teachers/guests.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | UUIDv7 |
| **username** | VARCHAR(30) | NOT NULL | — | UNIQUE | Institute-seeded SIC for students/teachers. e.g. 24BCSH86, FICXXX123. Auth login key. Never parsed — treated as opaque. |
| **email ◆** | VARCHAR(320) | NULL | NULL | UNIQUE (partial) | ◆ NEW v4.3 (ADR-034). Contact/notification field only — does NOT change ADR-001; username/SIC remains the sole auth identifier. `idx_users_email` (the partial index reserved for this since v4.2 — see §4) is now active: `UNIQUE ON users(email) WHERE email IS NOT NULL`. |
| **password\_hash** | TEXT | NOT NULL | — | — | Argon2id (memoryCost:65536, timeCost:3, parallelism:1). Never in any API response. |
| **mobile\_number** | VARCHAR(15) | NOT NULL | — | — | E.164 format. Required at seeding. |
| **user\_type** | user\_type | NOT NULL | — | — | 'student','teacher','guest','staff'. Drives which joined table exists. Staff = admin/developer/it\_support (separate staff table, not teachers). |
| **is\_active** | BOOLEAN | NOT NULL | TRUE | — | FALSE = soft-deleted. Valkey revoke channel kicks live sessions. |
| **fcm\_token** | TEXT | NULL | NULL | WRITE-ONLY | Column-level privilege: REVOKE SELECT FROM app\_role; GRANT to notif\_service\_role only. Never in any API response. |
| **last\_login\_at** | TIMESTAMPTZ | NULL | NULL | — | Set on successful login. |
| **last\_seen\_at** | TIMESTAMPTZ | NULL | NULL | — | Updated on each authenticated request. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### students ◆ (new — replaces user_profiles for student data)

*1-to-1 with users WHERE user\_type='student'. Institute seeds all fields. Students can edit only fields listed in backend config STUDENT\_EDITABLE\_FIELDS (see §3.2 note — student\_field\_edit\_permissions table removed in v4.2).*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **user\_id** | UUID | NOT NULL | — | PK + FK→users CASCADE | |
| **display\_name** | VARCHAR(100) | NOT NULL | — | — | Shown in app header, Q&A, attendee lists. |
| **batch\_year** | SMALLINT | NOT NULL | — | — | e.g. 2024. Intake year. Critical for year-2 operation. Never parsed from SIC — seeded independently. |
| **batch\_year\_end** | SMALLINT | NOT NULL | — | — | Computed by backend at seeding: batch\_year + programs.duration\_years. Stored, not GENERATED (PostgreSQL GENERATED cannot reference other tables). Admin can override. |
| **section** | VARCHAR(10) | NULL | NULL | — | e.g. 'H', 'A'. Institute-seeded. |
| **roll\_number** | SMALLINT | NULL | NULL | — | Numeric part only (1-150 range). Institute-seeded. |
| **semester** | SMALLINT | NOT NULL | 1 | — | Current semester. Admin-incremented via semester\_advance\_log. Never auto-computed. |
| **program\_id** | UUID | NULL | NULL | FK→programs SET NULL | Student's program/branch. |
| **gender** | VARCHAR(20) | NULL | NULL | CHECK | CHECK (gender IN ('male','female','other','prefer\_not\_to\_say')) |
| **is\_hostelier** | BOOLEAN | NULL | NULL | — | TRUE = hosteler. Used in attendance FCM threshold triggers. |
| **faculty\_advisor\_group\_id ◆** | UUID | NULL | NULL | FK→faculty\_advisor\_groups(id) SET NULL | ◆ v4.3 (ADR-026) — replaces faculty\_advisor\_id. Current advisor/mentor resolved by joining through faculty\_advisor\_groups; attendance.advisor\_id is still denormalized at scan time for historical accuracy (unchanged from v4.2), just sourced via this FK now instead of the dropped faculty\_advisor\_id. |
| **is\_profile\_completed** | BOOLEAN | NOT NULL | FALSE | — | FALSE → API returns requiresProfileCompletion on login. Backend UPDATE must use WHERE is\_profile\_completed=FALSE guard. |
| **profile\_completed\_at** | TIMESTAMPTZ | NULL | NULL | — | Set once when flag transitions to TRUE. |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### teachers ◆ (new — replaces user_profiles for teacher data)

*1-to-1 with users WHERE user\_type='teacher'. Teachers are faculty only — admin/developer privileges live on the separate staff table (ADR-015).*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **user\_id** | UUID | NOT NULL | — | PK + FK→users CASCADE | |
| **display\_name** | VARCHAR(100) | NOT NULL | — | — | |
| ~~**employee\_id**~~ | — | — | — | — | DROPPED v4.3 (ADR-033) — never used in practice, no institute data populated it. `idx_teachers_employee` dropped with it. |
| **program\_id** | UUID | NULL | NULL | FK→programs SET NULL | Teacher's department. |
| **designation** | VARCHAR(150) | NULL | NULL | — | e.g. 'Assistant Professor', 'HOD' |
| **is\_hod** | BOOLEAN | NOT NULL | FALSE | — | Head of Department flag. |
| **is\_faculty\_incharge** | BOOLEAN | NOT NULL | FALSE | — | Faculty incharge of a club/cell. Set alongside clubs.faculty\_incharge FK. |
| **is\_faculty\_advisor** | BOOLEAN | NOT NULL | FALSE | — | Has an active faculty\_advisor\_groups row as faculty\_advisor\_id (corrected v4.3 — previously referenced the now-dropped faculty\_advisories table). |
| **is\_advisor\_head ◆** | BOOLEAN | NOT NULL | FALSE | — | ◆ NEW v4.3 (ADR-032). TRUE whenever this teacher is referenced as advisor\_head\_id in any active faculty\_advisor\_groups row; cleared when they no longer are. Same denormalized-fast-read-cache pattern as is\_hod/is\_faculty\_incharge/is\_faculty\_advisor (ADR-013) — real authorization always checks faculty\_advisor\_groups itself, never this boolean alone. |
| **office\_node\_id ◆** | UUID | NULL | NULL | FK→campus\_nodes SET NULL | ◆ NEW. Teacher's office/room location in the campus graph. Used by Campus Navigator for "find this teacher" search. Set when institute seeds teacher data. |
| **is\_profile\_completed** | BOOLEAN | NOT NULL | FALSE | — | |
| **profile\_completed\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

NOTE: Admin and developer privilege moved to staff table (ADR-015). Teachers are faculty only — no system-level privilege flags.

#### guests ◆ (restructured from guest_users)

*1-to-1 with users WHERE user\_type='guest'. Separate auth middleware — guest token never touches users table directly.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **user\_id** | UUID | NOT NULL | — | PK + FK→users CASCADE | |
| **name** | VARCHAR(100) | NOT NULL | — | — | Real name (not display\_name — guests self-identify). |
| **location** | VARCHAR(200) | NULL | NULL | — | Self-reported city/area. |
| **organisation** | VARCHAR(150) | NULL | NULL | — | Company, college, or institution. |
| **purpose** | VARCHAR(100) | NULL | NULL | CHECK | CHECK (purpose IN ('parent','industry','media','alumni','prospective\_student')) |
| **batch\_year\_interest** | SMALLINT | NULL | NULL | — | Batch the guest is associated with (e.g. parent of 2024 student). |
| **is\_profile\_completed** | BOOLEAN | NOT NULL | FALSE | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### staff ◆ (new — system operators: admin, developer, IT support)

*1-to-1 with users WHERE user\_type='staff'. Admin and developer are NOT teachers — they are dedicated system operators. ADR-015 supersedes ADR-010.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **user\_id** | UUID | NOT NULL | — | PK + FK→users CASCADE | |
| **display\_name** | VARCHAR(100) | NOT NULL | — | — | |
| **staff\_role** | TEXT | NOT NULL | — | CHECK | CHECK (staff\_role IN ('admin','developer','it\_support')). admin = full system access. developer = full system + DB-level access (Debansu, Sarthak). it\_support = read-only admin. |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

DB privilege model:
- staff\_role = 'developer' → developer\_role DB permissions (full access)
- staff\_role = 'admin' → admin\_role DB permissions
- staff\_role = 'it\_support' → read-only admin\_role permissions

NOTE: staff table is restricted at DB level — app\_role cannot INSERT or
UPDATE staff rows. Changes must go through developer\_role directly.
All staff account creation/changes logged to role\_change\_audit.

#### programs (rebuilt v4.3 — degree/branch replaces program_code/dept_code, ADR-043/044/053)

*Rebuilt around the institute's own Degree/Branch/Program/Program\_Type/Duration table (confirmed in full, all 15 programs), not the original flat program\_code. program\_code (a single flat code, ambiguous across degree levels) is replaced by two columns matching the institute's model directly: degree (a small, stable ENUM) and branch (the institute's actual growing specialization list — deliberately VARCHAR, not an ENUM, since unlike degree this list grows year to year and an ENUM would mean a recreation every addition). program\_type is no longer independently entered — it's derived from degree, since program\_type's 3 buckets (ug/pg/phd) aren't fine-grained enough to prevent two different PG-level degrees sharing a branch from colliding, but (degree, branch) can't collide, because degree is the actual finer-grained axis in the institute's own data model.*

```sql
CREATE TYPE degree_level AS ENUM ('B.Tech', 'M.Tech', 'M.Sc', 'MCA', 'IMCA');
```

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **degree ◆** | degree\_level | NOT NULL | — | — | ◆ v4.3. Replaces program\_code. B.Tech / M.Tech / M.Sc / MCA / IMCA. |
| **branch ◆** | VARCHAR(50) | NOT NULL | — | — | ◆ v4.3. Replaces program\_code. e.g. CSE / ECE / EEE / EIE / ELV / DATA SCIENCE / MOLECULAR MEDICINE / DHMS / VLSI / EEIIoT / MCA / IMCA. Deliberately not an ENUM — this list grows, degree doesn't. For MCA/IMCA, degree/branch/program\_name are all the same string (no sub-branch under either) — expected, not a data bug. |
| **program\_name** | VARCHAR(200) | NOT NULL | — | — | e.g. 'Computer Science Engineering'. Institute-supplied directly for all 15 programs — no longer a derived/guessed value. |
| **program\_type** | program\_type | NOT NULL | GENERATED | — | Now GENERATED ALWAYS AS (CASE degree WHEN 'B.Tech' THEN 'ug' ELSE 'pg' END) STORED — derived from degree, not independently entered. 'ug'/'pg'/'phd' unchanged as the underlying ENUM, though no current program maps to 'phd'. |
| ~~**dept\_code**~~ | — | — | — | — | DROPPED v4.3 (ADR-044). Nothing else in the schema referenced it (no FK, no dependent logic) — hod\_id already sits directly on individual programs, so dept\_code was never anchoring a real administrative relationship, just a display tag. `DROP TYPE dept_code;` along with the column. If a real "Schools/Departments" concept shows up later (its own HOD, its own budget, its own faculty roster), build a proper departments table then — the same "build it properly once the need is real" call already made for event\_schedules (ADR-017) and student\_field\_edit\_permissions (ADR-016). |
| **duration\_years ◆** | SMALLINT | NOT NULL | 4 | — | Program duration. Used to compute students.batch\_year\_end at seeding. B.Tech=4, IMCA=5, MBA=2, PhD=3+. |
| ~~**parent\_id**~~ | — | — | — | — | DROPPED v4.3 (ADR-053). Self-reference for a program hierarchy — never used in practice, blank on every real program row across all 15 programs. `trg_programs_no_cycle` trigger and `idx_programs_parent` dropped along with it. |
| **hod\_id** | UUID | NULL | NULL | FK→teachers(user\_id) SET NULL | |
| **description** | TEXT | NULL | NULL | — | |
| **is\_active** | BOOLEAN | NOT NULL | TRUE | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

UNIQUE `uq_programs_degree_branch ON (degree, branch)` — replaces the old `program_code` UNIQUE constraint.

```sql
-- Migration shape (see §8 for the full v4.2→v4.3 migration notes):
ALTER TABLE programs
  ADD COLUMN degree degree_level NULL,
  ADD COLUMN branch VARCHAR(50) NULL;
-- one-time backfill from the institute's Degree/Branch/Program/Program_Type/Duration table
ALTER TABLE programs
  ALTER COLUMN degree SET NOT NULL,
  ALTER COLUMN branch SET NOT NULL;
ALTER TABLE programs DROP CONSTRAINT programs_program_code_key;
ALTER TABLE programs DROP COLUMN program_code;
ALTER TABLE programs ADD CONSTRAINT uq_programs_degree_branch UNIQUE (degree, branch);
ALTER TABLE programs DROP COLUMN program_type;
ALTER TABLE programs ADD COLUMN program_type program_type GENERATED ALWAYS AS (
  CASE degree
    WHEN 'B.Tech' THEN 'ug'
    WHEN 'M.Tech' THEN 'pg'
    WHEN 'M.Sc'   THEN 'pg'
    WHEN 'MCA'    THEN 'pg'
    WHEN 'IMCA'   THEN 'pg'
  END::program_type
) STORED;
ALTER TABLE programs DROP COLUMN dept_code;
DROP TYPE dept_code;
DROP TRIGGER trg_programs_no_cycle ON programs;
ALTER TABLE programs DROP COLUMN parent_id;
```

#### refresh_tokens (unchanged)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **user\_id** | UUID | NOT NULL | — | FK→users CASCADE | |
| **token\_hash** | TEXT | NOT NULL | — | UNIQUE | SHA-256 of raw token. Raw token never stored. |
| **device\_info** | TEXT | NULL | NULL | — | User-Agent for session management. |
| **ip\_address** | INET | NULL | NULL | — | Client IP at issue time. |
| **expires\_at** | TIMESTAMPTZ | NOT NULL | — | — | 7 days (extended during induction per concerns\_v2). |
| **revoked\_at** | TIMESTAMPTZ | NULL | NULL | — | NULL = active. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### role_change_audit (updated — logs flag changes not ENUM)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **target\_user\_id** | UUID | NOT NULL | — | FK→users RESTRICT | |
| **changed\_by** | UUID | NOT NULL | — | FK→users RESTRICT | |
| **change\_type** | TEXT | NOT NULL | — | — | e.g. 'staff\_role\_assigned','staff\_account\_created','staff\_role\_changed','advisor\_assigned','faculty\_incharge\_assigned','hod\_assigned' |
| **old\_value** | TEXT | NULL | NULL | — | Previous value as text. |
| **new\_value** | TEXT | NOT NULL | — | — | New value as text. |
| **requester\_ip** | TEXT | NULL | NULL | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### password_reset_tokens ◇ DEFERRED

Schema-ready. Not active — email delivery not provisioned. Admin-initiated reset via PATCH /admin/users/:id/reset-password only. Activates with no DDL change when email is enabled.

NOTE (v4.2): This table is for the *forgot-password* flow only (locked-out user, no valid session, proves identity via emailed token). It is NOT needed for in-app *password change* (logged-in user re-enters current password to set a new one) — that flow requires zero new schema. It's a stateless `PATCH /users/me/password` endpoint: verify submitted current password against `users.password_hash` (Argon2id compare), then `UPDATE users SET password_hash = ...` if it matches. The JWT itself is the identity proof; no token table involved. Build password-change now; leave this table deferred until forgot-password (email-based) is actually needed.

---

### 3.2 Group ② — Sub-roles & Relationships

#### faculty_advisor_groups ◆ (v4.3 — replaces faculty_advisories + student_mentors, ADR-026)

*The institute's real structure: a 4-level hierarchy per academic year — Advisor Head → (4-5) Faculty Advisor Groups → 1 Faculty Advisor + 1 Student Mentor + ~15 Students. One row per group per year, replacing the two separate relationship tables from v4.2. A mid-year advisor/mentor swap is now a single UPDATE on this row instead of a revoke-and-reinsert on the old faculty_advisories table — students never move rows when their advisor changes, only when they change groups (see students.faculty_advisor_group_id below).*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | ◆ NEW v4.3. Every FK in the schema targets this, never `group_name` (ADR-027) — same convention as `campus_nodes` getting a UUID PK even though `name` is unique and human-readable (ADR-011); `programs.program_code` was similarly never used as an FK target before it was dropped (v4.3, ADR-044) — `program_id`/`programs.id` always was. |
| **group\_name** | VARCHAR(20) | NOT NULL | — | UNIQUE | Institute-facing business key, e.g. `'FA26-01-01'`. Never parsed for logic — same treatment as `users.username`. |
| **academic\_year** | SMALLINT | NOT NULL | — | — | e.g. 2026. Queryable directly — not parsed out of `group_name`. |
| **advisor\_head\_id** | UUID | NOT NULL | — | FK→teachers(user\_id) RESTRICT | ◆ NEW v4.3 role in the hierarchy — see `teachers.is_advisor_head` below. |
| **faculty\_advisor\_id** | UUID | NOT NULL | — | FK→teachers(user\_id) RESTRICT | |
| **student\_mentor\_id** | UUID | NULL | NULL | FK→students(user\_id) SET NULL | |
| **max\_students** | SMALLINT | NOT NULL | 15 | CHECK (max\_students > 0) | |
| **is\_active** | BOOLEAN | NOT NULL | TRUE | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

INDEX `idx_fa_groups_head ON (advisor_head_id)`
UNIQUE `uq_fa_groups_advisor_year ON (faculty_advisor_id, academic_year)` — one Faculty Advisor Group per teacher per year (ADR-045). A teacher can lead different groups in different years, never two groups the same year — this is also why `attendx_sessions`/`announcements` key on `faculty_advisor_group_id` directly rather than `faculty_advisor_id` (ADR-029): the same teacher can map to a different group across years, so the group is the unambiguous reference, the teacher isn't.

**students table gains:**
```
ALTER TABLE students ADD COLUMN faculty_advisor_group_id UUID NULL
  REFERENCES faculty_advisor_groups(id) ON DELETE SET NULL;
ALTER TABLE students DROP COLUMN faculty_advisor_id;
```

**Reassignment history:** no dedicated audit table — `role_change_audit` (already exists) gains three new `change_type` values: `faculty_advisor_group_advisor_changed`, `faculty_advisor_group_mentor_changed`, `faculty_advisor_group_head_changed` (ADR-028). Avoids recreating the kind of table `student_field_edit_permissions` turned out to be (ADR-016) — a policy/log concern, not per-row relational data.

**New trigger** `trg_fa_group_max_students` (BEFORE INSERT/UPDATE ON students): raises if the count of students with this `faculty_advisor_group_id` would exceed that group's `max_students`. Replaces `faculty_advisories_max15` (dropped, see §6 Triggers).

**Legacy data (ADR-030):** the old `faculty_advisories` and `student_mentors` tables are renamed to `faculty_advisories_archive` / `student_mentors_archive` — kept, frozen, not referenced by the app (not force-migrated into `event_volunteers`, which would have required inventing placeholder events that misrepresent the data — a mentor's role isn't tied to any one event). Same "deprecate, don't drop" treatment already used for `questions.answer`/`answered_by`/`answered_at` (ADR-018). Their old indexes (`uq_active_advisor`, `idx_faculty_advisories_teacher`, `idx_faculty_advisories_active`, `uq_active_mentor`, `idx_student_mentors_advisor`, `idx_student_mentors_student`) and the `faculty_advisories_max15` trigger are dropped along with the active use of these tables — the archived tables themselves keep their data, just no live indexes/triggers maintaining it.

#### class_representatives ◆

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **student\_id** | UUID | NOT NULL | — | FK→students(user\_id) CASCADE | |
| **program\_id** | UUID | NOT NULL | — | FK→programs CASCADE | |
| **section** | VARCHAR(10) | NOT NULL | — | — | e.g. 'H' |
| **academic\_year** | SMALLINT | NOT NULL | — | — | |
| **assigned\_by** | UUID | NOT NULL | — | FK→teachers(user\_id) RESTRICT | |
| **assigned\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

UNIQUE: (program\_id, section, academic\_year) — one CR per section per year.

#### event_volunteers ◆

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **student\_id** | UUID | NOT NULL | — | FK→students(user\_id) CASCADE | |
| **event\_id** | UUID | NOT NULL | — | FK→events CASCADE | |
| **role\_label** | VARCHAR(100) | NULL | NULL | — | e.g. 'Registration Desk', 'Coordinator' |
| **assigned\_by** | UUID | NOT NULL | — | FK→teachers(user\_id) RESTRICT | |
| **academic\_year** | SMALLINT | NOT NULL | — | — | |
| **assigned\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

UNIQUE: (student\_id, event\_id)

#### ~~student_field_edit_permissions~~ — REMOVED in v4.2

*Was a global editability policy ('gender', 'is\_hostelier' editable; everything else locked), not a genuine per-student grant. Moved to backend config: `STUDENT_EDITABLE_FIELDS = ['gender', 'is_hostelier', ...]` checked at the API layer on PATCH /students/me. No DB table — this is a static policy, not per-user data. If a genuine per-student override need ever arises (e.g. admin manually unlocks one field for one student due to a data-entry error), handle it as a one-off direct UPDATE by admin rather than reintroducing the table.*

#### semester_advance_log ◆

*Immutable audit of batch-wide semester increments.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **batch\_year** | SMALLINT | NOT NULL | — | — | Which batch was advanced. |
| **from\_semester** | SMALLINT | NOT NULL | — | — | |
| **to\_semester** | SMALLINT | NOT NULL | — | — | |
| **program\_id ◆** | UUID | NULL | NULL | FK→programs SET NULL | ◆ NEW. Scopes the advance to a specific program/department. NULL = university-wide batch advance across all programs. |
| **advanced\_by** | UUID | NOT NULL | — | FK→users(id) RESTRICT | Staff or teacher (HOD) who triggered it. FK target changed from teachers(user\_id). |
| **advanced\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **notes** | TEXT | NULL | NULL | — | |

---

### 3.3 Group ③ — Campus Structure (13 tables — full replacement of 4 old tables)

*Replaces: locations, floor\_maps, location\_nodes, location\_edges (all DROPPED in v4.0)*
*All campus\_nodes.id are UUID PKs — not TEXT. Human-readable name stored as UNIQUE TEXT column. (ADR-011)*

#### campus_nodes

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | UUID — not TEXT. See ADR-011. |
| **name** | TEXT | NOT NULL | — | UNIQUE | Human-readable identifier. e.g. "ECE Building 1", "Main Gate". Used in admin UI. |
| **node\_type** | node\_type | NOT NULL | — | — | gate, building, floor\_connector, room, facility, landmark |
| **is\_accessible** | BOOLEAN | NOT NULL | TRUE | — | FALSE = not wheelchair accessible. Used in accessibility routing. |
| **building\_ref** | TEXT | NULL | NULL | — | Groups nodes by building for campus-level filtering. |
| **pos\_x** | FLOAT | NULL | NULL | — | SVG canvas X position. NULL until placed by admin map editor. |
| **pos\_y** | FLOAT | NULL | NULL | — | SVG canvas Y position. NULL until placed by admin map editor. |
| **placed** | BOOLEAN | NOT NULL | GENERATED | — | GENERATED ALWAYS AS (pos\_x IS NOT NULL AND pos\_y IS NOT NULL) STORED |
| **is\_active** | BOOLEAN | NOT NULL | TRUE | — | Inactive node excluded from Dijkstra graph. |
| **description ◆** | TEXT | NULL | NULL | — | ◆ NEW v4.3 (ADR-039). General "tap a node to see its info" field — covers bus stops (node\_type='facility'/'landmark') and any other facility/landmark, not a bus-specific special case. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### campus_floor_nodes

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **campus\_node\_id** | UUID | NOT NULL | — | FK→campus\_nodes CASCADE | Parent outdoor node (building entry point / stairwell top). |
| **floor\_map\_id** | UUID | NOT NULL | — | FK→campus\_floor\_assets CASCADE | Which floor plan this node belongs to. |
| **name** | TEXT | NOT NULL | — | — | e.g. "Block A 3F Room 301" |
| **node\_type** | node\_type | NOT NULL | — | — | |
| **is\_accessible** | BOOLEAN | NOT NULL | TRUE | — | |
| **pos\_x** | FLOAT | NULL | NULL | — | |
| **pos\_y** | FLOAT | NULL | NULL | — | |
| **placed** | BOOLEAN | NOT NULL | GENERATED | — | GENERATED ALWAYS AS (pos\_x IS NOT NULL AND pos\_y IS NOT NULL) STORED |
| **is\_active** | BOOLEAN | NOT NULL | TRUE | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### campus_floor_assets

*Floor access controlled entirely by campus\_floor\_permissions table. No is\_public flag here to avoid duplication.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **building** | TEXT | NOT NULL | — | UNIQUE w/floor | e.g. 'cse\_block', 'admin\_block' |
| **floor\_number** | SMALLINT | NOT NULL | — | UNIQUE w/building | 0=ground, -1=basement |
| **storage\_type** | campus\_storage\_type | NOT NULL | 'file-pending' | — | 'file' = Firebase Storage, 'legacy-svg' = inline SVG, 'file-pending' = not yet uploaded |
| **file\_path** | TEXT | NULL | NULL | — | Firebase Storage URL when storage\_type='file'. Strapi CDN URL supported. |
| **svg\_width** | FLOAT | NULL | NULL | — | Canvas coordinate space width — scales node positions. |
| **svg\_height** | FLOAT | NULL | NULL | — | Canvas coordinate space height. |
| **is\_active** | BOOLEAN | NOT NULL | TRUE | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### campus_edges

*Outdoor/campus-level edges. Canonical ordering: node\_a UUID string < node\_b UUID string.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **node\_a** | UUID | NOT NULL | — | FK→campus\_nodes CASCADE | Canonical: node\_a < node\_b (UUID string comparison) |
| **node\_b** | UUID | NOT NULL | — | FK→campus\_nodes CASCADE | |
| **directions\_a\_to\_b** | TEXT | NOT NULL | — | — | Step text from A→B. |
| **directions\_b\_to\_a** | TEXT | NOT NULL | — | — | Step text from B→A. |
| **transition\_type** | edge\_type | NOT NULL | 'walking' | — | walking, lift, staircase, escalator |
| **is\_active** | BOOLEAN | NOT NULL | TRUE | — | FALSE = blocked path. Excluded from Dijkstra. |
| **is\_accessible ◆** | BOOLEAN | NOT NULL | TRUE | — | ◆ NEW. FALSE = this edge is not wheelchair accessible (steps, steep ramp). Dijkstra excludes these edges when accessibility routing is requested. |

CHECK: (node\_a::text < node\_b::text) — enforces canonical ordering.

#### campus_floor_edges

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **floor\_node\_a** | UUID | NOT NULL | — | FK→campus\_floor\_nodes CASCADE | |
| **floor\_node\_b** | UUID | NOT NULL | — | FK→campus\_floor\_nodes CASCADE | |
| **stairwell\_node** | UUID | NULL | NULL | FK→campus\_nodes SET NULL | Bridge to outdoor graph for stairwell/lift transitions. |
| **directions\_a\_to\_b** | TEXT | NOT NULL | — | — | |
| **directions\_b\_to\_a** | TEXT | NOT NULL | — | — | |
| **transition\_type** | edge\_type | NOT NULL | 'walking' | — | |
| **is\_active** | BOOLEAN | NOT NULL | TRUE | — | |
| **is\_accessible ◆** | BOOLEAN | NOT NULL | TRUE | — | ◆ NEW. FALSE = this indoor edge is not accessible (steps, narrow corridor). Excluded from accessibility-mode routing. |

#### campus_edge_preferences

*Sparse — only edges with non-default preferences have a row.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **edge\_id** | UUID | NOT NULL | — | PK + FK→campus\_edges CASCADE | |
| **preference** | FLOAT | NOT NULL | 1.0 | — | Dijkstra weight multiplier. Higher = less preferred. |
| **preference\_floor** | FLOAT | NOT NULL | 1.0 | — | Minimum value enforced by route optimizer. |
| **preference\_locked** | BOOLEAN | NOT NULL | FALSE | — | TRUE = locked route constraint applies. |

#### campus_floor_edge_costs

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **floor\_edge\_id** | UUID | NOT NULL | — | PK + FK→campus\_floor\_edges CASCADE | |
| **cost\_override** | FLOAT | NOT NULL | — | — | Per-edge cost override for pathfinding. |

#### campus_edge_shapes

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **edge\_id** | UUID | NOT NULL | — | PK + FK→campus\_edges CASCADE | |
| **bend\_points** | JSONB | NOT NULL | '[]' | — | Array of {x,y} bend coordinates for curved path rendering. |

#### campus_floor_edge_shapes

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **floor\_edge\_id** | UUID | NOT NULL | — | PK + FK→campus\_floor\_edges CASCADE | |
| **bend\_points** | JSONB | NOT NULL | '[]' | — | |

#### campus_floor_permissions

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **floor\_map\_id** | UUID | NOT NULL | — | PK + FK→campus\_floor\_assets CASCADE | |
| **is\_public** | BOOLEAN | NOT NULL | TRUE | — | Future: role-based columns added here. |

#### campus_locked_routes

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **name** | TEXT | NOT NULL | — | — | e.g. "Main Gate to Admin Block" |
| **path** | JSONB | NOT NULL | — | — | Ordered array of campus\_node UUIDs. |
| **is\_accessible** | BOOLEAN | NOT NULL | TRUE | — | |
| **created\_by** | UUID | NOT NULL | — | FK→users(id) RESTRICT | Teacher or staff (admin/developer) can create locked routes. API check: user\_type IN ('teacher','staff'). |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### campus_resume_nav ◆ (updated — user_id now FK→users UUID)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **user\_id** | UUID | NOT NULL | — | FK→users CASCADE | Was TEXT in prototype (D-002). Now proper UUID FK. |
| **session\_data** | JSONB | NOT NULL | — | — | Current navigation state snapshot. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **expires\_at** | TIMESTAMPTZ | NOT NULL | GENERATED | — | GENERATED ALWAYS AS (created\_at + INTERVAL '12 hours') STORED |

UNIQUE: (user\_id) — one active resume session per user.

**Clarified 2026-07-24 (previously undocumented upsert behavior):** a new navigation start is a full `INSERT ... ON CONFLICT (user_id) DO UPDATE SET session_data = EXCLUDED.session_data, created_at = NOW()` — `created_at` IS reset on every upsert, which resets `expires_at` (GENERATED from `created_at`) along with it. This means the 12-hour window always measures from the *most recent* navigation start, not the first one ever recorded for that user — a student actively re-using navigation won't have their session expire out from under them mid-use.

#### campus_route_optimizations ◆

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **triggered\_by** | UUID | NOT NULL | — | FK→users(id) RESTRICT | Staff (admin/developer) only. Endpoint: POST /admin/campus/optimize-routes. API check: user\_type = 'staff' AND staff\_role IN ('admin','developer'). |
| **triggered\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **constraints\_in** | JSONB | NOT NULL | — | — | Snapshot of campus\_locked\_routes used as optimizer input. |
| **changes\_made** | INT | NOT NULL | 0 | — | Number of campus\_edge\_preferences rows updated. |
| **notes** | TEXT | NULL | NULL | — | |

---

### 3.4 Group ④ — Induction Events

#### events (updated)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **title** | VARCHAR(200) | NOT NULL | — | — | |
| **description** | TEXT | NULL | NULL | — | |
| **primary\_location\_id ◆** | UUID | NULL | NULL | FK→campus\_nodes SET NULL | ◆ Renamed from location\_id in v4.3 (ADR-054) — same FK target (campus\_nodes(id)), same behavior, plain rename. "Primary" anticipates a possible future secondary/overflow-location column (e.g. an event split across two rooms) without needing another rename later — no such column exists yet, this is naming headroom only. |
| **club\_id ◆** | UUID | NULL | NULL | FK→clubs SET NULL | ◆ NEW. NULL = institute-wide event. Set for club-specific events. |
| **series\_label ◆** | TEXT | NULL | NULL | — | ◆ NEW in v4.2. Free-text grouping label for visually linking similar one-off events in the UI (e.g. "Welcome Talk" appearing 3 times). Replaces event\_schedules/event\_instances — no rule-based recurrence engine, just optional cosmetic grouping. NULL = standalone event. |
| **mode ◆** | event\_mode | NOT NULL | 'offline' | — | ◆ NEW v4.3 (ADR-036). `('online', 'offline')` — no `hybrid` value, confirmed strictly one or the other. Online events are rare (once or twice a year); the join link for those goes in the existing `description` field above rather than a dedicated `meeting_url` column (ADR-049 — not worth a column for something this infrequent). |
| **starts\_at** | TIMESTAMPTZ | NOT NULL | — | — | |
| **ends\_at** | TIMESTAMPTZ | NOT NULL | — | CHECK | CHECK (ends\_at > starts\_at) |
| **status** | event\_status | NOT NULL | 'draft' | — | draft→pending\_review→published→live→completed/cancelled |
| **is\_live\_session** | BOOLEAN | NOT NULL | FALSE | — | TRUE enables Q&A WebSocket endpoint. |
| **capacity** | SMALLINT | NULL | NULL | — | NULL = unlimited. |
| **target\_batch\_year** | SMALLINT | NULL | NULL | — | NULL = all batches. |
| **auto\_publish\_at ◆** | TIMESTAMPTZ | NULL | NULL | — | ◆ NEW in v4.2 (relocated from dropped event\_schedules). When to auto-transition draft→published. Handled by pg\_cron job. NULL = manual publish only. |
| **reminder\_mins ◆** | SMALLINT[] | NULL | NULL | — | ◆ NEW in v4.2 (relocated from dropped event\_schedules). e.g. {30,10} = notify 30min + 10min before event. FCM triggered by pg\_cron. NULL = no automated reminder. |
| **created\_by** | UUID | NOT NULL | — | FK→users(id) RESTRICT | Teacher or staff. Permission rules: staff=all events; HOD=dept-scoped; faculty\_incharge=club-scoped; normal teacher=limited. API-layer enforcement. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### ~~event_schedules~~ / ~~event_instances~~ — REMOVED in v4.2

*Dropped: no genuine rule-based recurring-event use case exists in induction week — every event, even visually "repeating" ones (e.g. the same orientation talk given to 3 sections), is created as an independent one-off `events` row. The two-table recurrence-template + materialized-occurrence design was built for a use case (auto-generating N future occurrences from an RRULE, with per-occurrence cancel/reschedule) that induction week never actually needed, and it added a 3-table join (events + event\_schedules + event\_instances) for every recurring-event read.*

*Replacement: plain `events` rows. Optional `events.series_label` (new column, see above) lets the UI visually group similar one-off events without any recurrence engine. `auto_publish_at` and `reminder_mins` — the two genuinely useful capabilities from event\_schedules — moved directly onto `events` as nullable columns.*

*If a true rule-based recurring series becomes a real need later (e.g. a daily 8am briefing that must auto-generate future dated instances unattended), reintroduce a dedicated recurrence table at that time — don't speculatively rebuild it now.*

#### attendance (updated)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | Surrogate PK (v3.1 #5 — composite PK blocked multi-session events). |
| **event\_id ◆** | UUID | NULL | NULL | FK→events SET NULL | ◆ NULL for standalone AttendX sessions (advisor group morning/evening attendance). SET NULL on event delete. NOT NULL for event-linked attendance. |
| **user\_id** | UUID | NOT NULL | — | FK→students(user\_id) CASCADE | ◆ Now explicitly FK→students(user\_id). Only students mark attendance. |
| **advisor\_id** | UUID | NULL | NULL | FK→teachers(user\_id) SET NULL | Denormalized at scan time from students.faculty\_advisor\_group\_id → faculty\_advisor\_groups.faculty\_advisor\_id (updated v4.3 — source changed when students.faculty\_advisor\_id was dropped for ADR-026; this column itself and its historical-accuracy purpose are unchanged). |
| **is\_hostelier ◆** | BOOLEAN | NOT NULL | FALSE | — | ◆ NEW. Denormalized from students.is\_hostelier at scan time. Required for attendance FCM threshold triggers without JOIN cost. |
| **checked\_in\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **checkin\_method** | checkin\_method | NOT NULL | 'manual' | — | LEGACY — pre-AttendX records only. DO NOT REMOVE. |
| **session\_id** | UUID | NULL | NULL | FK→attendx\_sessions SET NULL | NULL for pre-AttendX legacy records. |
| **method** | attend\_method | NOT NULL | 'qr\_scan' | — | qr\_scan, manual\_override, dispute\_approved, pwa\_fallback, fallback\_approved |
| **device\_hash** | VARCHAR | NULL | NULL | — | SHA-256 of {android\_id or identifierForVendor}:{app\_install\_uuid}. WIRE value is HMAC-SHA256(JWT, device\_string) — backend verifies HMAC then stores SHA-256 only. Never in API response. |
| **is\_override** | BOOLEAN | NOT NULL | FALSE | — | TRUE = teacher manually marked present. |
| **override\_reason** | VARCHAR | NULL | NULL | — | Populated when is\_override=TRUE. |
| **session\_feedback\_id** | UUID | NULL | NULL | FK→session\_feedback RESTRICT | ◆ ON DELETE RESTRICT (v3.5 #R1). NULL for legacy/override rows. Mandatory for all non-legacy non-override scans. |

UNIQUE indexes:
- `uq_attendance_session_user ON (session_id, user_id) WHERE session_id IS NOT NULL`
- `uq_attendance_event_user_legacy ON (event_id, user_id) WHERE session_id IS NULL AND event_id IS NOT NULL`

#### session_feedback (unchanged from v3.7)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **session\_id** | UUID | NOT NULL | — | FK→attendx\_sessions CASCADE | |
| **user\_id** | UUID | NOT NULL | — | FK→students(user\_id) CASCADE | ◆ Now FK→students explicitly. |
| **rating** | SMALLINT | NOT NULL | — | CHECK | CHECK (rating BETWEEN 1 AND 5). Required. |
| **comment** | TEXT | NULL | NULL | CHECK | CHECK (char\_length(comment) <= 1000). Optional. |
| **submitted\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | Set by backend. Do NOT pass from client. |

UNIQUE: (session\_id, user\_id)

#### speakers (unchanged structure, updated notes)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **name** | VARCHAR(150) | NOT NULL | — | — | |
| **designation** | VARCHAR(200) | NULL | NULL | — | |
| **organisation** | VARCHAR(150) | NULL | NULL | — | |
| **bio** | TEXT | NULL | NULL | — | |
| **avatar\_url** | TEXT | NULL | NULL | — | Firebase Storage /speakers/ folder. Admin-managed. |
| **is\_external** | BOOLEAN | NOT NULL | TRUE | — | FALSE = speaker also has a users row (teacher). |
| **linkedin\_url** | TEXT | NULL | NULL | — | Optional. No uniqueness enforced. |
| **user\_id** | UUID | NULL | NULL | FK→users SET NULL | Back-link if speaker has a system account. NULL = external. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### event_speakers (unchanged)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **event\_id** | UUID | NOT NULL | — | PK + FK→events CASCADE | |
| **speaker\_id** | UUID | NOT NULL | — | PK + FK→speakers CASCADE | |
| **role\_label** | VARCHAR(100) | NULL | NULL | — | e.g. 'Keynote Speaker','Panelist','Moderator' |

#### event\_documents ◆ (new)

*Documents (Strapi content) linked to an event with a configurable release time. Enables pre-event document release (e.g. 1 day before) or post-event release (e.g. after session ends, when students are home). A quiz can be linked to a specific event document via quiz\_sessions.event\_document\_id.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **event\_id** | UUID | NOT NULL | — | FK→events CASCADE | Which event this document belongs to. |
| **strapi\_doc\_id** | TEXT | NOT NULL | — | — | Strapi document ID for the actual content (PDF, module, etc.). |
| **title** | TEXT | NOT NULL | — | — | Denormalized document title for display without Strapi call. |
| **description** | TEXT | NULL | NULL | — | Short description of the document. |
| **released\_at** | TIMESTAMPTZ | NULL | NULL | — | NULL = immediately available. Set = document visible only after this timestamp. Flutter checks released\_at <= NOW() before showing. |
| **created\_by** | UUID | NOT NULL | — | FK→users(id) RESTRICT | Teacher or staff. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

INDEX: `idx_event_documents_event ON event_documents(event_id, released_at)`
INDEX: `idx_event_documents_released ON event_documents(released_at) WHERE released_at IS NOT NULL`

NOTE: API must enforce released\_at filter: WHERE released\_at IS NULL OR released\_at <= NOW().
This is an application-layer check, not a DB constraint (released\_at compares to dynamic NOW()).

#### faculty\_advisor\_group\_rooms ◆ (new v4.3, ADR-031)

*Dedicated table for room allocation, not a generic polymorphic one — a proposed generic `dynamic_group_room_allocation` (polymorphic group-type + entity-type columns) was rejected: it trades away real FKs for a discriminator column, the same kind of speculative generality this schema has already walked away from once (ADR-017: event\_schedules/event\_instances dropped for solving a problem that didn't exist yet). If a second kind of group (e.g. club event seating) needs the same mechanic later, generalize then, informed by two real cases instead of one imagined one.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **faculty\_advisor\_group\_id** | UUID | NOT NULL | — | FK→faculty\_advisor\_groups(id) CASCADE | |
| **event\_id** | UUID | NOT NULL | — | FK→events(id) CASCADE | |
| **room\_node\_id** | UUID | NOT NULL | — | FK→campus\_floor\_nodes(id) RESTRICT | |
| **allocated\_by** | UUID | NOT NULL | — | FK→users(id) RESTRICT | |
| **allocated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **notes** | TEXT | NULL | NULL | — | |

UNIQUE: (faculty\_advisor\_group\_id, event\_id) — one room per group per event.

Supports both AttendX room-breakdown patterns already (ADR-051, §3.8): the bulk one-QR-for-the-whole-event case slices results afterward by joining `attendance.student_id → students.faculty_advisor_group_id` against this table's `(event_id, faculty_advisor_group_id) → room_node_id`; a later same-day event in a different room per group is just a second `events` row with its own set of these rows. No new structure needed for either.

---

### 3.5 Group ⑤ — QnA

#### qna_boards ◆ (new — board model replacing event_id on questions)

*Every Q&A belongs to a board. Boards can be event-scoped, club-scoped, batch-scoped, college-wide, or standalone. Event Q&A boards are auto-created when events.is\_live\_session = TRUE.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **title** | VARCHAR(200) | NOT NULL | — | — | e.g. "CSE Induction Q&A", "General College Board" |
| **board\_type** | board\_type | NOT NULL | — | — | college/club/batch/event/standalone |
| **event\_id** | UUID | NULL | NULL | FK→events CASCADE | Set when board\_type='event' |
| **club\_id** | UUID | NULL | NULL | FK→clubs CASCADE | Set when board\_type='club' |
| **batch\_year** | SMALLINT | NULL | NULL | — | Set when board\_type='batch' |
| **is\_active** | BOOLEAN | NOT NULL | TRUE | — | |
| **created\_by** | UUID | NOT NULL | — | FK→users(id) RESTRICT | Teacher or staff. College-wide boards created by staff. Club/event boards by teachers or staff. API check: user\_type IN ('teacher','staff'). |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

CHECK: Exactly one context field per board\_type:
- college: event\_id IS NULL AND club\_id IS NULL AND batch\_year IS NULL
- event: event\_id IS NOT NULL, all others NULL
- club: club\_id IS NOT NULL, all others NULL
- batch: batch\_year IS NOT NULL, all others NULL
- standalone: all NULL

#### questions (updated — board_id replaces event_id, tags added)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **board\_id ◆** | UUID | NOT NULL | — | FK→qna\_boards CASCADE | ◆ REPLACES event\_id. All questions belong to a board. |
| **student\_id** | UUID | NULL | NULL | FK→students(user\_id) SET NULL | Column-level privilege: REVOKE SELECT FROM app\_role; GRANT to admin\_role. SET NULL on delete — preserves Q&A history (v3.5 #R3). |
| **content** | TEXT | NOT NULL | — | CHECK | CHECK (char\_length BETWEEN 5 AND 500) |
| **tags ◆** | TEXT[] | NOT NULL | '{}' | GIN INDEX | ◆ NEW. Optional sub-topic labels within a board. e.g. {'accommodation','fees'} |
| **status** | q\_status | NOT NULL | 'pending' | — | pending→approved→answered or rejected |
| **upvote\_count** | INT | NOT NULL | 0 | CHECK | CHECK (upvote\_count >= 0). Valkey-first, synced to DB every 10s. |
| **is\_anonymous** | BOOLEAN | NOT NULL | FALSE | — | TRUE = shows 'Anonymous' in all WS broadcasts. |
| **is\_live\_session** | BOOLEAN | NOT NULL | FALSE | — | Mirrors board's event.is\_live\_session at submission time. |
| **answer** ⚠DEPRECATED | TEXT | NULL | NULL | — | ⚠ DEPRECATED as of v4.2 (question\_answers activation). Read-only legacy column — do NOT write. Historical data backfilled into question\_answers (is\_official=TRUE) at migration time. Kept for audit/rollback value; not dropped. |
| **answered\_by** ⚠DEPRECATED | UUID | NULL | NULL | FK→teachers(user\_id) SET NULL | ⚠ DEPRECATED as of v4.2. Read-only legacy column — do NOT write. See question\_answers.author\_id going forward. |
| **answered\_at** ⚠DEPRECATED | TIMESTAMPTZ | NULL | NULL | — | ⚠ DEPRECATED as of v4.2. Read-only legacy column — do NOT write. See question\_answers.created\_at going forward. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### question_votes (updated — teachers and students only)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **question\_id** | UUID | NOT NULL | — | PK + FK→questions CASCADE | |
| **user\_id** | UUID | NOT NULL | — | PK + FK→users CASCADE | FK→users (any type) but API-layer enforces user\_type IN ('student','teacher'). Guests cannot vote. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### question_answers ◆ (ACTIVATED in v4.2 — was deferred)

*Multi-answer QnA — a question can now have several answers (e.g. multiple faculty weighing in), with one marked official. Replaces the single-answer questions.answer/answered_by/answered_at columns (now deprecated, see above).*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **question\_id** | UUID | NOT NULL | — | FK→questions CASCADE | |
| **author\_id** | UUID | NOT NULL | — | FK→users CASCADE | Student or teacher. |
| **content** | TEXT | NOT NULL | — | CHECK | CHECK (char\_length BETWEEN 5 AND 1000) |
| **is\_official** | BOOLEAN | NOT NULL | FALSE | — | TRUE = faculty-designated official answer. Enforced as at most one per question\_id by `uq_one_official_answer` (DB-level, see below) — not left to API-layer discipline alone, since concurrent teachers/staff could otherwise race to both mark an answer official. |
| **upvote\_count** | INT | NOT NULL | 0 | CHECK | CHECK (upvote\_count >= 0). Valkey-first, synced to DB every 10s — same pattern as questions.upvote\_count. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

**`uq_one_official_answer`** — partial UNIQUE INDEX `ON question_answers(question_id) WHERE is_official = TRUE`. Enforces "at most one official answer per question" at the DB level (corrected 2026-07-24 from a mere recommendation — a concurrent-write race here was a real risk, not a hypothetical one, since nothing previously stopped two teachers from marking an answer official at the same moment).

#### question_answer_votes ◆ (ACTIVATED in v4.2 — was deferred)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **answer\_id** | UUID | NOT NULL | — | PK + FK→question\_answers CASCADE | |
| **user\_id** | UUID | NOT NULL | — | PK + FK→users CASCADE | API-layer enforces user\_type IN ('student','teacher'), consistent with question\_votes. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

**Migration note (one-time backfill on activation):**
```sql
INSERT INTO question_answers (question_id, author_id, content, is_official, created_at)
SELECT id, answered_by, answer, TRUE, answered_at
FROM questions
WHERE answer IS NOT NULL AND answered_by IS NOT NULL;
```
After backfill, the API stops reading/writing `questions.answer`/`answered_by`/`answered_at` — all reads/writes go through `question_answers` (official answer = `WHERE is_official = TRUE`). Legacy columns are retained (not dropped) for historical audit value at negligible storage cost.

---

### 3.6 Group ⑥ — Content & CMS Bridge

#### content_progress ◆ (replaces module_progress — covers Strapi modules + quiz)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **student\_id** | UUID | NOT NULL | — | FK→students(user\_id) CASCADE | |
| **content\_type** | TEXT | NOT NULL | — | CHECK | CHECK (content\_type IN ('strapi\_module','quiz')) |
| **content\_ref\_id** | TEXT | NOT NULL | — | — | Strapi document\_id OR quiz\_sessions.id::text. TEXT (no FK) — preserves DB isolation between silicon\_app and silicon\_cms. |
| **status** | progress\_status | NOT NULL | 'not\_started' | — | not\_started → in\_progress → completed |
| **started\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **completed\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **score** | SMALLINT | NULL | NULL | CHECK | CHECK (score BETWEEN 0 AND 100). Required for quiz+completed (enforced by trg\_content\_progress\_score\_check). |
| **version** | INTEGER | NOT NULL | 0 | — | Optimistic lock counter. Incremented on every UPDATE. Client must send current version; server rejects if stale (HTTP 409). |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | Auto-updated by trigger. |

PRIMARY KEY: (student\_id, content\_type, content\_ref\_id)
TRIGGER: trg\_progress\_no\_downgrade — cannot downgrade completed status.
TRIGGER: trg\_content\_progress\_score\_check — quiz+completed requires score; non-quiz cannot have score.

#### content\_access\_log ◆ (new)

*Records when a student views or downloads a document or module. Allows institute to verify "did student X download the document?" independently of module completion. Deduplication via UNIQUE constraint — only first view/download per document per student is recorded.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **student\_id** | UUID | NOT NULL | — | FK→students(user\_id) CASCADE | |
| **content\_ref\_id** | TEXT | NOT NULL | — | — | Strapi document\_id of the accessed content. |
| **content\_type** | TEXT | NOT NULL | — | CHECK | CHECK (content\_type IN ('strapi\_module','document')). 'document' = event\_document or standalone PDF. |
| **access\_type** | TEXT | NOT NULL | — | CHECK | CHECK (access\_type IN ('viewed','downloaded')). 'viewed' = opened in-app viewer. 'downloaded' = saved to device. |
| **document\_name** | TEXT | NULL | NULL | — | Denormalized for reporting without Strapi call. |
| **accessed\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

UNIQUE: `uq_content_access ON (student_id, content_ref_id, access_type)`
Only the FIRST view/download is recorded per student per document.
Subsequent opens are silently ignored (INSERT ON CONFLICT DO NOTHING).

INDEX: `idx_content_access_student ON content_access_log(student_id, content_ref_id)`
INDEX: `idx_content_access_ref ON content_access_log(content_ref_id, accessed_at DESC)`

#### cms_permissions ◆

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **teacher\_id** | UUID | NOT NULL | — | FK→teachers(user\_id) CASCADE | |
| **content\_type** | cms\_content\_type | NOT NULL | — | — | Which Strapi collection type this teacher can submit to. |
| **workflow** | TEXT | NOT NULL | 'approval' | CHECK | CHECK (workflow IN ('direct','approval')). 'direct' = publishes immediately; 'approval' = goes through cms\_submissions. |
| **granted\_by** | UUID | NULL | NULL | FK→teachers(user\_id) SET NULL | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

UNIQUE: (teacher\_id, content\_type)

#### cms_submissions ◆

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **teacher\_id** | UUID | NOT NULL | — | FK→teachers(user\_id) CASCADE | |
| **content\_type** | cms\_content\_type | NOT NULL | — | — | |
| **strapi\_doc\_id** | TEXT | NOT NULL | — | — | Strapi's document ID for the draft entry. |
| **status** | TEXT | NOT NULL | 'pending' | CHECK | CHECK (status IN ('pending','approved','rejected')) |
| **submitted\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **reviewed\_by** | UUID | NULL | NULL | FK→users(id) SET NULL | Teacher or staff (admin) who reviewed this submission. SET NULL on user deletion. |
| **reviewed\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **rejection\_reason** | TEXT | NULL | NULL | — | |

#### announcements (updated — v4.3 retargets to faculty_advisor_group_id, ADR-029)

*v4.2 added 'advisory_group' audience + a faculty\_advisor\_id column keyed to a teacher. v4.3 (ADR-029) retargets that column to faculty\_advisor\_group\_id instead: if one teacher is ever faculty\_advisor\_id for more than one group (plausible in a smaller department, and now explicitly possible since ADR-045 only forbids two groups for the same teacher in the same year, not across years), the old teacher-keyed column would be ambiguous about which group's recipients to resolve. Recipients for an advisory\_group announcement are now `SELECT user_id FROM students WHERE faculty_advisor_group_id = :group_id` — an advisor leading two groups now sends two separate announcements, one per group, which is correct given room allocation (faculty\_advisor\_group\_rooms) is also per-group, not per-advisor.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **title** | VARCHAR(200) | NOT NULL | — | — | |
| **content** | TEXT | NOT NULL | — | — | |
| **category ◆** | announcement\_category | NOT NULL | 'general' | — | ◆ NEW. general/lost\_found/emergency/event/club/placement/academic |
| **is\_emergency ◆** | BOOLEAN | NOT NULL | FALSE | — | ◆ NEW. TRUE = bypasses notification\_preferences; FCM sent to all active users immediately. Flutter shows persistent banner until dismissed. |
| **priority** | ann\_priority | NOT NULL | 'normal' | — | |
| **audience** | ann\_audience | NOT NULL | 'all' | — | Now includes 'advisory\_group' (v4.2). |
| **program\_id** | UUID | NULL | NULL | FK→programs SET NULL | NULL = university-wide. |
| **club\_id ◆** | UUID | NULL | NULL | FK→clubs SET NULL | ◆ NEW. Set for club-specific announcements. Visible only to active club members. |
| **faculty\_advisor\_group\_id ◆** | UUID | NULL | NULL | FK→faculty\_advisor\_groups(id) SET NULL | ◆ v4.3 (ADR-029) — replaces faculty\_advisor\_id (v4.2/Gap B). Set when audience='advisory\_group'. Recipients resolved at send time from `students WHERE faculty_advisor_group_id = :group_id`. NULL for all other audience values. |
| **created\_by** | UUID | NOT NULL | — | FK→users(id) RESTRICT | Teacher or staff. Permission rules (API-layer): staff=any announcement; HOD=dept-scoped; faculty\_incharge=club-scoped; faculty\_advisor=advisory-group scoped (audience='advisory\_group' only, and faculty\_advisor\_group\_id must be a group where they are faculty\_advisor\_id); normal teacher=limited. |
| **item\_description ◆** | TEXT | NULL | NULL | — | ◆ NEW. Lost & Found: description of item. |
| **found\_location ◆** | TEXT | NULL | NULL | — | ◆ NEW. Lost & Found: where found. |
| **contact\_info ◆** | TEXT | NULL | NULL | — | ◆ NEW. Lost & Found: contact details. |
| **is\_deleted ◆** | BOOLEAN | NOT NULL | FALSE | — | ◆ NEW. Soft delete — admin retraction. Preserves notification\_log references. |
| **published\_at** | TIMESTAMPTZ | NULL | NULL | — | NULL = draft. |
| **expires\_at** | TIMESTAMPTZ | NULL | NULL | CHECK | CHECK (expires\_at IS NULL OR expires\_at > published\_at) |
| **is\_expired** | BOOLEAN | NOT NULL | FALSE | — | Maintained by trg\_announcement\_expiry + pg\_cron sweep every 5 min. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

CHECK: `chk_announcement_advisory_scope` (updated v4.3 to reference the renamed column) — faculty\_advisor\_group\_id set if and only if audience='advisory_group':
```sql
ALTER TABLE announcements ADD CONSTRAINT chk_announcement_advisory_scope CHECK (
  (audience = 'advisory_group' AND faculty_advisor_group_id IS NOT NULL)
  OR
  (audience != 'advisory_group' AND faculty_advisor_group_id IS NULL)
);
```

#### notification_log (unchanged)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **user\_id** | UUID | NOT NULL | — | FK→users CASCADE | Any user type. |
| **announcement\_id** | UUID | NULL | NULL | FK→announcements SET NULL | Log retained after announcement deleted. |
| **channel** | notif\_channel | NOT NULL | — | — | fcm\_push, in\_app, email |
| **status** | notif\_status | NOT NULL | 'pending' | — | |
| **sent\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **failure\_reason** | TEXT | NULL | NULL | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### notifications ◆ (new — in-app inbox, separate from notification_log)

*Lightweight in-app inbox for real-time banners and history. Distinct from notification\_log (FCM delivery audit).*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **user\_id** | UUID | NOT NULL | — | FK→users CASCADE | Any user type. |
| **type** | TEXT | NOT NULL | — | — | 'attendance\_warning','announcement','quiz\_result','direct\_message','system' etc. |
| **title** | TEXT | NOT NULL | — | — | Short notification title. |
| **body** | TEXT | NOT NULL | — | — | Full notification text. |
| **payload** | JSONB | NULL | NULL | — | Deep-link data, action context. e.g. {screen:'quiz',quiz\_id:'...'} |
| **priority** | ann\_priority | NOT NULL | 'normal' | — | |
| **is\_read** | BOOLEAN | NOT NULL | FALSE | — | |
| **read\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### notification_preferences (unchanged)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **user\_id** | UUID | NOT NULL | — | FK→users CASCADE | |
| **category** | TEXT | NOT NULL | — | — | 'attendance','announcements','cms\_publish','club\_events','quiz','documents','mentor\_alerts','marks\_update','general' |
| **enabled** | BOOLEAN | NOT NULL | TRUE | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

PRIMARY KEY: (user\_id, category)

#### static_content_versions ◆ (new)

*App checks GET /api/content/versions on launch. Compares against locally cached versions. Fetches updated JSON assets if stale.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **key** | TEXT | NOT NULL | — | PK | e.g. 'handbook\_2024', 'grading\_scale', 'attendance\_rules' |
| **version** | INT | NOT NULL | 1 | — | Incremented when static content is updated. |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

---

### 3.7 Group ⑦ — Community

#### clubs (updated)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **name** | VARCHAR(150) | NOT NULL | — | — | |
| ~~**program\_id**~~ | — | — | — | — | DROPPED v4.3 (ADR-038). All clubs are now dept-agnostic; `idx_clubs_prog` dropped with it. |
| **faculty\_incharge** | UUID | NULL | NULL | FK→teachers(user\_id) SET NULL | Also sets teachers.is\_faculty\_incharge=TRUE. Club survives without faculty. |
| **description** | TEXT | NULL | NULL | — | Short description. |
| **logo\_url ◆** | TEXT | NULL | NULL | — | ◆ NEW. Firebase Storage /clubs/logos/ |
| **banner\_url ◆** | TEXT | NULL | NULL | — | ◆ NEW. Firebase Storage /clubs/banners/ |
| **category ◆** | TEXT | NULL | NULL | CHECK | ◆ NEW. CHECK (category IN ('technical','cultural','sports','social','academic','professional','other')) |
| **founded\_year ◆** | SMALLINT | NULL | NULL | — | ◆ NEW. |
| **instagram\_url ◆** | TEXT | NULL | NULL | — | ◆ NEW. |
| **website\_url ◆** | TEXT | NULL | NULL | — | ◆ NEW. |
| **strapi\_page\_id ◆** | TEXT | NULL | NULL | — | ◆ NEW. Strapi document ID for this club's rich content page (club-page content type). NULL = no rich page yet. Used by Flutter to fetch club history, gallery, achievements from Strapi. |
| **meeting\_location\_id** | UUID | NULL | NULL | FK→campus\_nodes SET NULL | ◆ FK target: campus\_nodes (not old locations table). Tap-to-navigate from club detail. |
| **is\_active** | BOOLEAN | NOT NULL | TRUE | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### club_members (unchanged)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **club\_id** | UUID | NOT NULL | — | PK + FK→clubs CASCADE | |
| **user\_id** | UUID | NOT NULL | — | PK + FK→students(user\_id) CASCADE | ◆ FK→students explicitly. Only students join clubs. |
| **role** | club\_role | NOT NULL | 'member' | — | member, core\_member, lead, co-lead |
| **status** | member\_status | NOT NULL | 'pending' | — | pending, active, rejected, left |
| **joined\_at** | TIMESTAMPTZ | NULL | NULL | — | Set when status → active. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

---

### 3.8 Group ⑧ — AttendX

#### attendx_sessions (updated)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **event\_id** | UUID | NULL | NULL | FK→events SET NULL | NULL = standalone class mode. |
| **faculty\_id** | UUID | NOT NULL | — | FK→teachers(user\_id) RESTRICT | |
| **mode** | session\_mode | NOT NULL | — | — | 'class' or 'event' |
| **label** | VARCHAR | NOT NULL | — | — | e.g. "CS301 Section H" or "Welcome Day Morning" |
| **qr\_refresh\_secs** | SMALLINT | NOT NULL | 10 | — | QR rotation interval in seconds. |
| **window\_minutes** | SMALLINT | NOT NULL | — | — | Scan acceptance window (1-3 min typical). |
| **grace\_secs** | SMALLINT | NOT NULL | 3 | — | Overlap between QR rotations for slow devices. |
| **dispute\_window\_secs ◆** | SMALLINT | NOT NULL | 300 | — | ◆ Configurable per session (30-3600s). Default 5 min. Replaces hardcoded 5 min. (ADR-012) |
| **started\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **ended\_at** | TIMESTAMPTZ | NULL | NULL | — | Set when teacher taps End Session. |
| **undo\_deadline** | TIMESTAMPTZ | NOT NULL | GENERATED | — | GENERATED ALWAYS AS (started\_at + INTERVAL '30 seconds') STORED. Backend must NOT pass in payloads. |
| **dispute\_deadline ◆** | TIMESTAMPTZ | NULL | GENERATED | — | ◆ GENERATED ALWAYS AS (ended\_at + make\_interval(secs=>dispute\_window\_secs)) STORED. NULL when ended\_at IS NULL (session live). Backend must NOT pass in payloads. |
| **is\_finalised** | BOOLEAN | NOT NULL | FALSE | — | Locked after dispute window closes. |
| **flush\_status** | flush\_status | NOT NULL | 'active' | — | active → report\_generated → flushed |
| **flush\_scheduled\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **flushed\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **feedback\_enabled ◆** | BOOLEAN | NOT NULL | TRUE | — | ◆ NEW. FALSE = teacher disables feedback gate for quick sessions. |
| **warn\_threshold ◆** | SMALLINT | NULL | NULL | CHECK | ◆ NEW. CHECK (warn\_threshold BETWEEN 0 AND 100). Scan completion warning threshold (%). NULL = no warning. |
| **session\_slot ◆** | TEXT | NULL | NULL | CHECK | ◆ NEW. CHECK (session\_slot IN ('morning','evening','full\_day','custom')). For advisor-group standalone sessions: 'morning' or 'evening'. NULL for event sessions. |
| **faculty\_advisor\_group\_id ◆** | UUID | NULL | NULL | FK→faculty\_advisor\_groups(id) SET NULL | ◆ v4.3 (ADR-029) — replaces faculty\_advisor\_id. Set for advisor-group standalone sessions (morning/evening roll call), and now ALSO optionally settable for event-mode sessions (ADR-051, see updated chk\_session\_mode below) — lets one Faculty Advisor run their own group's attendance within a shared event (e.g. the Exam Hall case: one room, but attendance taken group by group rather than one bulk scan). Links session to the group for reporting: WHERE faculty\_advisor\_group\_id = :group\_id AND session\_slot IN ('morning','evening') for the standalone case. |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | Auto-maintained by trg\_attendx\_session\_updated. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

CHECK: `chk_session_mode` (relaxed v4.3, ADR-051 — event mode may now optionally carry a group scope, closing a real gap: previously a session was event-wide *or* group-scoped, never both, which blocked the "each Faculty Advisor runs their own group's attendance within one shared event" pattern):
```sql
ALTER TABLE attendx_sessions ADD CONSTRAINT chk_session_mode CHECK (
  (mode = 'class' AND event_id IS NULL AND session_slot IS NOT NULL AND faculty_advisor_group_id IS NOT NULL)
  OR
  (mode = 'event' AND event_id IS NOT NULL AND session_slot IS NULL)
  -- faculty_advisor_group_id is now optional under 'event' mode:
  --   NULL     → one bulk session, whole event
  --   NOT NULL → this group's own session, scoped to this event
);
```
Two of the three attendance patterns were already fully supported without this relaxation: **bulk, one QR for the whole event** (mode='event', faculty\_advisor\_group\_id NULL) slices results afterward via `attendance.student_id → students.faculty_advisor_group_id` joined against `faculty_advisor_group_rooms`; **different rooms later the same day** is just a second `events` row. What was missing — **each Faculty Advisor running their own group's attendance within one shared event** — is what this relaxation adds: each advisor (or their student mentor) creates their own `attendx_sessions` row for the shared event, scoped to their own group, its own session/QR, same `event_id`. Reporting rolls up the same way either path, from the same `attendance` table. Before applying to production, run `SELECT count(*) FROM attendx_sessions WHERE NOT (...)` with the same predicate to confirm no existing rows violate it.

Session state is DERIVED (no status column):
- ACTIVE: ended\_at IS NULL
- DISPUTE: ended\_at NOT NULL AND is\_finalised=FALSE AND NOW() <= dispute\_deadline
- CLOSED: is\_finalised=TRUE

⚠ DELETION CONSTRAINT: attendx\_sessions rows cannot be hard-deleted once
attendance has been recorded. The cascade chain is:
  DELETE attendx\_sessions → tries CASCADE DELETE session\_feedback
  → blocked by attendance.session\_feedback\_id ON DELETE RESTRICT
Use flush\_status lifecycle ('active'→'report\_generated'→'flushed') to retire data.

#### attendx_nonce_log (unchanged)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **session\_id** | UUID | NOT NULL | — | FK→attendx\_sessions CASCADE | |
| **nonce** | VARCHAR | NOT NULL | — | — | Consumed nonce value. |
| **device\_hash** | VARCHAR | NULL | NULL | — | SHA-256 of device fingerprint. Same construction as attendance.device\_hash. |
| **consumed\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | Cleanup job: DELETE WHERE consumed\_at < NOW() - INTERVAL '30 days'. |

#### attendx_disputes (updated)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **session\_id** | UUID | NOT NULL | — | FK→attendx\_sessions CASCADE | |
| **student\_id** | UUID | NOT NULL | — | FK→students(user\_id) CASCADE | ◆ FK→students explicitly. |
| **reason** | TEXT | NOT NULL | — | — | Student's written reason. |
| **teacher\_note ◆** | TEXT | NULL | NULL | — | ◆ NEW. Teacher's resolution note for both approval and denial outcomes. When status=approved: explain why attendance was granted. When status=denied: explain why dispute was rejected. Replaces the separate denial\_reason column (removed in v4.1). |
| **status** | dispute\_status | NOT NULL | 'pending' | — | pending → approved or denied |
| **resolved\_by** | UUID | NULL | NULL | FK→teachers(user\_id) SET NULL | ◆ FK→teachers explicitly. |
| **resolved\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

UNIQUE: (session\_id, student\_id) — one dispute per student per session.

#### attendx_overrides (updated FKs)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **session\_id** | UUID | NOT NULL | — | FK→attendx\_sessions CASCADE | |
| **student\_id** | UUID | NOT NULL | — | FK→students(user\_id) RESTRICT | ◆ FK→students. Immutable. |
| **faculty\_id** | UUID | NOT NULL | — | FK→users(id) RESTRICT | Teacher or staff performing the override. Immutable audit record. API check: user\_type IN ('teacher','staff'). |
| **reason** | VARCHAR | NOT NULL | — | — | e.g. "Battery Dead", "QR Unreadable", "Accessibility" |
| **attendance\_id** | UUID | NOT NULL | — | FK→attendance(id) RESTRICT | Explicit FK to surrogate PK. Immutable audit row. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### attendx_scan_summary ◆ (new — failure analytics per session)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **session\_id** | UUID | NOT NULL | — | PK + FK→attendx\_sessions CASCADE | One row per session. Flushed from Valkey at session close. |
| **total\_attempts** | INT | NOT NULL | 0 | — | |
| **success\_count** | INT | NOT NULL | 0 | — | |
| **qr\_expired** | INT | NOT NULL | 0 | — | |
| **nonce\_invalid** | INT | NOT NULL | 0 | — | |
| **device\_conflict** | INT | NOT NULL | 0 | — | |
| **hmac\_invalid** | INT | NOT NULL | 0 | — | |
| **window\_closed** | INT | NOT NULL | 0 | — | |
| **network\_timeout** | INT | NOT NULL | 0 | — | |
| **other\_failures** | INT | NOT NULL | 0 | — | |
| **avg\_response\_ms** | NUMERIC(8,2) | NULL | NULL | — | Average scan-to-result latency. |
| **flushed\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | When Valkey data was committed to this row. |

#### session_display_grants ◆ (new — QR display delegation)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **session\_id** | UUID | NOT NULL | — | FK→attendx\_sessions CASCADE | |
| **granted\_to** | UUID | NOT NULL | — | FK→users CASCADE | CR or other trusted student. |
| **granted\_by** | UUID | NOT NULL | — | FK→teachers(user\_id) RESTRICT | |
| **granted\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **revoked\_at** | TIMESTAMPTZ | NULL | NULL | — | NULL = active grant. |

UNIQUE: (session\_id, granted\_to)

---

### 3.9 Group ⑨ — Quiz (Live Sessions — Kahoot-style)

*Replaces the earlier Google-Forms-style quiz design. 5 tables.*

#### quiz_questions (personal question library)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **host\_id** | UUID | NOT NULL | — | FK→teachers(user\_id) RESTRICT | Teacher who owns this question. |
| **category** | TEXT | NOT NULL | — | GIN INDEX | Subject/topic. GIN trigram index for search. Requires pg\_trgm extension. |
| **event\_id** | UUID | NULL | NULL | FK→events SET NULL | Optional event context. |
| **body** | TEXT | NOT NULL | — | CHECK | CHECK (char\_length(body) >= 10) |
| **options** | JSONB | NOT NULL | — | CHECK | CHECK (jsonb\_array\_length(options) >= 2). Shape: [{id:'a',text:'...'}, ...] |
| **correct\_option\_id** | TEXT | NOT NULL | — | WRITE-ONLY | Column-level privilege: REVOKE SELECT FROM app\_role; GRANT to admin\_role. Never sent to Flutter app. Server-side scoring only. |
| **explanation** | TEXT | NULL | NULL | — | Shown after answer revealed. |
| **is\_deleted** | BOOLEAN | NOT NULL | FALSE | — | Soft-delete. Preserves historical quiz\_answers references. |
| **source** | quiz\_source | NOT NULL | 'library' | — | 'library' = created by teacher; 'injected' = added during live session. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### quiz_sessions (one live quiz run)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **host\_id** | UUID | NOT NULL | — | FK→teachers(user\_id) RESTRICT | |
| **event\_id** | UUID | NULL | NULL | FK→events SET NULL | NULL = standalone quiz. |
| **attendx\_session\_id** | UUID | NULL | NULL | FK→attendx\_sessions SET NULL | NULL = not linked to attendance session. |
| **event\_document\_id ◆** | UUID | NULL | NULL | FK→event\_documents SET NULL | ◆ NEW. Links this quiz to the event document it tests. Students must download/view the document first (tracked via content\_access\_log). NULL = quiz not linked to a specific document. |
| **title** | TEXT | NOT NULL | — | — | |
| **category** | TEXT | NOT NULL | — | — | |
| **session\_code** | VARCHAR(6) | NOT NULL | — | UNIQUE | App-generated. Students join with this code. PgBouncer-safe (no SEQUENCE). |
| **allowed\_program\_ids** | JSONB | NOT NULL | '[]' | — | Array of program UUID strings for cohort filtering. Empty = open to all. |
| **status** | quiz\_session\_status | NOT NULL | 'waiting' | — | waiting → active → ended. Status transition via WebSocket END\_SESSION only, not REST. |
| **leaderboard\_reveal\_top\_n** | SMALLINT | NOT NULL | 5 | CHECK | CHECK (leaderboard\_reveal\_top\_n BETWEEN 1 AND 50) |
| **started\_at** | TIMESTAMPTZ | NULL | NULL | — | Set when first question activated. |
| **ended\_at** | TIMESTAMPTZ | NULL | NULL | — | Set when host ends session. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### quiz_session_questions (ordered question queue)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **session\_id** | UUID | NOT NULL | — | FK→quiz\_sessions CASCADE | |
| **question\_id** | UUID | NOT NULL | — | FK→quiz\_questions RESTRICT | RESTRICT — preserves question integrity during live session. |
| **position** | SMALLINT | NOT NULL | — | — | Display order in session queue. |
| **time\_limit\_secs ◆** | SMALLINT | NULL | NULL | — | ◆ NEW. Per-question time limit in seconds. NULL = no time limit (host controls pacing manually). Typical values: 15, 20, 30, 45, 60. |
| **status** | quiz\_question\_status | NOT NULL | 'queued' | — | queued → active → locked → revealed / skipped |
| **activated\_at** | TIMESTAMPTZ | NULL | NULL | — | When host pushed this question live. |
| **locked\_at** | TIMESTAMPTZ | NULL | NULL | — | When answers were locked (no more submissions). |
| **revealed\_at** | TIMESTAMPTZ | NULL | NULL | — | When correct answer was revealed to participants. |
| **updated\_at ◆** | TIMESTAMPTZ | NOT NULL | NOW() | — | ◆ NEW (Step 2 F-05). Auto-updated on status change. |

UNIQUE: (session\_id, position)

#### quiz_participants (one row per student per session)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **session\_id** | UUID | NOT NULL | — | FK→quiz\_sessions CASCADE | |
| **student\_id** | UUID | NULL | NULL | FK→students(user\_id) SET NULL | SET NULL on delete — preserves session analytics. |
| **joined\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **final\_score** | SMALLINT | NULL | NULL | — | Populated by SESSION\_END scoring pipeline. |
| **final\_rank** | SMALLINT | NULL | NULL | — | Populated by SESSION\_END scoring pipeline. |

UNIQUE: (session\_id, student\_id)

#### quiz_answers (per-answer record, source of truth for scoring)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **session\_id** | UUID | NOT NULL | — | FK→quiz\_sessions CASCADE | Denormalized for analytics without extra join. |
| **session\_question\_id** | UUID | NOT NULL | — | FK→quiz\_session\_questions CASCADE | |
| **student\_id** | UUID | NULL | NULL | FK→students(user\_id) SET NULL | SET NULL on delete. |
| **selected\_option\_id** | TEXT | NOT NULL | — | — | References id field inside quiz\_questions.options JSONB array. |
| **is\_correct** | BOOLEAN | NOT NULL | — | — | Set at submission time. Row-level filtered at API — student sees only own results. NOT a col-level privilege. |
| **time\_taken\_ms** | INT | NOT NULL | — | CHECK | CHECK (time\_taken\_ms >= 0). Server-computed from activation to submission. |
| **submitted\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

UNIQUE: (session\_question\_id, student\_id)

---

### 3.10 Group ⑩ — System & Admin

#### app_versions

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **version\_code** | INT | NOT NULL | — | UNIQUE | Internal build number. e.g. 42. Flutter compares against min\_supported on launch. |
| **version\_name** | VARCHAR(20) | NOT NULL | — | — | e.g. '1.4.2' |
| **platform** | TEXT | NOT NULL | — | CHECK | CHECK (platform IN ('android','ios')) |
| **min\_supported** | INT | NOT NULL | — | — | Minimum version\_code still allowed. version\_code < min\_supported → force update dialog. |
| **force\_update** | BOOLEAN | NOT NULL | FALSE | — | |
| **release\_notes** | TEXT | NULL | NULL | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### app_feedback ◆

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **user\_id** | UUID | NOT NULL | — | FK→users CASCADE | Any user type can submit feedback. |
| **category** | app\_feedback\_category | NOT NULL | — | — | feedback\_suggestion/bug\_report/misleading\_info/feature\_request/other |
| **subject** | VARCHAR(200) | NULL | NULL | — | |
| **description** | TEXT | NOT NULL | — | CHECK | CHECK (char\_length(description) >= 10) |
| **screenshot\_url** | TEXT | NULL | NULL | — | Firebase Storage URL. Optional. |
| **screen\_context** | TEXT | NULL | NULL | — | Auto-captured by Flutter (current screen/feature). Helps with bug triage. |
| **app\_version** | TEXT | NULL | NULL | — | From app\_versions tracking. Helps with bug reproduction. |
| **status** | TEXT | NOT NULL | 'open' | CHECK | CHECK (status IN ('open','in\_review','resolved','wont\_fix','duplicate')) |
| **admin\_response** | TEXT | NULL | NULL | — | |
| **resolved\_by** | UUID | NULL | NULL | FK→teachers(user\_id) SET NULL | |
| **resolved\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

Note: Never hard-deleted. Use status='wont\_fix' or 'duplicate' for resolution without deletion.

#### direct_messages ◆ (v4.2: recipient_id retargeted — Gap A)

*v4.2 change: recipient_id was hardcoded to students(user_id), meaning only teacher/staff → student messaging was possible. Retargeted to users(id) with API-layer user_type enforcement, matching the actor-FK pattern already used for created_by/sender_id/etc. elsewhere in the schema. Enables "any authority to any possible user" (student, teacher, guest, or staff) — e.g. staff messaging a teacher, or a HOD messaging another teacher.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **sender\_id** | UUID | NOT NULL | — | FK→users(id) RESTRICT | Any authenticated user type can send. API-layer enforces sender must be teacher or staff (students/guests cannot initiate direct_messages as sender). |
| **recipient\_id ◆** | UUID | NOT NULL | — | FK→users(id) RESTRICT | ◆ CHANGED in v4.2 — was FK→students(user\_id) CASCADE. Now any user type. API-layer validates recipient exists and is\_active. |
| **subject** | VARCHAR(200) | NULL | NULL | — | |
| **body** | TEXT | NOT NULL | — | — | |
| **priority** | ann\_priority | NOT NULL | 'normal' | — | |
| **is\_read** | BOOLEAN | NOT NULL | FALSE | — | |
| **read\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

Migration note: FK target change from `students(user_id)` to `users(id)` requires DROP CONSTRAINT + ADD CONSTRAINT (not a simple ALTER). Existing rows are unaffected since every students.user_id is also a valid users.id (same PK). RESTRICT (not CASCADE) chosen for recipient_id to match sender_id — deleting a user should not silently delete message history; soft-delete (is_active=FALSE) is the existing pattern for user removal anyway.

#### data_import_jobs ◆

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **initiated\_by** | UUID | NOT NULL | — | FK→users(id) RESTRICT | Staff only (admin/developer). API check: user\_type = 'staff' AND staff\_role IN ('admin','developer'). |
| **table\_name** | TEXT | NOT NULL | — | — | Target table. Must be in allowlist — certain tables blocked (users.password\_hash, refresh\_tokens). |
| **file\_url** | TEXT | NOT NULL | — | — | Firebase Storage URL of uploaded CSV/XLSX. |
| **mode** | TEXT | NOT NULL | — | CHECK | CHECK (mode IN ('import\_append','import\_overwrite','import\_update','export','bulk\_update')) |
| **target\_columns** | TEXT[] | NULL | NULL | — | For 'import\_update' mode: which columns to update. NULL for full-row operations. |
| **status** | TEXT | NOT NULL | 'pending' | CHECK | CHECK (status IN ('pending','processing','completed','failed','partial')) |
| **total\_rows** | INT | NULL | NULL | — | |
| **success\_rows** | INT | NULL | NULL | — | |
| **failed\_rows** | INT | NULL | NULL | — | |
| **error\_log** | JSONB | NULL | NULL | — | Array of {row, error} for failed rows. |
| **started\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **completed\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### file_upload_policies ◆

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **category** | TEXT | NOT NULL | — | PK | 'module\_resource','speaker\_avatar','floor\_map','cms\_asset','quiz\_attachment','import\_export' |
| **allowed\_mime\_types** | TEXT[] | NOT NULL | — | — | From magic bytes, not Content-Type header. |
| **max\_size\_mb** | INT | NOT NULL | — | — | Backend enforces before Firebase Storage upload. |
| **storage\_path\_prefix** | TEXT | NOT NULL | — | — | e.g. '/modules/','/maps/','/speakers/' |
| **requires\_admin** | BOOLEAN | NOT NULL | FALSE | — | TRUE = only staff with staff\_role IN ('admin','developer') can upload to this category. API-layer enforcement. |

#### induction_marks ◆

*Per-student induction assessment. Faculty enters marks after reviewing attendance and submissions.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **student\_id** | UUID | NOT NULL | — | FK→students(user\_id) CASCADE | |
| **academic\_year** | SMALLINT | NOT NULL | — | — | Start year of academic year. |
| **attendance\_pts** | SMALLINT | NOT NULL | 0 | CHECK | CHECK (attendance\_pts BETWEEN 0 AND 25). Max 25 pts. |
| **report\_pts** | SMALLINT | NOT NULL | 0 | CHECK | CHECK (report\_pts BETWEEN 0 AND 25). Max 25 pts. Physical report submission. |
| **mcq\_pts** | SMALLINT | NOT NULL | 0 | CHECK | CHECK (mcq\_pts BETWEEN 0 AND 50). Max 50 pts. Quiz-based assessment. |
| **total\_pts** | SMALLINT | NOT NULL | GENERATED | — | GENERATED ALWAYS AS (attendance\_pts + report\_pts + mcq\_pts) STORED. Max 100. |
| **finalized** | BOOLEAN | NOT NULL | FALSE | — | TRUE = marks locked. Faculty cannot edit after this. |
| **quiz\_session\_id ◆** | UUID | NULL | NULL | FK→quiz\_sessions SET NULL | ◆ NEW. Links to the quiz session used for the MCQ component (mcq\_pts). NULL if quiz not yet conducted or not applicable. |
| **updated\_by** | UUID | NULL | NULL | FK→users(id) SET NULL | Teacher or staff who entered/updated the marks. SET NULL on user deletion. |
| **updated\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

UNIQUE: (student\_id, academic\_year) — one induction marks record per student per year.

#### antiragging_reports ◆ (new v4.3, ADR-040 — structure decided, flagged for institute/policy review)

*Anti-Ragging Cell reporting channel. This mechanism has real regulatory weight (UGC anti-ragging regulations require a functioning, confidential reporting channel), so the schema is finalized here on technical grounds but should be reviewed alongside whoever owns the institute's actual committee process before relying on it operationally. Deliberately NOT folded into app\_feedback — that table's categories are triaged by general admin staff, the wrong visibility model for this.*

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **reporter\_id** | UUID | NULL | NULL | FK→users(id) SET NULL | NULL when is\_anonymous=TRUE. |
| **is\_anonymous** | BOOLEAN | NOT NULL | FALSE | — | |
| **content** | TEXT | NOT NULL | — | — | |
| **status** | TEXT | NOT NULL | 'submitted' | CHECK | CHECK (status IN ('submitted','under\_review','resolved','escalated')) |
| **handled\_by** | UUID | NULL | NULL | FK→users(id) SET NULL | |
| **resolved\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

**Column-level/table-level privilege (ADR-048):** `REVOKE SELECT ON antiragging_reports FROM app_role` — same DB-level lockdown pattern already used for `questions.student_id` and `quiz_questions.correct_option_id`. Visibility restricted to `staff_role = 'admin'` at the application layer (no dedicated `anti_ragging_committee_role` for now — if the institute delegates to a specific non-admin committee later, that's a role/grant extension on top of this, not a schema change). The informational "what is ragging, how the Cell works" page is separate — that's editorial CMS content (Strapi + cms\_permissions), not this table; this table is only the reporting *form*, which has real relational needs (FK to users, a status workflow, restricted visibility) that belong in Postgres.

---


#### ai\_query\_log ◆ (promoted from Deferred, v4.3 ADR-037 — no schema change, already fully designed for exactly this use case)

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **user\_id** | UUID | NOT NULL | — | FK→users CASCADE | Admin or faculty who made the query. |
| **natural\_language\_query** | TEXT | NOT NULL | — | — | Original question as typed. |
| **generated\_sql** | TEXT | NOT NULL | — | — | SQL generated by Gemini. Always SELECT. Never executed without validation. |
| **was\_executed** | BOOLEAN | NOT NULL | FALSE | — | TRUE if passed validation and executed. |
| **rejection\_reason** | TEXT | NULL | NULL | — | Why query was rejected if was\_executed=FALSE. |
| **row\_count\_returned** | INT | NULL | NULL | — | Rows returned if executed. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

Security: SELECT-only validation. No access to password\_hash, refresh\_tokens, password\_reset\_tokens. All queries logged before execution. Admin/faculty only. (Text-to-SQL analytics use case — attendance/quiz/QnA reporting.)

---

### 3.11 Group ⑪ — Deferred / Future ◇

*All schema-ready. Migrations created. Not yet active. No API endpoints built.*

| Table | Why Deferred |
|---|---|
| **class\_enrollment\_cache** | ERP access not yet confirmed with institute. |
| **user\_points** | Gamification not yet wired. |
| **point\_events** | Depends on user\_points. |
| **ai\_query\_log** | Phase 8 — Gemini Text-to-SQL. |
| **ai\_conversations** | Phase 8 — RAG student chat. |
| **password\_reset\_tokens** | Email delivery not provisioned. Admin reset active. |
| **class\_attendance\_sessions** | Normal-class AttendX without login. Phase 5+. |
| **class\_attendance\_records** | Depends on class\_attendance\_sessions. |
| **floor\_assistant\_alerts** | Campus assistant messaging. Post-induction feature. |
| **user\_passkeys** | WebAuthn/FIDO2 passkey login. Phase 6+. |

#### user\_points ◇

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **user\_id** | UUID | NOT NULL | — | PK + FK→users CASCADE | Running total. |
| **points** | INT | NOT NULL | 0 | CHECK | CHECK (points >= 0) |
| **last\_activity** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### point\_events ◇

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **user\_id** | UUID | NOT NULL | — | FK→users CASCADE | |
| **points\_delta** | INT | NOT NULL | — | — | Positive = earn. Negative = deduct. |
| **reason** | point\_reason | NOT NULL | — | — | module\_completed, event\_attended, question\_answered, club\_joined, admin\_grant, admin\_deduct, quiz\_completed |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### ai\_conversations ◇

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **session\_id** | UUID | NOT NULL | — | — | Client-generated UUID grouping messages in one conversation. No FK — sessions are ephemeral logical groups. |
| **user\_id** | UUID | NOT NULL | — | FK→users CASCADE | The student using the chat. |
| **role** | VARCHAR(10) | NOT NULL | — | CHECK | CHECK (role IN ('user','assistant')) |
| **content** | TEXT | NOT NULL | — | — | Message content. |
| **context\_snapshot** | JSONB | NULL | NULL | — | DB data fetched for this turn (events, locations, modules, faculty info). NULL for user messages. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### password\_reset\_tokens ◇

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **user\_id** | UUID | NOT NULL | — | FK→users CASCADE | |
| **token\_hash** | TEXT | NOT NULL | — | UNIQUE | SHA-256. Raw token emailed only. |
| **expires\_at** | TIMESTAMPTZ | NOT NULL | NOW()+15min | — | 15-minute window. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

Not active — email delivery not provisioned. Admin-initiated reset via PATCH /admin/users/:id/reset-password only. Activates with no DDL change when email is enabled.

#### class\_attendance\_sessions ◇

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **teacher\_id** | UUID | NULL | NULL | FK→teachers(user\_id) SET NULL | NULL for no-login flow — matched to teacher after transfer. |
| **teacher\_sic** | TEXT | NULL | NULL | — | SIC captured without login. Matched to users.username post-transfer. |
| **subject\_code** | TEXT | NOT NULL | — | — | |
| **room\_no** | TEXT | NULL | NULL | — | |
| **started\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **ended\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **transfer\_status** | TEXT | NOT NULL | 'pending' | CHECK | CHECK (transfer\_status IN ('pending','transferred','rejected')) |
| **transferred\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### class\_attendance\_records ◇

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **session\_id** | UUID | NOT NULL | — | FK→class\_attendance\_sessions CASCADE | |
| **student\_sic** | TEXT | NOT NULL | — | — | SIC captured at scan time without full student lookup. |
| **student\_id** | UUID | NULL | NULL | FK→students(user\_id) SET NULL | Linked after transfer to main system. |
| **marked\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **method** | TEXT | NOT NULL | — | CHECK | CHECK (method IN ('id\_entry','biometric','scan')) |

#### floor\_assistant\_alerts ◇

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_uuidv7() | PK | |
| **sender\_id** | UUID | NOT NULL | — | FK→students(user\_id) RESTRICT | Must be CR or SR — validated at API layer via class\_representatives table. |
| **floor\_map\_id** | UUID | NOT NULL | — | FK→campus\_floor\_assets(id) CASCADE | |
| **message** | TEXT | NOT NULL | — | — | |
| **status** | TEXT | NOT NULL | 'open' | CHECK | CHECK (status IN ('open','acknowledged','resolved')) |
| **acknowledged\_by** | UUID | NULL | NULL | FK→users(id) SET NULL | Assigned floor assistant (any user type). |
| **acknowledged\_at** | TIMESTAMPTZ | NULL | NULL | — | |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |

#### user\_passkeys ◇

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **user\_id** | UUID | NOT NULL | — | FK→users(id) CASCADE | Any user type. |
| **credential\_id** | TEXT | NOT NULL | — | UNIQUE | WebAuthn credential ID. Not a biometric — a cryptographic key reference. |
| **public\_key** | TEXT | NOT NULL | — | — | WebAuthn public key (PEM/base64 DER). Never stores biometric data. (ADR-007) |
| **device\_label** | TEXT | NULL | NULL | — | e.g. "Debansu's Pixel 8" |
| **sign\_count** | INT | NOT NULL | 0 | — | Replay attack prevention counter. Incremented on each use. |
| **created\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **last\_used\_at** | TIMESTAMPTZ | NULL | NULL | — | |

#### class\_enrollment\_cache ◇

| Column | Type | Nullable | Default | Key | Notes |
|---|---|---|---|---|---|
| **id** | UUID | NOT NULL | gen\_random\_uuid() | PK | |
| **session\_key** | TEXT | NOT NULL | — | UNIQUE | "{subject\_code}:{teacher\_username}:{room}:{time\_slot\_iso}" |
| **subject\_name** | TEXT | NOT NULL | — | — | |
| **room\_no** | TEXT | NULL | NULL | — | |
| **teacher\_username** | TEXT | NULL | NULL | — | Maps to users.username (SIC). |
| **time\_slot** | TIMESTAMPTZ | NOT NULL | — | — | |
| **enrolled\_rolls** | JSONB | NOT NULL | — | — | [{sic, display\_name, roll\_number}] |
| **synced\_at** | TIMESTAMPTZ | NOT NULL | NOW() | — | |
| **semester** | SMALLINT | NOT NULL | — | — | |
| **academic\_year** | SMALLINT | NOT NULL | — | — | |


## 4. Complete Index Reference

*Indexes from v3.7 carried forward with FK target updates. New v4.0 indexes marked ◆. This list is current-state only.*

*Re-corrected 2026-07-24: `idx_users_email` was previously removed from this list as speculative, since `users.email` didn't exist yet. It exists now (v4.3, ADR-034) — the index is back, for real this time, not speculative.*

### Auth & Identity

| Index | Type | Definition |
|---|---|---|
| idx\_users\_username | UNIQUE | users(username) |
| idx\_users\_email ◆ | UNIQUE PARTIAL | users(email) WHERE email IS NOT NULL — v4.3, ADR-034 |
| idx\_students\_batch\_year ◆ | B-tree | students(batch\_year) |
| idx\_students\_program ◆ | B-tree | students(program\_id) |
| idx\_students\_advisor ◆ | PARTIAL | students(faculty\_advisor\_group\_id) WHERE faculty\_advisor\_group\_id IS NOT NULL — renamed v4.3, was faculty\_advisor\_id |
| idx\_students\_roll ◆ | B-tree | students(roll\_number) WHERE roll\_number IS NOT NULL |
| idx\_teachers\_employee ◆ | UNIQUE PARTIAL | teachers(employee\_id) WHERE employee\_id IS NOT NULL |
| idx\_programs\_parent | PARTIAL | programs(parent\_id) WHERE parent\_id IS NOT NULL |
| idx\_refresh\_tokens\_hash | UNIQUE PARTIAL | refresh\_tokens(token\_hash) WHERE revoked\_at IS NULL |
| idx\_refresh\_tokens\_expiry | PARTIAL | refresh\_tokens(expires\_at) WHERE revoked\_at IS NULL |

### Sub-roles

| Index | Type | Definition |
|---|---|---|
| idx\_fa\_groups\_head ◆ | B-tree | faculty\_advisor\_groups(advisor\_head\_id) — v4.3 |
| uq\_fa\_groups\_advisor\_year ◆ | UNIQUE | faculty\_advisor\_groups(faculty\_advisor\_id, academic\_year) — v4.3, ADR-045 |
| idx\_cr\_program\_section ◆ | B-tree | class\_representatives(program\_id, section, academic\_year) |
| idx\_semester\_advance\_program ◆ | PARTIAL | semester\_advance\_log(program\_id) WHERE program\_id IS NOT NULL |
| idx\_event\_volunteers\_event ◆ | B-tree | event\_volunteers(event\_id) |
| idx\_event\_volunteers\_student ◆ | B-tree | event\_volunteers(student\_id) |

*Removed v4.3 (archived along with faculty\_advisories/student\_mentors, ADR-030): `uq_active_advisor`, `idx_faculty_advisories_teacher`, `idx_faculty_advisories_active`, `idx_student_mentors_advisor`, `idx_student_mentors_student`.*

### Events

| Index | Type | Definition |
|---|---|---|
| idx\_events\_schedule | B-tree | events(status, starts\_at) |
| idx\_events\_creator | B-tree | events(created\_by) |
| idx\_events\_location | PARTIAL | events(primary\_location\_id) WHERE primary\_location\_id IS NOT NULL — renamed v4.3, was location\_id |
| idx\_events\_club ◆ | PARTIAL | events(club\_id) WHERE club\_id IS NOT NULL |
| idx\_event\_documents\_event ◆ | B-tree | event\_documents(event\_id, released\_at) |
| idx\_event\_documents\_released ◆ | PARTIAL | event\_documents(released\_at) WHERE released\_at IS NOT NULL |
| uq\_fa\_group\_rooms\_group\_event ◆ | UNIQUE | faculty\_advisor\_group\_rooms(faculty\_advisor\_group\_id, event\_id) — v4.3, ADR-031 |

### Attendance

| Index | Type | Definition |
|---|---|---|
| idx\_attendance\_event | B-tree | attendance(event\_id) |
| idx\_attendance\_user | B-tree | attendance(user\_id) |
| uq\_attendance\_session\_user | UNIQUE PARTIAL | attendance(session\_id, user\_id) WHERE session\_id IS NOT NULL |
| uq\_attendance\_event\_user\_legacy | UNIQUE PARTIAL | attendance(event\_id, user\_id) WHERE session\_id IS NULL |
| idx\_attendance\_no\_feedback | PARTIAL | attendance(session\_id) WHERE session\_feedback\_id IS NULL AND session\_id IS NOT NULL |
| idx\_attendance\_override\_flag | PARTIAL | attendance(session\_id) WHERE is\_override=TRUE |
| idx\_attendance\_fallback\_flag | PARTIAL | attendance(session\_id) WHERE method='pwa\_fallback' |

### QnA & Boards

| Index | Type | Definition |
|---|---|---|
| idx\_qna\_boards\_event ◆ | PARTIAL | qna\_boards(event\_id) WHERE event\_id IS NOT NULL |
| idx\_qna\_boards\_club ◆ | PARTIAL | qna\_boards(club\_id) WHERE club\_id IS NOT NULL |
| idx\_questions\_board ◆ | B-tree | questions(board\_id, upvote\_count DESC) |
| idx\_questions\_modqueue ◆ | B-tree | questions(board\_id, created\_at) WHERE status='pending' |
| idx\_questions\_tags ◆ | GIN PARTIAL | questions USING GIN(tags) WHERE tags IS NOT NULL AND tags != '{}' |
| uq\_one\_official\_answer ◆ | UNIQUE PARTIAL | question\_answers(question\_id) WHERE is\_official = TRUE — added 2026-07-24, see §3.5 |

### Content & CMS

| Index | Type | Definition |
|---|---|---|
| idx\_announcements\_feed | PARTIAL | announcements(audience, published\_at DESC) WHERE published\_at IS NOT NULL AND is\_expired=FALSE AND is\_deleted=FALSE |
| idx\_announcements\_prog\_feed | B-tree | announcements(program\_id, audience, published\_at DESC) |
| idx\_announcements\_club ◆ | PARTIAL | announcements(club\_id) WHERE club\_id IS NOT NULL |
| idx\_notif\_log\_retry | PARTIAL | notification\_log(created\_at) WHERE status='failed' |
| idx\_notif\_log\_user | B-tree | notification\_log(user\_id, created\_at DESC) |
| idx\_notif\_log\_retention | B-tree | notification\_log(created\_at, status) |
| idx\_notifications\_unread ◆ | PARTIAL | notifications(user\_id, created\_at DESC) WHERE is\_read=FALSE |
| idx\_content\_progress\_student ◆ | B-tree | content\_progress(student\_id, status) |
| idx\_content\_progress\_ref ◆ | B-tree | content\_progress(content\_ref\_id) |
| idx\_cms\_submissions\_pending ◆ | PARTIAL | cms\_submissions(status, submitted\_at) WHERE status='pending' |
| idx\_induction\_marks\_year ◆ | B-tree | induction\_marks(academic\_year) |
| idx\_content\_access\_student ◆ | B-tree | content\_access\_log(student\_id, content\_ref\_id) |
| idx\_content\_access\_ref ◆ | B-tree | content\_access\_log(content\_ref\_id, accessed\_at DESC) |

### Community

| Index | Type | Definition |
|---|---|---|
| idx\_clubs\_prog | PARTIAL | clubs(program\_id) WHERE is\_active=TRUE |
| idx\_club\_members\_user | B-tree | club\_members(user\_id) |

### AttendX

| Index | Type | Definition |
|---|---|---|
| idx\_nonce\_log\_session | B-tree | attendx\_nonce\_log(session\_id) |
| idx\_nonce\_log\_consumed | B-tree | attendx\_nonce\_log(consumed\_at) |
| idx\_attendx\_sessions\_faculty | B-tree | attendx\_sessions(faculty\_id, started\_at DESC) |
| idx\_attendx\_sessions\_event | PARTIAL | attendx\_sessions(event\_id) WHERE event\_id IS NOT NULL |
| idx\_attendx\_sessions\_flush | PARTIAL | attendx\_sessions(flush\_status, ended\_at) WHERE flush\_status!='flushed' |
| idx\_session\_feedback\_session | B-tree | session\_feedback(session\_id) |
| uq\_session\_feedback\_session\_user | UNIQUE | session\_feedback(session\_id, user\_id) |
| idx\_session\_feedback\_user | B-tree | session\_feedback(user\_id) |
| idx\_display\_grants\_active ◆ | PARTIAL | session\_display\_grants(session\_id) WHERE revoked\_at IS NULL |
| idx\_attendx\_sessions\_advisor ◆ | PARTIAL | attendx\_sessions(faculty\_advisor\_group\_id, session\_slot) WHERE faculty\_advisor\_group\_id IS NOT NULL — renamed v4.3, was faculty\_advisor\_id |

### Quiz

| Index | Type | Definition |
|---|---|---|
| idx\_quiz\_questions\_host ◆ | B-tree | quiz\_questions(host\_id, is\_deleted) |
| idx\_quiz\_questions\_category ◆ | GIN | quiz\_questions USING GIN(category gin\_trgm\_ops) — requires pg\_trgm |
| idx\_quiz\_sessions\_host ◆ | B-tree | quiz\_sessions(host\_id, status) |
| idx\_quiz\_sessions\_event ◆ | PARTIAL | quiz\_sessions(event\_id) WHERE event\_id IS NOT NULL |
| idx\_quiz\_session\_questions ◆ | B-tree | quiz\_session\_questions(session\_id, position) |
| idx\_quiz\_participants\_student ◆ | B-tree | quiz\_participants(student\_id) |
| idx\_quiz\_answers\_session ◆ | B-tree | quiz\_answers(session\_id, student\_id) |
| idx\_quiz\_sessions\_event\_doc ◆ | PARTIAL | quiz\_sessions(event\_document\_id) WHERE event\_document\_id IS NOT NULL |

### Campus Navigator

| Index | Type | Definition |
|---|---|---|
| idx\_campus\_nodes\_type ◆ | PARTIAL | campus\_nodes(node\_type) WHERE is\_active=TRUE |
| idx\_campus\_floor\_nodes\_map ◆ | B-tree | campus\_floor\_nodes(floor\_map\_id) WHERE is\_active=TRUE |
| idx\_campus\_resume\_nav\_user ◆ | B-tree | campus\_resume\_nav(user\_id) |
| idx\_campus\_edges\_accessible ◆ | PARTIAL | campus\_edges(is\_accessible) WHERE is\_accessible = FALSE |
| idx\_campus\_floor\_edges\_accessible ◆ | PARTIAL | campus\_floor\_edges(is\_accessible) WHERE is\_accessible = FALSE |
| idx\_teachers\_office\_node ◆ | PARTIAL | teachers(office\_node\_id) WHERE office\_node\_id IS NOT NULL |

### System

| Index | Type | Definition |
|---|---|---|
| idx\_app\_feedback\_status ◆ | PARTIAL | app\_feedback(category, status) WHERE status!='resolved' |
| idx\_app\_versions\_platform ◆ | B-tree | app\_versions(platform, version\_code DESC) |

---

## 5. Foreign Key Reference Map

*All FKs. ◆ = new or changed in v4.0 or v4.1.*

| Child Column | References | On Delete | Notes |
|---|---|---|---|
| **users.id (referenced by)** | — | — | Base table |
| students.user\_id ◆ | users(id) | CASCADE | 1-to-1 for user\_type='student' |
| teachers.user\_id ◆ | users(id) | CASCADE | 1-to-1 for user\_type='teacher' |
| guests.user\_id ◆ | users(id) | CASCADE | 1-to-1 for user\_type='guest' |
| staff.user\_id ◆ | users(id) | CASCADE | 1-to-1 for user\_type='staff' |
| refresh\_tokens.user\_id | users(id) | CASCADE | |
| campus\_resume\_nav.user\_id ◆ | users(id) | CASCADE | Was TEXT in prototype |
| notification\_log.user\_id | users(id) | CASCADE | |
| notifications.user\_id ◆ | users(id) | CASCADE | |
| notification\_preferences.user\_id | users(id) | CASCADE | |
| question\_votes.user\_id | users(id) | CASCADE | API enforces student/teacher only |
| speakers.user\_id | users(id) | SET NULL | Optional back-link for teacher-speakers |
| user\_passkeys.user\_id ◆◇ | users(id) | CASCADE | DEFERRED |
| **students(user\_id) (referenced by)** | — | — | |
| faculty\_advisories.student\_id ◆ | students(user\_id) | RESTRICT | |
| class\_representatives.student\_id ◆ | students(user\_id) | CASCADE | |
| event\_volunteers.student\_id ◆ | students(user\_id) | CASCADE | |
| attendance.user\_id ◆ | students(user\_id) | CASCADE | |
| session\_feedback.user\_id ◆ | students(user\_id) | CASCADE | |
| questions.student\_id ◆ | students(user\_id) | SET NULL | Preserves Q&A history |
| quiz\_participants.student\_id ◆ | students(user\_id) | SET NULL | |
| quiz\_answers.student\_id ◆ | students(user\_id) | SET NULL | |
| club\_members.user\_id ◆ | students(user\_id) | CASCADE | |
| induction\_marks.student\_id ◆ | students(user\_id) | CASCADE | |
| content\_progress.student\_id ◆ | students(user\_id) | CASCADE | |
| student\_mentors.student\_id ◆ | students(user\_id) | RESTRICT | |
| content\_access\_log.student\_id ◆ | students(user\_id) | CASCADE | |
| **teachers(user\_id) (referenced by)** | — | — | |
| ~~students.faculty\_advisor\_id~~ | — | — | DROPPED v4.3 — replaced by students.faculty\_advisor\_group\_id → faculty\_advisor\_groups(id), see below |
| ~~faculty\_advisories.teacher\_id~~ | — | — | Table archived v4.3 (faculty\_advisories\_archive) — no longer a live FK |
| faculty\_advisor\_groups.advisor\_head\_id ◆ | teachers(user\_id) | RESTRICT | ◆ NEW v4.3 |
| faculty\_advisor\_groups.faculty\_advisor\_id ◆ | teachers(user\_id) | RESTRICT | ◆ NEW v4.3 |
| class\_representatives.assigned\_by ◆ | teachers(user\_id) | RESTRICT | |
| event\_volunteers.assigned\_by ◆ | teachers(user\_id) | RESTRICT | |
| semester\_advance\_log.advanced\_by ◆ | users(id) | RESTRICT | FK target changed from teachers(user\_id) |
| semester\_advance\_log.program\_id ◆ | programs(id) | SET NULL | New in v4.1 |
| programs.hod\_id | teachers(user\_id) | SET NULL | |
| events.created\_by ◆ | users(id) | RESTRICT | FK target changed from teachers(user\_id) |
| attendx\_sessions.faculty\_id ◆ | teachers(user\_id) | RESTRICT | |
| attendx\_disputes.resolved\_by ◆ | teachers(user\_id) | SET NULL | |
| attendx\_overrides.faculty\_id ◆ | users(id) | RESTRICT | Immutable. FK target changed from teachers(user\_id) |
| session\_display\_grants.granted\_by ◆ | teachers(user\_id) | RESTRICT | |
| quiz\_questions.host\_id ◆ | teachers(user\_id) | RESTRICT | |
| quiz\_sessions.host\_id ◆ | teachers(user\_id) | RESTRICT | |
| qna\_boards.created\_by ◆ | users(id) | RESTRICT | FK target changed from teachers(user\_id) |
| questions.answered\_by ⚠DEPRECATED | teachers(user\_id) | SET NULL | Answer preserved on teacher delete. FK still physically enforced, but column is read-only as of v4.2 — see §3.5. |
| clubs.faculty\_incharge | teachers(user\_id) | SET NULL | |
| cms\_permissions.teacher\_id | teachers(user\_id) | CASCADE | |
| cms\_submissions.teacher\_id | teachers(user\_id) | CASCADE | |
| cms\_submissions.reviewed\_by ◆ | users(id) | SET NULL | FK target changed from teachers(user\_id) |
| campus\_locked\_routes.created\_by ◆ | users(id) | RESTRICT | FK target changed from teachers(user\_id) |
| campus\_route\_optimizations.triggered\_by ◆ | users(id) | RESTRICT | FK target changed from teachers(user\_id) |
| announcements.created\_by ◆ | users(id) | RESTRICT | FK target changed from teachers(user\_id) |
| direct\_messages.sender\_id ◆ | users(id) | RESTRICT | FK target changed from teachers(user\_id) |
| direct\_messages.recipient\_id ◆◆ | users(id) | RESTRICT | ◆◆ NEW in v4.2 (Gap A) — was FK→students(user\_id) CASCADE. Now any user type. |
| data\_import\_jobs.initiated\_by ◆ | users(id) | RESTRICT | Staff only. FK target changed from teachers(user\_id) |
| induction\_marks.updated\_by ◆ | users(id) | SET NULL | FK target changed from teachers(user\_id) |
| ~~student\_mentors.faculty\_advisor\_id~~ | — | — | Table archived v4.3 (student\_mentors\_archive) — no longer a live FK |
| ~~student\_mentors.assigned\_by~~ | — | — | Table archived v4.3 (student\_mentors\_archive) — no longer a live FK |
| ~~attendx\_sessions.faculty\_advisor\_id~~ | — | — | RETARGETED v4.3 — see attendx\_sessions.faculty\_advisor\_group\_id under faculty\_advisor\_groups(id), below |
| ~~announcements.faculty\_advisor\_id~~ | — | — | RETARGETED v4.3 — see announcements.faculty\_advisor\_group\_id under faculty\_advisor\_groups(id), below |
| role\_change\_audit.target\_user\_id | users(id) | RESTRICT | |
| role\_change\_audit.changed\_by | users(id) | RESTRICT | |
| **faculty\_advisor\_groups(id) (referenced by)** ◆ | — | — | ◆ NEW v4.3 |
| students.faculty\_advisor\_group\_id ◆ | faculty\_advisor\_groups(id) | SET NULL | Replaces students.faculty\_advisor\_id |
| attendx\_sessions.faculty\_advisor\_group\_id ◆ | faculty\_advisor\_groups(id) | SET NULL | Replaces attendx\_sessions.faculty\_advisor\_id |
| announcements.faculty\_advisor\_group\_id ◆ | faculty\_advisor\_groups(id) | SET NULL | Replaces announcements.faculty\_advisor\_id |
| faculty\_advisor\_group\_rooms.faculty\_advisor\_group\_id ◆ | faculty\_advisor\_groups(id) | CASCADE | |
| **events(id) (referenced by)** | — | — | |
| attendance.event\_id | events(id) | SET NULL | NULL = standalone AttendX session |
| event\_volunteers.event\_id ◆ | events(id) | CASCADE | |
| attendx\_sessions.event\_id | events(id) | SET NULL | NULL = standalone |
| quiz\_sessions.event\_id | events(id) | SET NULL | NULL = standalone |
| quiz\_questions.event\_id | events(id) | SET NULL | |
| qna\_boards.event\_id ◆ | events(id) | CASCADE | |
| event\_documents.event\_id ◆ | events(id) | CASCADE | |
| **campus\_nodes(id) (referenced by)** | — | — | |
| campus\_floor\_nodes.campus\_node\_id ◆ | campus\_nodes(id) | CASCADE | |
| campus\_edges.node\_a ◆ | campus\_nodes(id) | CASCADE | |
| campus\_edges.node\_b ◆ | campus\_nodes(id) | CASCADE | |
| campus\_floor\_edges.stairwell\_node ◆ | campus\_nodes(id) | SET NULL | |
| campus\_locked\_routes.(path JSONB) | — | — | Logical reference, no FK |
| clubs.meeting\_location\_id ◆ | campus\_nodes(id) | SET NULL | FK target changed from locations |
| teachers.office\_node\_id ◆ | campus\_nodes(id) | SET NULL | New in v4.1 |
| events.primary\_location\_id ◆ | campus\_nodes(id) | SET NULL | FK target changed from locations; column renamed from location\_id in v4.3 (ADR-054) |
| **Other notable FKs** | — | — | |
| attendance.session\_feedback\_id | session\_feedback(id) | RESTRICT | Never delete feedback while attendance references it |
| attendx\_overrides.attendance\_id | attendance(id) | RESTRICT | Immutable audit record |
| qna\_boards.club\_id ◆ | clubs(id) | CASCADE | |
| question\_answers.question\_id ◆ | questions(id) | CASCADE | Activated v4.2 |
| question\_answers.author\_id ◆ | users(id) | CASCADE | Activated v4.2 |
| question\_answer\_votes.answer\_id ◆ | question\_answers(id) | CASCADE | Activated v4.2 |
| announcements.club\_id ◆ | clubs(id) | SET NULL | |
| announcements.program\_id | programs(id) | SET NULL | |
| quiz\_sessions.event\_document\_id ◆ | event\_documents(id) | SET NULL | New in v4.1 |
| induction\_marks.quiz\_session\_id ◆ | quiz\_sessions(id) | SET NULL | New in v4.1 |

---

## 6. Triggers & Computed Behaviors

| Trigger | Table | When | What |
|---|---|---|---|
| ~~trg\_programs\_no\_cycle~~ | — | — | DROPPED v4.3 (ADR-053) — went with `programs.parent_id` when it was dropped (never used in practice). |
| trg\_progress\_no\_downgrade | content\_progress | BEFORE UPDATE | Cannot downgrade 'completed' status |
| trg\_content\_progress\_score\_check ◆ | content\_progress | BEFORE INSERT/UPDATE | Quiz+completed requires score; non-quiz cannot have score. (Renamed from trg\_module\_score) |
| trg\_announcement\_expiry | announcements | BEFORE INSERT/UPDATE | Sets is\_expired based on expires\_at vs NOW() |
| trg\_attendx\_session\_updated | attendx\_sessions | BEFORE UPDATE | Auto-maintains updated\_at |
| ~~faculty\_advisories\_max15~~ | — | — | DROPPED v4.3 (ADR-026) — went with `faculty_advisories` when it was archived. Replaced by `trg_fa_group_max_students` below. |
| trg\_fa\_group\_max\_students ◆ | students | BEFORE INSERT/UPDATE | ◆ NEW v4.3 (ADR-026). Raises if `COUNT(*) FROM students WHERE faculty_advisor_group_id = NEW.faculty_advisor_group_id` would exceed that group's `faculty_advisor_groups.max_students`. |
| trg\_fa\_group\_mentor\_revoke\_grants ◆ | faculty\_advisor\_groups | AFTER UPDATE | ◆ Reworked 2026-07-24 — see note below. When `student_mentor_id` changes to a different value (or NULL), auto-revokes any open `session_display_grants` the outgoing mentor held for this group's sessions. |

**Reconciliation note (2026-07-24):** the previous version of this table had `trg_student_mentors_revoke_grants`, added the same day the mentor-revocation gap (BUSINESS_LOGIC.md §4.3) was closed — watching `student_mentors.revoked_at` and querying `attendx_sessions.faculty_advisor_id`. Both of those no longer exist as of v4.3's `faculty_advisor_groups` restructuring (ADR-026/ADR-029), which happened independently in a separate thread and wasn't aware of this trigger. Reworked below to watch `faculty_advisor_groups.student_mentor_id` instead and query `attendx_sessions.faculty_advisor_group_id` — same intent (a mentor who's no longer the mentor shouldn't keep QR-display access), adapted to the new table shape:

```sql
CREATE OR REPLACE FUNCTION trg_revoke_mentor_grants() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.student_mentor_id IS DISTINCT FROM OLD.student_mentor_id
     AND OLD.student_mentor_id IS NOT NULL THEN
    UPDATE session_display_grants
    SET revoked_at = NOW()
    WHERE granted_to = OLD.student_mentor_id
      AND revoked_at IS NULL
      AND session_id IN (
        SELECT id FROM attendx_sessions
        WHERE faculty_advisor_group_id = NEW.id
      );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fa_group_mentor_revoke_grants
AFTER UPDATE ON faculty_advisor_groups
FOR EACH ROW EXECUTE FUNCTION trg_revoke_mentor_grants();
```

```sql
CREATE OR REPLACE FUNCTION trg_fa_group_max_students_check() RETURNS TRIGGER AS $$
DECLARE
  current_count INT;
  max_allowed SMALLINT;
BEGIN
  IF NEW.faculty_advisor_group_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT max_students INTO max_allowed FROM faculty_advisor_groups WHERE id = NEW.faculty_advisor_group_id;
  SELECT COUNT(*) INTO current_count FROM students WHERE faculty_advisor_group_id = NEW.faculty_advisor_group_id;
  IF current_count >= max_allowed THEN
    RAISE EXCEPTION 'faculty_advisor_group % already has % students (max %)', NEW.faculty_advisor_group_id, current_count, max_allowed;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fa_group_max_students
BEFORE INSERT OR UPDATE OF faculty_advisor_group_id ON students
FOR EACH ROW EXECUTE FUNCTION trg_fa_group_max_students_check();
```

**pg\_cron jobs (required companion jobs):**
- Every 5 min: `UPDATE announcements SET is_expired=TRUE WHERE expires_at<=NOW() AND is_expired=FALSE`
- Every 5 min: `UPDATE events SET status='live' WHERE starts_at<=NOW() AND status='published'`
- Every 5 min: `UPDATE events SET status='completed' WHERE ends_at<=NOW() AND status='live'`
- Every 30 days: `DELETE FROM attendx_nonce_log WHERE consumed_at < NOW() - INTERVAL '30 days'`

**Cascade chain documentation:**
- attendx\_sessions → session\_feedback (CASCADE) → attendance.session\_feedback\_id (RESTRICT)
  Result: Cannot DELETE attendx\_sessions once attendance exists. Use flush\_status lifecycle.

- (v4.1.1 and earlier) event\_schedules.parent\_event\_id ↔ events.schedule\_id bidirectional reference
  REMOVED in v4.2 along with event\_schedules/event\_instances. No longer applicable.

---

## 7. Column-Level Privileges

| Column | Table | Restriction |
|---|---|---|
| fcm\_token | users | REVOKE SELECT FROM app\_role; GRANT to notif\_service\_role only |
| staff\_role | staff | REVOKE INSERT/UPDATE FROM app\_role. Staff table managed only via developer\_role. All changes logged to role\_change\_audit. |
| student\_id | questions | REVOKE SELECT FROM app\_role; GRANT to admin\_role (prevents Q&A deanonymization) |
| correct\_option\_id | quiz\_questions | REVOKE SELECT FROM app\_role; GRANT to admin\_role (server-side scoring only) |
| password\_hash | users | Added 2026-07-24 (was documented in TAD.md/BUSINESS_LOGIC.md at the time but missed in this table — added here now). REVOKE UPDATE FROM import\_role specifically — NOT app\_role, which still needs UPDATE on this column for legitimate password change/reset (PATCH /users/me/password, PATCH /admin/users/:id/reset-password). Closes a gap where the bulk-import feature's protection for this column was application-layer allowlist only; import\_role is the dedicated, narrower role the bulk-import worker connects as. |
| SELECT (whole table) | antiragging\_reports | Added 2026-07-24 (v4.3, ADR-040/048). REVOKE SELECT FROM app\_role entirely — same DB-level lockdown pattern as `questions.student_id`/`quiz_questions.correct_option_id` above, just table-wide rather than column-specific since every column here is sensitive. Visibility restricted to `staff_role = 'admin'` at the application layer on top of this. |

---

## 8. v3.7 → v4.0 Migration Notes

**Tables DROPPED:**
- `user_profiles` → fields distributed to students/teachers/guests
- `locations`, `floor_maps`, `location_nodes`, `location_edges` → replaced by 13 campus\_\* tables
- `induction_modules`, `module_resources` → Strapi silicon\_cms DB now owns content

**ENUMs RETIRED:**
- `user_role` → replaced by user\_type ENUM + boolean flags on teachers
- `location_type` → orphaned (locations table dropped)

**Tables RENAMED:**
- `module_progress` → `content_progress` (extended to cover Strapi modules + quiz)
- `guest_users` → `guests` (restructured; auth fields moved to base users table)

**Column changes requiring migration DDL:**
- `events.location_id` FK target: `locations(id)` → `campus_nodes(id)`
- `attendance.user_id` FK target: `users(id)` → `students(user_id)`
- `questions.event_id` → replaced by `questions.board_id FK→qna_boards(id)`
- `attendx_sessions.dispute_deadline` GENERATED: fixed 5-min → dynamic via dispute\_window\_secs
- `faculty_advisories` UNIQUE: full constraint → partial index WHERE revoked\_at IS NULL

### v4.0 → v4.1 Changes

**New tables (run CREATE TABLE in this order due to FK dependencies):**
1. staff (depends on users)
2. student\_mentors (depends on students, teachers)
3. event\_documents (depends on events, users)
4. content\_access\_log (depends on students)

**Columns added:**
- teachers: office\_node\_id UUID NULL
- attendx\_sessions: session\_slot TEXT NULL, faculty\_advisor\_id UUID NULL
- attendx\_disputes: teacher\_note TEXT NULL (was already in v4.0, confirm present)
- attendx\_overrides: faculty\_id FK target → users(id)
- campus\_edges: is\_accessible BOOLEAN NOT NULL DEFAULT TRUE
- campus\_floor\_edges: is\_accessible BOOLEAN NOT NULL DEFAULT TRUE
- quiz\_sessions: event\_document\_id UUID NULL
- quiz\_session\_questions: time\_limit\_secs SMALLINT NULL
- induction\_marks: quiz\_session\_id UUID NULL
- clubs: strapi\_page\_id TEXT NULL
- semester\_advance\_log: program\_id UUID NULL
- events.created\_by: FK target → users(id)
- attendance.event\_id: NOT NULL → NULL (breaking change — run with care)

**Columns removed:**
- teachers: is\_admin, is\_developer (moved to staff table)
- attendx\_disputes: denial\_reason (superseded by teacher\_note)
- campus\_floor\_assets: is\_public (moved to campus\_floor\_permissions)

**ENUM changes:**
- user\_type: ADD VALUE 'staff'
- cms\_content\_type: ADD VALUE 'club-page'
  (Note: ALTER TYPE ADD VALUE cannot run inside a transaction)

**Drizzle Kit migration order:**
1. ALTER TYPE user\_type ADD VALUE 'staff'; (outside transaction)
2. ALTER TYPE cms\_content\_type ADD VALUE 'club-page'; (outside transaction)
3. ALTER TABLE teachers ADD COLUMN office\_node\_id UUID REFERENCES campus\_nodes(id) ON DELETE SET NULL;
4. ALTER TABLE teachers DROP COLUMN is\_admin;
5. ALTER TABLE teachers DROP COLUMN is\_developer;
6. CREATE TABLE staff (...);
7. CREATE TABLE student\_mentors (...);
8. CREATE TABLE event\_documents (...);
9. CREATE TABLE content\_access\_log (...);
10. ALTER TABLE attendance ALTER COLUMN event\_id DROP NOT NULL;
11. ALTER TABLE campus\_edges ADD COLUMN is\_accessible BOOLEAN NOT NULL DEFAULT TRUE;
12. ALTER TABLE campus\_floor\_edges ADD COLUMN is\_accessible BOOLEAN NOT NULL DEFAULT TRUE;
13. ALTER TABLE campus\_floor\_assets DROP COLUMN is\_public;
14. ALTER TABLE attendx\_sessions ADD COLUMN session\_slot TEXT CHECK (...);
15. ALTER TABLE attendx\_sessions ADD COLUMN faculty\_advisor\_id UUID REFERENCES teachers(user\_id) ON DELETE SET NULL;
16. ALTER TABLE attendx\_disputes DROP COLUMN denial\_reason;
17. ALTER TABLE quiz\_sessions ADD COLUMN event\_document\_id UUID REFERENCES event\_documents(id) ON DELETE SET NULL;
18. ALTER TABLE quiz\_session\_questions ADD COLUMN time\_limit\_secs SMALLINT;
19. ALTER TABLE induction\_marks ADD COLUMN quiz\_session\_id UUID REFERENCES quiz\_sessions(id) ON DELETE SET NULL;
20. ALTER TABLE clubs ADD COLUMN strapi\_page\_id TEXT;
21. ALTER TABLE semester\_advance\_log ADD COLUMN program\_id UUID REFERENCES programs(id) ON DELETE SET NULL;
22. -- Update FK constraints (require DROP CONSTRAINT + ADD CONSTRAINT):
    -- events.created\_by, announcements.created\_by, qna\_boards.created\_by,
    -- campus\_locked\_routes.created\_by, campus\_route\_optimizations.triggered\_by,
    -- data\_import\_jobs.initiated\_by, direct\_messages.sender\_id,
    -- cms\_submissions.reviewed\_by, attendx\_overrides.faculty\_id,
    -- induction\_marks.updated\_by, semester\_advance\_log.advanced\_by
    -- All change from FK→teachers(user\_id) to FK→users(id)
23. CREATE all new indexes

### v4.1 → v4.1.1 Changes

**Documentation-only fixes (no DDL, no schema changes) — from AUDIT 2026-07-16:**
- Header `**Version:**` field corrected (was still showing "4.0")
- `teachers` table intro sentence corrected — no longer contradicts the
  ADR-015 note; teachers table has no system-level privilege flags
- ADR-010 status updated to "Superseded by ADR-015" for clarity

### v4.1.1 → v4.2 Changes (2026-07-18)

**Tables DROPPED:**
- `event_schedules`, `event_instances` — no genuine rule-based recurrence use case in induction week (ADR-017)
- `student_field_edit_permissions` — was a global policy, not a per-student grant; moved to backend config (ADR-016)

**Tables ACTIVATED (were deferred):**
- `question_answers`, `question_answer_votes` — multi-answer QnA (ADR-018)

**Columns added:**
- `events`: `series_label TEXT NULL` (replaces schedule grouping), `auto_publish_at TIMESTAMPTZ NULL` (relocated from event_schedules), `reminder_mins SMALLINT[] NULL` (relocated from event_schedules)
- `attendx_sessions`: no new columns — `chk_session_mode` is a CHECK constraint on existing columns (ADR-019)
- `announcements`: `faculty_advisor_id UUID NULL FK→teachers(user_id) SET NULL` (ADR-021, Gap B)

**Columns removed:**
- `events`: `schedule_id` (event_schedules dropped)
- `qna_boards`: `schedule_id` (event_schedules dropped); `board_type` ENUM value 'schedule' removed
- `students`: (implicit) no more `student_field_edit_permissions` grant table to reference

**Columns retargeted (FK change, requires DROP CONSTRAINT + ADD CONSTRAINT):**
- `direct_messages.recipient_id`: `students(user_id)` → `users(id)`, CASCADE → RESTRICT (ADR-020, Gap A)

**Columns deprecated (kept, not dropped — read-only going forward):**
- `questions.answer`, `questions.answered_by`, `questions.answered_at` — superseded by `question_answers`, backfilled via one-time migration (see §3.5)

**ENUM changes:**
- `ann_audience`: ADD VALUE 'advisory_group' (ADR-021, Gap B)
- `board_type`: DROP VALUE 'schedule' (requires type recreation — Postgres cannot drop ENUM values directly; see note below)
- `recurrence_type`: RETIRED (orphaned — event_schedules dropped)

**New CHECK constraints:**
- `attendx_sessions.chk_session_mode` — event-linked XOR advisor-group-standalone (ADR-019)
- `announcements.chk_announcement_advisory_scope` — faculty_advisor_id set iff audience='advisory_group' (ADR-021)

**Drizzle Kit migration order:**
1. `ALTER TYPE ann_audience ADD VALUE 'advisory_group';` (outside transaction)
2. `ALTER TABLE announcements ADD COLUMN faculty_advisor_id UUID REFERENCES teachers(user_id) ON DELETE SET NULL;`
3. `ALTER TABLE announcements ADD CONSTRAINT chk_announcement_advisory_scope CHECK (...);`
4. `ALTER TABLE events ADD COLUMN series_label TEXT;`
5. `ALTER TABLE events ADD COLUMN auto_publish_at TIMESTAMPTZ;`
6. `ALTER TABLE events ADD COLUMN reminder_mins SMALLINT[];`
7. Backfill `question_answers` from `questions.answer` (see §3.5 migration SQL)
8. `SELECT count(*) FROM attendx_sessions WHERE NOT (chk_session_mode predicate);` — verify zero rows before step 9
9. `ALTER TABLE attendx_sessions ADD CONSTRAINT chk_session_mode CHECK (...);`
10. `ALTER TABLE direct_messages DROP CONSTRAINT direct_messages_recipient_id_fkey;`
11. `ALTER TABLE direct_messages ADD CONSTRAINT direct_messages_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE RESTRICT;`
12. `ALTER TABLE qna_boards DROP COLUMN schedule_id;`
13. `ALTER TABLE events DROP COLUMN schedule_id;`
14. `DROP TABLE event_instances;`
15. `DROP TABLE event_schedules;`
16. `DROP TABLE student_field_edit_permissions;`
17. `DROP TYPE recurrence_type;`
18. **Before recreating the type (added 2026-07-24 — this step was missing):** `UPDATE qna_boards SET board_type='standalone' WHERE board_type='schedule';` (or `DELETE` the rows if none should survive) — any existing `board_type='schedule'` row would make the type recreation below fail, since Postgres can't cast a value into a new enum type that no longer contains it. Confirm zero `'schedule'` rows remain (`SELECT count(*) FROM qna_boards WHERE board_type='schedule';` → 0) before proceeding.
19. Recreate `board_type` ENUM without 'schedule' value (Postgres requires: create new type, migrate column, drop old type, rename — cannot ALTER TYPE DROP VALUE directly)

---

### v4.2 → v4.3 Changes (2026-07-22, applied 2026-07-24 — pending institute confirmation, see decisions.md)

**New types first:**
1. `CREATE TYPE degree_level AS ENUM ('B.Tech', 'M.Tech', 'M.Sc', 'MCA', 'IMCA');`
2. `CREATE TYPE event_mode AS ENUM ('online', 'offline');`

**New tables:**
3. `CREATE TABLE faculty_advisor_groups (...)` — see §3.2 for full definition.
4. `CREATE TABLE faculty_advisor_group_rooms (...)` — see §3.4 for full definition.
5. `CREATE TABLE antiragging_reports (...)` — see §3.10 for full definition.

**New columns on existing tables:**
6. `ALTER TABLE users ADD COLUMN email VARCHAR(320) NULL;`
7. `CREATE UNIQUE INDEX idx_users_email ON users(email) WHERE email IS NOT NULL;`
8. `ALTER TABLE teachers ADD COLUMN is_advisor_head BOOLEAN NOT NULL DEFAULT FALSE;`
9. `ALTER TABLE campus_nodes ADD COLUMN description TEXT NULL;`
10. `ALTER TABLE events ADD COLUMN mode event_mode NOT NULL DEFAULT 'offline';`
11. `ALTER TABLE students ADD COLUMN faculty_advisor_group_id UUID NULL REFERENCES faculty_advisor_groups(id) ON DELETE SET NULL;`
12. `ALTER TABLE attendx_sessions ADD COLUMN faculty_advisor_group_id UUID NULL REFERENCES faculty_advisor_groups(id) ON DELETE SET NULL;`
13. `ALTER TABLE announcements ADD COLUMN faculty_advisor_group_id UUID NULL REFERENCES faculty_advisor_groups(id) ON DELETE SET NULL;`

**One-time data backfill (application-level, before proceeding to drops below):**
14. Backfill `faculty_advisor_groups` from the current `faculty_advisories` + `student_mentors` data (group by teacher + academic_year).
15. Backfill `students.faculty_advisor_group_id`, `attendx_sessions.faculty_advisor_group_id`, `announcements.faculty_advisor_group_id` from the old `faculty_advisor_id` columns, joined through the newly-populated `faculty_advisor_groups`.
16. Backfill `programs.degree` + `programs.branch` from the institute's Degree/Branch/Program/Program\_Type/Duration table (all 15 rows, confirmed).

**Drop old columns/constraints (after backfill is verified complete):**
17. `ALTER TABLE students DROP COLUMN faculty_advisor_id;`
18. `ALTER TABLE attendx_sessions DROP COLUMN faculty_advisor_id;`
19. `ALTER TABLE announcements DROP COLUMN faculty_advisor_id;`
20. `ALTER TABLE clubs DROP COLUMN program_id; DROP INDEX idx_clubs_prog;`
21. `ALTER TABLE teachers DROP COLUMN employee_id; DROP INDEX idx_teachers_employee;`
22. `DROP TRIGGER faculty_advisories_max15 ON faculty_advisories;`
23. `DROP TRIGGER trg_programs_no_cycle ON programs;`
24. `ALTER TABLE programs DROP COLUMN parent_id; -- idx_programs_parent dropped with it`

**Rename (plain, same FK target):**
25. `ALTER TABLE events RENAME COLUMN location_id TO primary_location_id;`

**Constraints updated (drop + recreate to change the underlying columns):**
26. `ALTER TABLE attendx_sessions DROP CONSTRAINT chk_session_mode;` then recreate per §3.8's updated definition (relaxes event mode to optionally carry `faculty_advisor_group_id`).
27. `ALTER TABLE announcements DROP CONSTRAINT chk_announcement_advisory_scope;` then recreate referencing `faculty_advisor_group_id` instead of `faculty_advisor_id`.

**Programs table rebuild (see §3.1 for the full sequence — summarized):**
28. Add `degree`/`branch` nullable → backfill (step 16 above) → set NOT NULL → drop `program_code` constraint and column → add `uq_programs_degree_branch` → drop `program_type` column and re-add as GENERATED from `degree` → drop `dept_code` column and `DROP TYPE dept_code`.

**Archive, don't drop (data preserved, just frozen):**
29. `ALTER TABLE faculty_advisories RENAME TO faculty_advisories_archive;`
30. `ALTER TABLE student_mentors RENAME TO student_mentors_archive;`
31. `DROP INDEX uq_active_advisor, idx_faculty_advisories_teacher, idx_faculty_advisories_active, uq_active_mentor, idx_student_mentors_advisor, idx_student_mentors_student;` (indexes dropped, archived table data untouched)

**New triggers:**
32. `CREATE TRIGGER trg_fa_group_max_students ...` — see §6 for full definition.
33. `CREATE TRIGGER trg_fa_group_mentor_revoke_grants ...` — see §6 for full definition (reworks the v4.2-era `trg_student_mentors_revoke_grants` for the new table shape).

**New column-level privilege:**
34. `REVOKE SELECT ON antiragging_reports FROM app_role;` — see §7.

**Promote from deferred to active (no schema change):**
35. `ai_query_log` — move its documentation from §3.11 to §3.10. No DDL needed, it was already fully built.

---

## 9. ADR Reference

| ADR | Title | Status |
|---|---|---|
| ADR-001 | Username (SIC) not email as auth identifier | Decided |
| ADR-002 | Biometric verification removed from AttendX | Decided |
| ADR-003 | Oracle Cloud VM not college server (Hyderabad region — corrected 2026-07-19, was Mumbai; see context.md §19) | Decided |
| ADR-004 | Valkey not Redis/Dragonfly/KeyDB | Decided |
| ADR-005 | Firebase Storage not S3/Google Drive | Decided |
| ADR-006 | Password reset via email deferred | Decided |
| ADR-007 | Biometric hash never stored (device secure enclave) | Decided |
| ADR-008 | users split into base + type tables (not single-table) | Decided |
| ADR-009 | Strapi owns content; silicon\_app owns progress tracking | Decided |
| ADR-010 | Developer role as boolean flag with col-level privilege | Superseded by ADR-015 |
| ADR-011 | campus\_nodes UUID PK (not TEXT) | Decided |
| ADR-012 | dispute\_window\_secs configurable (not fixed GENERATED) | Decided |
| ADR-013 | Context tables for sub-roles (not role\_assignments table) | Decided |
| ADR-014 | qna\_boards model replaces event\_id on questions | Decided |
| ADR-015 | Admin and Developer as separate staff user type (supersedes ADR-010) | Decided |
| ADR-016 | student\_field\_edit\_permissions table removed — global editability policy moved to backend config, not per-student DB grant | Decided |
| ADR-017 | event\_schedules/event\_instances removed — no genuine rule-based recurrence use case in induction week; plain events rows + optional series\_label used instead | Decided |
| ADR-018 | question\_answers/question\_answer\_votes activated (multi-answer QnA); questions.answer/answered\_by/answered\_at deprecated as read-only legacy columns, not dropped | Decided |
| ADR-019 | attendx\_sessions.chk\_session\_mode CHECK constraint added — DB-level enforcement that event-linked and advisor-group-standalone modes are mutually exclusive | Decided |
| ADR-020 | direct\_messages.recipient\_id retargeted from students(user\_id) to users(id) — 1:1 messaging must support any authority to any user type, not just teacher/staff→student | Decided |
| ADR-021 | announcements gains faculty\_advisor\_id + 'advisory\_group' audience value — dedicated 1:N broadcast for a faculty advisor to their own advisory group, reusing faculty\_advisories as source of truth rather than looping direct\_messages | Decided |
| ADR-022 | AI model: Gemini 3.5 Flash (free tier) — assigned an ADR number 2026-07-24; decision itself dated 2026-07-19, see context.md §20 | Decided |
| ADR-023 | Hosting platform: Oracle Free + Firebase free tier only, no Railway — assigned an ADR number 2026-07-24; decision itself dated 2026-07-19, see context.md §20.2 | Decided |
| ADR-024 | `uq_one_official_answer` partial unique index added on question\_answers(question\_id) WHERE is\_official — promotes "at most one official answer" from an API-layer-only recommendation to a DB-level guarantee, closing a real concurrent-write race | Decided 2026-07-24 |
| ADR-025 | `trg_student_mentors_revoke_grants` added to schema §6 — closes the previously-open item (BUSINESS_LOGIC.md §4.3) where a revoked student mentor could retain session_display_grants QR-display access | Decided 2026-07-24 — **reworked same day** into `trg_fa_group_mentor_revoke_grants` when v4.3's ADR-026 restructuring (independent thread) removed the `student_mentors` table this originally watched; same intent, see §6 |
| ADR-026 | `faculty_advisor_groups` replaces `faculty_advisories` + `student_mentors` — models the institute's real 4-level hierarchy (Advisor Head → Faculty Advisor Group → Faculty Advisor + Student Mentor → ~15 Students) as one table instead of two | Decided (v4.3, pending institute confirmation) |
| ADR-027 | Every FK targets `faculty_advisor_groups.id` (UUID), never `group_name` — same convention as `campus_nodes` (ADR-011) and `programs.program_id` | Decided |
| ADR-028 | Reassignment history lives in `role_change_audit` (new change\_type values), not a dedicated new audit table | Decided |
| ADR-029 | `attendx_sessions` and `announcements` retargeted from `faculty_advisor_id` (teacher) to `faculty_advisor_group_id` (group) — a teacher can lead different groups across different years, so the group is the unambiguous key | Decided |
| ADR-030 | Legacy `faculty_advisories`/`student_mentors` data archived (renamed `_archive`, frozen), not force-migrated into `event_volunteers` | Decided |
| ADR-031 | `faculty_advisor_group_rooms` — dedicated table for event room allocation, not a generic polymorphic one | Decided |
| ADR-032 | `teachers.is_advisor_head` added — same denormalized-cache pattern as is\_hod/is\_faculty\_incharge/is\_faculty\_advisor (ADR-013) | Decided |
| ADR-033 | `teachers.employee_id` dropped — never used in practice | Decided |
| ADR-034 | `users.email` added — contact/notification only, does not change ADR-001 (SIC/username remains the auth identifier) | Decided |
| ADR-035 | Superseded — see ADR-043 | Superseded |
| ADR-036 | `events.mode` added (`online`/`offline`, no `hybrid`) | Decided |
| ADR-037 | `ai_query_log` promoted from deferred to active — no schema change, already fully designed for the attendance/quiz/QnA analytics use case | Decided |
| ADR-038 | `clubs.program_id` dropped — all clubs now dept-agnostic | Decided |
| ADR-039 | `campus_nodes.description` added — general "tap a node to see its info" field, covers bus stops and other facilities | Decided |
| ADR-040 | `antiragging_reports` table added — structure decided, flagged for institute/policy review given its regulatory weight | Decided (structure) — flagged for review |
| ADR-041 | Self-service password change (`PATCH /users/me/password`) confirmed — no schema change, already anticipated in v4.2 §3.1 | Decided |
| ADR-042 | Admin/developer password reset (`PATCH /admin/users/:id/reset-password`) confirmed, gated to staff\_role IN ('admin','developer') | Decided |
| ADR-043 | `programs` rebuilt around `degree` + `branch`, supersedes ADR-035 — fixes a collision `program_type`'s 3 buckets couldn't prevent, since two different PG-level degrees could share a branch | Decided |
| ADR-044 | `dept_code` dropped entirely from `programs` — nothing else in the schema referenced it | Decided — supersedes the dept\_code portion of ADR-035 |
| ADR-045 | One `faculty_advisor_groups` row per teacher per year confirmed as a real UNIQUE constraint (`uq_fa_groups_advisor_year`) | Decided |
| ADR-046 | `events.mode`: confirmed no `hybrid` value, exactly as ADR-036 built it | Decided |
| ADR-047 | Password reset: admin-reset logging to role\_change\_audit confirmed; `must_change_password` flag not built | Decided — resolves ADR-042's open items |
| ADR-048 | Anti-Ragging Cell: `staff_role='admin'` holds visibility for now, extensible to a dedicated committee role later | Decided — resolves ADR-040's open item |
| ADR-049 | `events.meeting_url`: not needed, online events rare enough to reuse `description` instead | Decided |
| ADR-050 | Anti-Ragging Cell info page: CMS content (Strapi), not a table — the reporting form (antiragging\_reports) stays relational, the informational page doesn't | Decided |
| ADR-051 | AttendX: `chk_session_mode` relaxed so event mode may optionally carry a group scope — closes the gap where a Faculty Advisor couldn't run their own group's attendance within one shared event | Decided |
| ADR-052 | Live Quiz & QnA: confirmed group-wise reporting only, no per-group parallel sessions needed | Decided |
| ADR-053 | `programs.parent_id` dropped — self-reference never used in practice across all 15 real program rows | Decided |
| ADR-054 | `events.location_id` renamed to `primary_location_id` — same FK target, naming headroom for a possible future secondary-location column | Decided |
| ADR-055 | Switch to institute-provided server, supersedes ADR-003 — Oracle Cloud's credit-card signup requirement was a hard blocker neither developer could clear on the 7-day timeline. Compute layer only; Firebase/Cloudflare unaffected in principle. Partially specified pending institute IT details (specs, access, network policy) — see the ADR file for open questions | Decided 2026-07-26 — pending institute IT details |
| ADR-056 | Natural-key resolution for bulk import/manual entry — a shared mechanism resolving usernames to UUIDs (with type-checking) before any actor-FK column is written, since no human filling a spreadsheet knows a UUID. Covers import ordering, export mirroring, batch resolution for performance, and a live-resolution UX for manual entry. See the ADR file and BUSINESS_LOGIC.md §7.2 for the full design | Decided 2026-07-26 |

**Note (2026-07-24):** ADR-026–054 originated in a separate chat thread's `decisions.md` (schema v4.3, applied there to `SiliconInduction_DB_Schema_v4_3_TESTING.md`) and were renumbered from that document's own ADR-022–050 to avoid colliding with ADR-022–025 above, which were already applied here first. Full decision text, including SQL and rationale not summarized in this table, lives in `decisions.md`. **Status: internally decided, not yet institute-confirmed** — see this document's version header.
