# SiliconInduction — Decisions Log

**⚠ Renumbered 2026-07-24.** This file originally started at ADR-022 (its
own author's next-available number after ADR-021). Independently, in a
different chat session working from the same schema v4.2 baseline,
ADR-022 through ADR-025 were already assigned to four unrelated decisions
(Gemini AI model, free-tier hosting, a `uq_one_official_answer` DB
constraint, and the `trg_student_mentors_revoke_grants` trigger) — all
already applied to `SiliconInduction_DB_Schema_v4_2.md`, `TAD.md`,
`MASTER_REFERENCE_INDEX.md`, `BUSINESS_LOGIC.md`, `_BRIEFING.md`, and
`_MANIFEST.md`. Rather than re-touch those seven already-finalized files,
every ADR number in *this* file has been shifted up by 4 (old ADR-022 →
new ADR-026, ..., old ADR-050 → new ADR-054) — including every internal
cross-reference ("supersedes ADR-...", "resolves ADR-...'s open items",
etc.), verified after the shift. **Action needed:** apply this same +4
shift to `SiliconInduction_DB_Schema_v4_3_TESTING.md` in whichever
session/thread holds it, so the two documents don't drift apart on this
point — that file wasn't available here to fix directly.

*Continues the ADR convention from `SiliconInduction_DB_Schema_v4_2.md` §9 (last entry: ADR-021). This log starts at ADR-026. Baseline: schema v4.2 (2026-07-18).*

**⚠ Merge status, added 2026-07-24 (later the same day as the renumbering above):** every decision in this file has since been fully merged into the mainline schema doc, PRD, context.md, tasks.md, `_GLOSSARY.md`, `_TRACKER.md`, `TAD.md`, `SCHEMA_DESIGN_DECISIONS.md`, `BUSINESS_LOGIC.md`, `_BRIEFING.md`, and `_MANIFEST.md` — not left as a separate, unapplied proposal. This file remains the detailed rationale record (the schema doc's §9 ADR Reference has only a condensed summary of each). **Still true:** the merge itself is pending institute confirmation (see `SEVEN_DAY_PLAN.md` and `_BRIEFING.md`'s Blockers line) — "merged into the mainline" and "confirmed by the institute" are two different things; only the first has happened.

> ⚠ **Overall status: TESTING — not fully resolved.** Every ADR below is marked "Decided" in the sense that the team has settled on it internally, but none of it has been cross-verified with the institute yet. Applied to `SiliconInduction_DB_Schema_v4_3_TESTING.md` for review. Treat "Decided" here as "our working decision, pending institute confirmation" — not a green light to migrate production. See the Open Items list at the bottom for what's explicitly still outstanding, and treat anything touching Faculty Advisor Groups, the `programs` rebuild, or AttendX scoping as provisional until the institute has looked at it.

**Session:** 2026-07-22 — Faculty Advisor Group restructuring, teacher role model, general schema changes, password management.

---

## A. Faculty Advisor Group Hierarchy

### ADR-026 — `faculty_advisor_groups` replaces `faculty_advisories` + `student_mentors`
**Status:** Decided

The institute's real structure is a 4-level hierarchy per academic year: Advisor Head → (4-5) Faculty Advisor Groups → 1 Faculty Advisor + 1 Student Mentor + ~15 Students. A single table models one row per group per year instead of two separate relationship tables.

```
faculty_advisor_groups
  id                   UUID          PK, gen_uuidv7()
  group_name           VARCHAR(20)   NOT NULL, UNIQUE   -- institute code, e.g. 'FA26-01-01'
  academic_year        SMALLINT      NOT NULL           -- e.g. 2026; queryable, not parsed from group_name
  advisor_head_id       UUID          NOT NULL, FK→teachers(user_id) RESTRICT
  faculty_advisor_id    UUID          NOT NULL, FK→teachers(user_id) RESTRICT
  student_mentor_id     UUID          NULL,     FK→students(user_id) SET NULL
  max_students           SMALLINT      NOT NULL DEFAULT 15, CHECK (max_students > 0)
  is_active               BOOLEAN       NOT NULL DEFAULT TRUE
  created_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW()
  updated_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW()

INDEX idx_fa_groups_head     ON (advisor_head_id)
UNIQUE uq_fa_groups_advisor_year ON (faculty_advisor_id, academic_year)  -- one FA group per teacher per year, confirmed (ADR-045)
```

**students table:**
```
ALTER TABLE students ADD COLUMN faculty_advisor_group_id UUID NULL
  REFERENCES faculty_advisor_groups(id) ON DELETE SET NULL;
ALTER TABLE students DROP COLUMN faculty_advisor_id;
```

**Dropped:** `faculty_advisories`, `student_mentors` tables; their indexes (`uq_active_advisor`, `idx_faculty_advisories_teacher`, `idx_faculty_advisories_active`, `uq_active_mentor`, `idx_student_mentors_advisor`, `idx_student_mentors_student`); trigger `faculty_advisories_max15`.

**New trigger** `trg_fa_group_max_students` (BEFORE INSERT/UPDATE ON students): raises if `COUNT(*) FROM students WHERE faculty_advisor_group_id = NEW.faculty_advisor_group_id` would exceed that group's `max_students`. Replaces `faculty_advisories_max15`.

Net effect: 2 tables → 1, and a mid-year advisor/mentor swap becomes a single `UPDATE faculty_advisor_groups SET faculty_advisor_id = ...` instead of a revoke-and-reinsert on `faculty_advisories`. Students never move rows when their advisor changes — only when they change groups.

### ADR-027 — Reference by `id` (UUID), not by `group_name` (text)
**Status:** Decided — amends the original proposal

`group_name` stays the institute-facing **business key** (`UNIQUE NOT NULL`), but every FK in the schema (`students.faculty_advisor_group_id`, and anything under §B below) points at `faculty_advisor_groups.id`, not at `group_name`. This matches the schema's own established convention (ADR-011: `campus_nodes` gets a UUID PK even though `name` is unique and human-readable; `programs.program_code` is unique but never used as an FK target — `program_id` always is). `group_name` is never parsed for logic, same treatment as `users.username`.

### ADR-028 — Reassignment history lives in `role_change_audit`, not a new audit table
**Status:** Decided

`faculty_advisor_groups` rows are mutated in place (advisor/mentor/head changed via `UPDATE`), and `role_change_audit` — which already exists and already logs `advisor_assigned`, `faculty_incharge_assigned`, `hod_assigned` — picks up two new `change_type` values: `faculty_advisor_group_advisor_changed`, `faculty_advisor_group_mentor_changed` (and `..._head_changed` if useful). No dedicated history table is added; this avoids recreating the kind of table `student_field_edit_permissions` turned out to be (ADR-016) — a policy/log concern, not per-row relational data.

### ADR-029 — `attendx_sessions` and `announcements` re-point to the group, not the person
**Status:** Decided

Both tables currently key advisor-group operations off `faculty_advisor_id` (a *teacher*). If one teacher is ever `faculty_advisor_id` for more than one group (plausible in a smaller department), that column becomes ambiguous. Both are retargeted to the group directly:

```
ALTER TABLE attendx_sessions
  DROP COLUMN faculty_advisor_id,
  ADD COLUMN faculty_advisor_group_id UUID NULL
    REFERENCES faculty_advisor_groups(id) ON DELETE SET NULL;
-- chk_session_mode updated to reference faculty_advisor_group_id instead of faculty_advisor_id

ALTER TABLE announcements
  DROP COLUMN faculty_advisor_id,
  ADD COLUMN faculty_advisor_group_id UUID NULL
    REFERENCES faculty_advisor_groups(id) ON DELETE SET NULL;
-- chk_announcement_advisory_scope updated to match
```
Recipient resolution for an `advisory_group` announcement becomes `SELECT user_id FROM students WHERE faculty_advisor_group_id = :group_id` instead of joining through `faculty_advisories`. This also means an advisor leading two groups sends two separate announcements — one per group — which is correct given §B's room allocation is also per-group, not per-advisor.

*Note: this revises `announcements.faculty_advisor_id` from ADR-021, which is only 4 days old as of this session.*

### ADR-030 — Legacy `faculty_advisories`/`student_mentors` data: archive, don't force into `event_volunteers`
**Status:** Decided

The original proposal was to move historic `student_mentors` rows into `event_volunteers`. Rejected: `event_volunteers.event_id` is `NOT NULL` and a mentor's role isn't tied to one event — forcing it in would mean inventing a placeholder event per academic year, which misrepresents the data. Instead: rename the two dropped tables to `faculty_advisories_archive` / `student_mentors_archive` (kept, frozen, not referenced by the app) — the same "deprecate, don't drop" treatment already used for `questions.answer`/`answered_by`/`answered_at` (ADR-018).

---

## B. Event Room Allocation

### ADR-031 — Dedicated table, not a generic polymorphic one
**Status:** Decided

```
faculty_advisor_group_rooms
  id                      UUID          PK, gen_uuidv7()
  faculty_advisor_group_id UUID          NOT NULL, FK→faculty_advisor_groups(id) CASCADE
  event_id                 UUID          NOT NULL, FK→events(id) CASCADE
  room_node_id              UUID          NOT NULL, FK→campus_floor_nodes(id) RESTRICT
  allocated_by               UUID          NOT NULL, FK→users(id) RESTRICT
  allocated_at                TIMESTAMPTZ   NOT NULL DEFAULT NOW()
  notes                        TEXT          NULL

UNIQUE (faculty_advisor_group_id, event_id)
```

The proposed generic `dynamic_group_room_allocation` (polymorphic group-type + entity-type columns) is rejected for now — it trades away real FKs for a discriminator column, and this schema has explicitly walked away from that kind of speculative generality before (ADR-017: `event_schedules`/`event_instances` dropped for solving a problem that didn't exist yet, with the note *"reintroduce a dedicated recurrence table at that time — don't speculatively rebuild it now"*). If a second kind of group (e.g. club event seating) needs the same mechanic later, generalize then, informed by two real cases instead of one imagined one.

---

## C. Teacher Role Model

### ADR-032 — Sub-roles stay as booleans on `teachers`; no RBAC roles table
**Status:** Decided

`is_faculty_incharge`, `is_faculty_advisor`, `is_hod` already follow the pattern set by ADR-013 (context tables are the source of truth; booleans are a denormalized fast-read cache for the app, not authorization on their own). `is_advisor_head` joins them the same way:

```
ALTER TABLE teachers ADD COLUMN is_advisor_head BOOLEAN NOT NULL DEFAULT FALSE;
```
Set `TRUE` whenever a teacher is referenced as `advisor_head_id` in any active `faculty_advisor_groups` row; cleared when they no longer are. Real authorization for any privileged action still checks the underlying context table (`faculty_advisor_groups`, `cms_permissions`, etc.), never the boolean alone — the boolean only decides what the dashboard *shows*. A dedicated roles/permissions table isn't justified for four toggles; add one only if a fifth or sixth sub-role, or genuinely dynamic per-teacher permissions, materializes.

**Dashboard implication:** the app reads these four booleans (+ `staff_role` for staff accounts) once per session and renders nav sections accordingly — no extra query needed beyond the existing `teachers` row fetch.

---

## D. General Schema Changes

### ADR-033 — `teachers.employee_id` dropped
**Status:** Decided
```
ALTER TABLE teachers DROP COLUMN employee_id;
DROP INDEX idx_teachers_employee;
```

### ADR-034 — `users.email` added
**Status:** Decided
```
ALTER TABLE users ADD COLUMN email VARCHAR(320) NULL;
CREATE UNIQUE INDEX idx_users_email ON users(email) WHERE email IS NOT NULL;
```
Contact/notification field only — does not change ADR-001 (username/SIC remains the auth identifier). The partial-unique index was already reserved for this in the v4.2 Index Reference (§4, "if email added later").

### ADR-035 — `programs` table rebuild (initial pass)
**Status:** Superseded — the `UNIQUE(program_code, program_type)` fix below is superseded by ADR-043 (§G); the `dept_code` ENUM recreation this originally proposed is superseded by ADR-044 (§H), which drops `dept_code` entirely instead of recreating it.

~~`ALTER TABLE programs ADD CONSTRAINT uq_programs_code_type UNIQUE (program_code, program_type);`~~ — see ADR-043.
~~`dept_code` ENUM recreated via the drop/recreate recipe from §8~~ — see ADR-044.

### ADR-036 — `events.mode` added
**Status:** Decided
```
CREATE TYPE event_mode AS ENUM ('online', 'offline');
ALTER TABLE events ADD COLUMN mode event_mode NOT NULL DEFAULT 'offline';
```
No `hybrid` value — confirmed strictly online/offline. No `meeting_url` column either — online events are rare (once or twice), so a dedicated column isn't worth it; see ADR-049 (§I) for what replaced it.

### ADR-037 — `ai_query_log` activated
**Status:** Decided
Move from §3.11 Deferred to §3.10 Active. No schema change — it was already fully designed (SELECT-only validation, `password_hash`/`refresh_tokens`/`password_reset_tokens` excluded, admin/faculty only) for exactly the attendance/quiz/QnA analytics use case described.

### ADR-038 — `clubs.program_id` dropped
**Status:** Decided
```
ALTER TABLE clubs DROP COLUMN program_id;
DROP INDEX idx_clubs_prog;
```
All clubs are now dept-agnostic.

---

## E. App Features (non-DB-structural, but with DB support)

### ADR-039 — Campus node info panel (covers bus info)
**Status:** Decided
```
ALTER TABLE campus_nodes ADD COLUMN description TEXT NULL;
```
General "tap a node to see its info" field — covers bus stops and any other facility/landmark, not a bus-specific special case. `node_type` already has `facility`/`landmark` to classify these nodes.

### ADR-040 — Anti-Ragging Cell reporting gets its own table
**Status:** Decided (structure) — **flagged for institute/policy review**
```
antiragging_reports
  id              UUID          PK, gen_uuidv7()
  reporter_id      UUID          NULL, FK→users(id) SET NULL   -- NULL when is_anonymous=TRUE
  is_anonymous      BOOLEAN       NOT NULL DEFAULT FALSE
  content            TEXT          NOT NULL
  status              TEXT          NOT NULL DEFAULT 'submitted'  CHECK (status IN ('submitted','under_review','resolved','escalated'))
  handled_by            UUID          NULL, FK→users(id) SET NULL
  resolved_at            TIMESTAMPTZ   NULL
  created_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW()
```
Column-level privilege: `REVOKE SELECT ON antiragging_reports FROM app_role`, `GRANT SELECT` restricted to `staff_role = 'admin'` at the application layer (see ADR-048, §H — no dedicated committee role for now) — same DB-level lockdown pattern already used for `questions.student_id` and `quiz_questions.correct_option_id`. Deliberately **not** folded into `app_feedback` — that table's categories are triaged by general admin staff, which is the wrong visibility model for this. This mechanism has real regulatory weight (UGC anti-ragging regulations require a functioning, confidential reporting channel), so the schema should be finalized alongside whoever owns the institute's actual committee process, not decided on technical grounds alone.

---

## F. Password Management

### ADR-041 — Self-service password change
**Status:** Decided — confirms existing design, no schema change
`PATCH /users/me/password` — stateless, no token table. The caller's JWT is the identity proof; the backend re-verifies the submitted current password against `users.password_hash` (Argon2id) and overwrites it if it matches. This was already anticipated in schema v4.2 §3.1's note on `password_reset_tokens`.

### ADR-042 — Admin/developer password reset
**Status:** Decided
`PATCH /admin/users/:id/reset-password`, gated to `staff_role IN ('admin','developer')`. No schema change required for the reset itself. See ADR-047 (§H) for the resolved logging/must-change-password question.

---

## G. Programs Table Correction (same session, follow-up)

The Degree / Branch / Program / Program_Type / Duration table (sheet rows 18–33) is not a naming aid for the main data table — it's the institute's actual recommended replacement column set for `programs`, confirmed in full (all 15 rows).

### ADR-043 — `programs` rebuilt around `degree` + `branch`, supersedes ADR-035
**Status:** Decided

`program_code` (a single flat code, ambiguous across degree levels) is replaced by two columns matching the institute's own model: `degree` (B.Tech / M.Tech / M.Sc / MCA / IMCA) and `branch` (CSE / ECE / EEE / EIE / ELV / DATA SCIENCE / MOLECULAR MEDICINE / DHMS / VLSI / EEIIoT / MCA / IMCA). This fixes the collision more precisely than ADR-035 did: `program_type` only has 3 buckets (ug/pg/phd), so two different PG-level degrees sharing a branch could still collide under `UNIQUE(program_code, program_type)`; keying on `(degree, branch)` directly can't, because `degree` is the finer-grained axis in the institute's actual data model, not a stand-in for it.

```sql
CREATE TYPE degree_level AS ENUM ('B.Tech', 'M.Tech', 'M.Sc', 'MCA', 'IMCA');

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

-- program_type becomes derived, not independently entered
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
```

Rebuilt table (everything else unchanged from v4.2):
```
programs
  id             UUID          PK, gen_uuidv7()
  degree         degree_level  NOT NULL                                    -- new
  branch         VARCHAR(50)   NOT NULL                                    -- new, replaces program_code
  program_name   VARCHAR(200)  NOT NULL                                    -- unchanged, institute-supplied directly
  program_type   program_type  NOT NULL GENERATED ALWAYS AS (...) STORED   -- now derived from degree
  duration_years SMALLINT      NOT NULL DEFAULT 4
  parent_id      UUID          NULL, FK→programs(id) SET NULL
  hod_id         UUID          NULL, FK→teachers(user_id) SET NULL
  description    TEXT          NULL
  is_active      BOOLEAN       NOT NULL DEFAULT TRUE
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW()

UNIQUE (degree, branch)
```

Notes:
- `branch` stays `VARCHAR`, deliberately not an ENUM — unlike `degree` (a small, stable set), the specialization list is what actually grows year to year, and an ENUM would mean a recreation every time one is added.
- `program_name` is no longer a derived/guessed value — the institute's table supplies it directly for all 15 programs, closing the "blank, needs deriving" item from ADR-035.
- `dept_code` is dropped entirely — see ADR-044 (§H).
- One quirk in the institute's own data, not a bug: for `MCA` and `IMCA`, degree, branch, and program_name are all the same string — there's no sub-branch under either, so this is expected.

---

## H. Follow-up Answers (same session, round 3)

### ADR-044 — `dept_code` dropped from `programs`
**Status:** Decided — supersedes the `dept_code` portion of ADR-035

Nothing else in the schema references `dept_code` — no FK, no other table's logic depends on it. `hod_id` already sits directly on individual programs rather than on any department-level entity, so `dept_code` was never anchoring a real administrative relationship — it was a display tag, not a functioning grouping. Dropping it:
```sql
ALTER TABLE programs DROP COLUMN dept_code;
DROP TYPE dept_code;
```
This also closes out all three `dept_code`-confirmation items sitting in ADR-043's open list (`M.Tech ECE` / `M.Tech EEE` inferred, `M.Sc EEIIoT` unknown) — there's nothing left to confirm.

If a real "Schools/Departments" concept shows up later — its own HOD, its own budget, its own faculty roster — build a proper `departments` table then (own `id`, `name`, `hod_id`, with `programs.department_id` pointing at it), the same "build it properly once the need is real" call already made for `event_schedules` (ADR-017) and `student_field_edit_permissions` (ADR-016). A bare enum tag with nothing hanging off it isn't that need yet.

### ADR-045 — One `faculty_advisor_groups` row per teacher per year, confirmed
**Status:** Decided

A teacher can be `faculty_advisor_id` for different groups across different years, but never two groups in the same year:
```sql
ALTER TABLE faculty_advisor_groups
  ADD CONSTRAINT uq_fa_groups_advisor_year UNIQUE (faculty_advisor_id, academic_year);
```
(Turns the plain index from ADR-026 into an actual constraint.) This also confirms ADR-029 was the right call: because the same teacher can legitimately map to different groups in different years, keying `attendx_sessions`/`announcements` on the specific `faculty_advisor_group_id` — not on `faculty_advisor_id` — is what keeps "which group is this?" unambiguous outside the current year.

### ADR-046 — `events.mode`: no `hybrid`
**Status:** Decided
`event_mode` stays `('online', 'offline')` exactly as built in ADR-036 — no schema change needed. `meeting_url` remains open, see Open Items.

### ADR-047 — Password reset: logging yes, forced reset no
**Status:** Decided — resolves ADR-042's open items
- `must_change_password` flag: **not built** — not needed for now.
- Logging every admin-initiated reset to `role_change_audit` (`change_type='password_reset_by_admin'`, `target_user_id`, `changed_by`): **confirmed**.

### ADR-048 — Anti-Ragging Cell: `admin` holds it for now
**Status:** Decided — resolves ADR-040's open item

No dedicated `anti_ragging_committee_role` for now — restrict `antiragging_reports` visibility to `staff_role = 'admin'` at the application layer, with `REVOKE SELECT ... FROM app_role` still in place at the DB level so the general API connection can't read it regardless of who's asking. If the institute delegates to a specific non-admin committee later, that's a role/grant extension on top of this, not a schema change.

---

## I. Follow-up Answers (same session, round 4)

### ADR-049 — `events.meeting_url`: not needed, reuse `description`
**Status:** Decided — closes the last open item from round 3

Online events are rare (once or twice a year), so a dedicated column isn't worth it. The join link for those goes in the existing `events.description` field instead. No schema change.

### ADR-050 — Anti-Ragging Cell info page: CMS content, not a table
**Status:** Decided

The reporting *form* (`antiragging_reports`, ADR-040) is operational data with real relational needs — FK to `users`, a status workflow, restricted visibility — that stays in Postgres. The informational *page* (what ragging is, students' rights, how the Cell works, contact details) is editorial content with no relational structure to it, same category as any other static/semi-static page — exactly what Strapi CMS + `cms_permissions` already exist for. No new table, no reuse of `app_feedback` either. If the Cell has a physical office, that can additionally get a `campus_nodes` row with its own `description` (ADR-039) so the location itself is tappable — additive, not required for the info page itself.

### ADR-051 — AttendX: bulk event-wide sessions vs. per-group sessions within one shared event
**Status:** Decided

Two of the three attendance patterns described are already fully supported, no change needed:
- **Bulk, one QR for the whole event** (30 groups in the Auditorium, 12 in LT1, 13 in LT2, everyone scans the same session) is exactly today's `mode = 'event'` case. Slicing results afterward doesn't need new columns: `attendance.student_id → students.faculty_advisor_group_id` gives the group breakdown, and joining that against `faculty_advisor_group_rooms` (ADR-031: `event_id` + `faculty_advisor_group_id` → `room_node_id`) gives the room breakdown. Both already join cleanly today.
- **Different rooms later the same day** (a closing session in a different location per group) is modeled as its own `events` row (e.g. "Induction Day 1 — Closing"), with its own `faculty_advisor_group_rooms` entries. No new structure — it's just a second event.

What's missing is the third pattern: **each Faculty Advisor running their own group's attendance within one shared event** (the Exam Hall case — one room, but attendance taken group by group, not one bulk scan). Today, `chk_session_mode` forces `faculty_advisor_group_id` to be unset whenever `event_id` is set, so a session is event-wide *or* group-scoped, never both. That's the gap:
```sql
-- chk_session_mode relaxed: event mode may optionally carry a group scope
CHECK (
  (mode = 'class' AND event_id IS NULL AND session_slot IS NOT NULL AND faculty_advisor_group_id IS NOT NULL)
  OR
  (mode = 'event' AND event_id IS NOT NULL AND session_slot IS NULL)
  -- faculty_advisor_group_id is now optional under 'event' mode:
  --   NULL      → one bulk session, whole event
  --   NOT NULL  → this group's own session, scoped to this event
)
```
Each Faculty Advisor (or their student mentor) creates their own `attendx_sessions` row for the shared event, scoped to their own `faculty_advisor_group_id` — its own session/QR, same `event_id`. Reporting rolls up the same way either path, from the same `attendance` table.

### ADR-052 — Live Quiz & QnA: group-wise reporting only, no per-group parallel sessions
**Status:** Decided — resolves the round 4 open item

Neither gets the AttendX-style `event_id` + `faculty_advisor_group_id` scoping from ADR-051. Quiz stays one shared live session per event; QnA stays one shared board. Group-wise breakdowns for both are already free the same way attendance analysis is — results join through `students.faculty_advisor_group_id` to slice by group. No schema change for either.

---

## J. Cleanup (same session, round 6)

### ADR-053 — `programs.parent_id` dropped
**Status:** Decided

Self-reference for a program hierarchy — never used in practice (blank on every real program row across all 15 programs). Dropped along with the machinery that only existed to support it:
```sql
DROP TRIGGER trg_programs_no_cycle ON programs;
ALTER TABLE programs DROP COLUMN parent_id;
-- idx_programs_parent dropped with the column
```

### ADR-054 — `events.location_id` renamed to `primary_location_id`
**Status:** Decided

Same FK target (`campus_nodes(id)`), same behavior — a plain rename:
```sql
ALTER TABLE events RENAME COLUMN location_id TO primary_location_id;
```
"Primary" anticipates a possible future secondary/overflow-location column (e.g. an event split across two rooms) without needing another rename later — no such column exists yet, this is naming headroom only.

---

## Open Items — pending institute/team confirmation

*(none open right now)*

**Resolved this session (round 6):** `programs.parent_id` dropped, unused (ADR-053). `events.location_id` renamed to `primary_location_id` (ADR-054).

**Resolved this session (round 5):** Live Quiz and QnA confirmed as group-wise *reporting* only — no per-group parallel-session scoping needed, no schema change (ADR-052).

**Resolved this session (round 2):** `DHSM` (main sheet, row 12) was the typo — the institute's Degree/Branch/Program table spells it `DHMS` consistently, treated as correct. All 15 programs in that table (including `M.Tech ECE`, `M.Tech EEE`, `M.Sc EEIIoT`) are confirmed real, not a partial fill. `program_name` no longer needs deriving — the institute supplied it directly.

**Resolved this session (round 3):** `dept_code` dropped entirely (ADR-044) — no enum list to confirm, no per-row guesses needed. One-FA-group-per-teacher-per-year confirmed and now a real constraint (ADR-045). `events.mode` confirmed online/offline only, no hybrid (ADR-046). `must_change_password` dropped, admin-reset logging confirmed (ADR-047). Anti-Ragging Cell access sits with `admin` for now, extensible later (ADR-048).

**Resolved this session (round 4):** `events.meeting_url` dropped in favor of reusing `description` (ADR-049). Anti-Ragging info page confirmed as CMS content, no new table (ADR-050). AttendX bulk/event-wide and later-different-room scenarios confirmed already supported; per-group-within-shared-event needs the `chk_session_mode` relaxation in ADR-051.
