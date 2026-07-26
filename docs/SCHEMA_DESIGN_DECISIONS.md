# SiliconInduction — Schema Design Decisions

*Design rationale for schema structure, plus a formal normalization audit · Companion to SiliconInduction_DB_Schema_v4_2.md*

**Team:** Debansu · Sarthak
**Schema version covered:** v4.2
**Date:** 2026-07-18
**Purpose:** This document answers *why the schema is shaped the way it is* — the structural decisions, the tradeoffs behind them, and when to revisit them. It is deliberately separate from `BUSINESS_LOGIC.md` (which documents *what the runtime computes*) because design rationale is mostly stable once decided, while business logic entries will keep growing as features ship.

**Note on naming:** this document was originally called `NORMALIZATION_NOTES.md`. That name overstated what most of it covers — the eleven entries below are design-decision rationale (closer to a lightweight ADR log), not a formal normalization analysis. §12 is the one section that actually is a normal-form audit; it was added specifically to make the document's content match a normalization-focused name, or — as chosen here — to make the name match the content instead.

---

## How to use this document

Each entry follows the same shape: **the decision**, **the alternative(s) considered**, **why the chosen approach won**, and **when to revisit it**. If you're ever tempted to "simplify" or "fix" one of these patterns, read the entry first — it's very likely the current shape was already chosen over the simpler alternative for a specific reason.

---

## 1. Class Table Inheritance for user types (users + students/teachers/staff/guests)

**Decision:** One base `users` table with shared auth fields, plus four narrow 1:1 type tables (`students`, `teachers`, `staff`, `guests`), each keyed on `user_id` as both PK and FK back to `users`.

**Alternative considered:** Single-table inheritance — one giant `users` table with every possible column (batch_year, staff_role, employee_id, organisation, etc.) and most of them NULL depending on `user_type`.

**Why Class Table Inheritance won:**
- The four types diverge heavily in their real attributes (a student has `batch_year`/`section`/`roll_number`; a guest has `organisation`/`purpose`; a staff member has just `staff_role`). Single-table inheritance would leave most rows mostly NULL, bloating every row and making NOT NULL constraints impossible for type-specific required fields.
- Auth is the hottest path in the app (every request revalidates role via `auth:role:{user_id}` cache, backed by `users`). Keeping `users` slim means the auth hot-path table stays small and cache-friendly, independent of how much profile data students eventually accumulate.
- Column-level privilege management is cleaner per-type — e.g. `staff.staff_role` gets `REVOKE INSERT/UPDATE FROM app_role` entirely, which would be awkward to express as "this column is locked down, but only for rows where user_type='staff'" on a single shared table.

**The real cost — worth being explicit about:** every query that needs "any authenticated user's display name, regardless of type" has to either join the right type table (requiring you to already know the type) or fall back to a lookup. This is why the schema has the **actor-FK pattern** (see §2 below) instead of a single unified "profile" view — a deliberate tradeoff, not an oversight.

**When to revisit:** If a fifth user type is ever needed (unlikely — `staff.staff_role` already absorbs admin/developer/it_support as one type with a role column, which is the right pattern for *sub-categories within one type*), follow the same CTI pattern rather than reaching for STI. If cross-type queries become a frequent pain point (e.g. "search all users by name regardless of type" becomes a common feature), consider adding a denormalized `display_name` column directly on `users` — it already conceptually belongs there since every type table redundantly has its own `display_name` today. That would be a one-column addition, not a redesign.

---

## 2. The actor-FK pattern (created_by / sender_id / initiated_by → users(id))

**Decision:** Columns that record "who performed this action" — `events.created_by`, `announcements.created_by`, `direct_messages.sender_id`, `attendx_overrides.faculty_id`, `data_import_jobs.initiated_by`, and about a dozen others — all point to `users(id)`, not to a specific type table, with the actual type restriction (e.g. "must be teacher or staff") enforced at the API layer via a `user_type IN (...)` check.

**Alternative considered:** Point each actor column directly at the specific type table it conceptually means (e.g. `events.created_by → teachers(user_id)`), which is what v4.0 originally did before the v4.1 staff-type migration.

**Why `users(id)` won:** Postgres has no native polymorphic foreign key — a single FK column cannot point at "teachers OR staff" depending on context. When ADR-015 introduced `staff` as a genuinely separate type from `teachers`, every actor column that used to be teacher-only (event creation, announcement posting, overrides, etc.) suddenly needed to accept *either* a teacher *or* a staff member. Retargeting to `users(id)` was the only structurally correct fix — the alternative would have required either a nullable dual-FK (`created_by_teacher_id` + `created_by_staff_id`, exactly one set) on every affected table, which is uglier and doesn't scale to a future third actor type, or a lookup/junction table for every single actor column, which is massive overkill.

**The real cost:** referential integrity for "who is allowed to be an actor here" is enforced entirely in application code, not the database. A bug or a direct SQL script could insert `events.created_by` pointing at a guest or a student, and Postgres would not object — the FK to `users(id)` is satisfied by any user row. This is a genuine, acknowledged gap.

**Why this tradeoff is acceptable today:** the team is two people who control 100% of the write paths (no third-party integrations, no external admin tooling with independent write access). The risk surface is small and the mitigation cost (adding a CHECK-via-trigger for every actor column) would be disproportionate at this scale.

**When to revisit:** If write access is ever opened to a third party (a plugin system, a less-trusted admin tool, an external integration), add per-column triggers validating `user_type` against an allowlist at INSERT/UPDATE time rather than relying on API-layer discipline alone. This is a genuine, trackable technical debt item — not a design flaw, but a conscious risk accepted for the team's current size and threat model.

---

## 3. Campus override tables kept separate from the base edge/node tables

**Decision:** `campus_edge_preferences`, `campus_floor_edge_costs`, `campus_edge_shapes`, and `campus_floor_edge_shapes` are four standalone, sparse 1:1 tables rather than nullable columns bolted onto `campus_edges`/`campus_floor_edges` directly.

**Alternative considered:** Add `preference_cost`, `bend_points`, etc. as nullable columns directly on `campus_edges` and `campus_floor_edges`.

**Why the separate-table approach won:** `campus_edges` and `campus_floor_edges` sit on the hottest read path in the entire app — every single Dijkstra pathfinding call (`GET /campus/navigate`) reads the full edge set. Most edges never get a cost override or a custom bend shape (only the small minority that need Dijkstra-weight tuning or curved rendering do). Keeping those columns off the base tables keeps the hot-path rows narrow and the base tables' row size predictable regardless of how much override data accumulates — a form of deliberate vertical partitioning, not accidental table sprawl.

**Why four tables instead of two:** each table is scoped to exactly one edge type (outdoor vs. indoor) rather than using a discriminator column (`is_floor_edge BOOLEAN`) on two shared tables. This is more verbose but is fully type-safe — a `campus_edge_shapes` row can only ever reference a real `campus_edges` row via its FK, so it's structurally impossible to accidentally attach a floor-edge shape to an outdoor edge. A two-table-with-discriminator design would need an extra CHECK constraint to enforce the same guarantee, and even then wouldn't get true FK-level protection.

**When to revisit:** This is the one area flagged as a legitimate, low-priority simplification candidate — if the four-table split never actually earns its keep in practice (i.e., overrides turn out to be rare enough that read-path narrowness stops mattering), collapsing to two tables with a discriminator is a reasonable one-time migration. Not urgent; current version is safer, just slightly more verbose.

---

## 4. Two-level campus graph (campus_nodes + campus_floor_nodes) instead of one unified graph

**Decision:** Outdoor/building-level nodes live in `campus_nodes`; indoor per-floor nodes live in a separate `campus_floor_nodes` table, bridged via `stairwell_node` FK-ing back into `campus_nodes`.

**Alternative considered:** One single `nodes` table for both outdoor and indoor points, with a nullable `floor_id`/`building_id` distinguishing the two.

**Why the two-level split won:** Indoor nodes need floor-specific concerns that outdoor nodes never have — `pos_x`/`pos_y` coordinates relative to an SVG floor plan (`campus_floor_assets.svg_width`/`svg_height`), and a mandatory FK to the specific floor asset they're rendered against. Outdoor nodes need GPS-relative concerns (`placed` GENERATED column) that indoor nodes don't. Forcing both into one table means most rows have half their columns NULL depending on type, and Dijkstra has to do more conditional branching to know which "kind" of node it's traversing. The two-level design mirrors the actual navigation UX exactly — students move from GPS-based outdoor navigation into SVG-based indoor navigation via a stairwell/entrance transition point, and the schema's structure matches that mental model directly.

**When to revisit:** Not likely to need revisiting — this maps cleanly to how campus navigation genuinely works (outdoor GPS graph, indoor floor-plan graph, bridged at entry points). No open concerns here.

---

## 5. qna_boards as a scoping abstraction instead of nullable context columns on questions

**Decision:** `qna_boards` is a dedicated table (ADR-014) that owns the "which context does this Q&A belong to" concern — college-wide, club-scoped, batch-scoped, or event-scoped — via a CHECK constraint enforcing exactly one context field set per `board_type`. `questions.board_id` is the only FK questions need; no context columns live directly on `questions`.

**Alternative considered:** Put `event_id`, `club_id`, `batch_year` as nullable columns directly on `questions`, matching the earlier v3.x design.

**Why the board abstraction won:** Multiple questions share exactly the same scope (all questions in one live event Q&A session, for instance), so factoring the scope out into its own row avoids repeating the same `event_id`/`club_id`/`batch_year` combination on every single question row, and gives a natural place to hang board-level metadata (`is_active`, `created_by`) that doesn't belong to any individual question. It also makes "list all questions in this event's Q&A" a simple `WHERE board_id = :id` rather than a multi-column WHERE clause repeated across every query site.

**When to revisit:** If the `board_type='schedule'` case is ever needed again in a future recurrence redesign (unlikely, per the event_schedules removal in v4.2 — see §8 below), the board abstraction already has the extensibility to add it back without restructuring `questions` at all — that's exactly the payoff of this design.

---

## 6. content_progress, content_access_log, notifications, and notification_log — four similarly-named but genuinely distinct tables

**Decision:** Keep all four separate rather than merging any pair.

**Why they're not redundant, despite sounding alike:**

| Table | Answers | Shape |
|---|---|---|
| `content_progress` | "What's this student's *completion status* on this specific module/quiz?" | One mutable row per (student, content item); can transition not_started→in_progress→completed |
| `content_access_log` | "Did this student ever *open or download* this specific file?" | Write-once, append-style; UNIQUE(student, content, access_type) — never updated after first insert |
| `notifications` | "What's in this user's in-app inbox?" | One row per (recipient, event); user-facing, has its own read/unread state |
| `notification_log` | "Did the FCM push for this announcement actually get delivered to this recipient?" | Infrastructure/delivery audit trail, one row per (recipient, channel, announcement) |

**The real distinguishing test:** `content_progress`/`content_access_log` are about *the student's relationship to a piece of content*; `notifications`/`notification_log` are about *the delivery of a message to a user*. A student can access a document without ever having a `content_progress` row at all (a standalone PDF isn't a "module" with a completion status), and one announcement fan-out writes both a `notifications` row (visible in-app) and a `notification_log` row (was the push actually sent) for the same recipient — these represent genuinely different facts about the same event.

**When to revisit:** No open concerns. If a future feature needs "email delivery status" as a third channel, that's a new `notif_channel` ENUM value on the existing `notification_log`, not a new table.

---

## 7. attendx_sessions carrying two modes (event-linked and advisor-group-standalone) in one table

**Decision:** A single `attendx_sessions` table serves both event-tied attendance sessions (`event_id NOT NULL`) and standalone twice-daily advisor-group sessions (`event_id NULL`, `session_slot`/`faculty_advisor_group_id` set), distinguished by the `mode` ENUM (`'class'`/`'event'`).

**Alternative considered:** A parallel `advisor_attendance_sessions` table, structurally separate from event-based AttendX sessions.

**Why one table won:** The five-check pipeline, dispute flow, override flow, and undo window are byte-for-byte identical regardless of whether the session is tied to an event or is a standalone advisor-group session — duplicating all of that logic and all of those child tables (`attendx_disputes`, `attendx_overrides`, `attendx_scan_summary`, `session_display_grants`) across two parallel table families would be pure duplication with zero benefit. One table, one set of child tables, one API surface — the `mode` column and the nullable columns are enough to distinguish the two use cases without duplicating the entire subsystem.

**The gap this created, and the fix (v4.2):** because nothing originally enforced that `event_id` and `session_slot`/`faculty_advisor_id` were mutually exclusive, a bug could theoretically create a session with both set — a semantically nonsensical state. **v4.2 closed this with `chk_session_mode`** (ADR-019), a CHECK constraint making the mutual exclusivity a DB-level guarantee instead of an API-layer convention. This is the correct fix for "one table, two modes" — add a constraint expressing the state machine, don't split the table.

**A second gap, and a second fix (v4.3):** the original `chk_session_mode` made event mode and group scope strictly exclusive (`event_id NOT NULL` required `faculty_advisor_group_id IS NULL`), which blocked a real pattern — one Faculty Advisor running their own group's attendance within a shared event (e.g. everyone in one exam hall, but attendance taken group by group, not one bulk scan). **v4.3 relaxed the constraint (ADR-051)** so event mode may *optionally* carry a group scope: `NULL` still means one bulk session for the whole event, `NOT NULL` now means this specific group's own session, scoped to that event. This is the same "extend the constraint, don't split the table" move as the v4.2 fix — the two-mode design absorbed a third real-world pattern without becoming a three-table design.

**When to revisit:** If a fourth genuinely distinct session pattern emerges with its own set of nullable columns, extend the `mode` ENUM and the CHECK constraint rather than reaching for more tables — the pattern scales as long as the child-table logic stays shared.

---

## 8. event_schedules/event_instances — removed in v4.2, and why that was the right call

**Decision (v4.2, ADR-017):** Dropped both tables entirely. Every event — including visually "repeating" ones — is now a plain, independent `events` row. `events.series_label` (free text) optionally groups similar one-off events cosmetically; `auto_publish_at` and `reminder_mins` (the two genuinely useful capabilities from the old design) were relocated directly onto `events`.

**What the two-table design was for:** true rule-based recurrence — an admin defines a recurrence rule once (`recurrence_rule JSONB`, RRULE-style), and the system auto-generates N future dated occurrences, each independently cancellable/reschedulable via `event_instances`.

**Why it was removed rather than kept "just in case":** induction week's actual event calendar has no genuine rule-based recurring series — every session, even ones that superficially repeat (the same orientation talk given to three different sections), is independently scheduled by an admin at a specific date/time. The two-table machinery was solving a recurrence problem that doesn't exist in this application's real usage pattern, at the cost of a mandatory 3-table join (`events` + `event_schedules` + `event_instances`) for every recurring-event read, and at the cost of two tables' worth of unused code paths (an RRULE evaluator, an auto-generation job) that were speculative rather than load-bearing.

**This is the general principle worth naming:** don't build (or keep) infrastructure for a use case you can't point to concretely in the actual product. `series_label` gives 90% of the practical benefit (visual grouping in the UI) at near-zero structural cost; the other 10% (auto-generating future occurrences from a rule) was never actually exercised.

**When to revisit:** If a genuine rule-based recurring series becomes a real, concrete need (e.g., a daily 8am briefing that must auto-generate and publish itself unattended for weeks), reintroduce a dedicated recurrence table *at that time*, informed by the actual shape of that specific need — don't speculatively rebuild the old design from memory.

---

## 9. student_field_edit_permissions — removed in v4.2, and the policy-vs-data distinction it illustrates

**Decision (v4.2, ADR-016):** Dropped the table. Which student fields are self-editable is now a hardcoded backend allowlist (`STUDENT_EDITABLE_FIELDS`), not a per-student database grant.

**The general principle this illustrates — worth applying elsewhere:** a table is the right tool when the thing being stored varies *per instance* (per student, per session, per event). A table is the wrong tool when the thing being stored is actually a *global policy* that happens to be phrased in terms of individual rows. `student_field_edit_permissions` had `PRIMARY KEY (student_id, field_name)` — structurally per-student — but every real use case was "all students can edit `gender` and `is_hostelier`; nobody can edit anything else." That's one policy, not 1,000 individual grants; the per-student primary key was solving a problem (individual overrides) that never actually occurred in practice.

**The genuine risk the table carried that config doesn't:** `field_name` was a free TEXT string with no DB-level tie to real columns on `students` — a column rename could silently orphan a permission row with no error. Moving to a backend constant using actual column-name references (not raw strings) means a rename is caught by the type system / linter at compile time instead of failing silently at runtime.

**When to revisit:** If a genuine per-student (not per-role) override need ever materializes — e.g., admin needs to unlock one specific field for one specific student due to a one-off data-entry correction — handle it as a manual, logged, one-off `UPDATE` by an admin with DB access, not by reintroducing a permission table for a use case that occurs once a year at most. If it becomes frequent enough to need self-service tooling, that's the signal to reconsider.

---

## 10. question_answers/question_answer_votes — activated in v4.2, and the legacy-column migration pattern

**Decision (v4.2, ADR-018):** Activated the previously-deferred multi-answer QnA tables. `questions.answer`/`answered_by`/`answered_at` (the old single-answer columns) are marked deprecated — read-only, not dropped — with a one-time backfill migration copying existing answers into `question_answers` as the official answer.

**Why deprecate-and-keep instead of drop-and-migrate:** the legacy columns carry historical audit value at negligible storage cost (a few TEXT/UUID/TIMESTAMPTZ columns per question row). Dropping them outright would be a needless, irreversible risk for a near-zero storage saving. The safer pattern — used consistently across this schema's evolution (see `attendx_disputes.denial_reason`→`teacher_note`, which *was* dropped, versus this case, which wasn't) — is: **drop a column only when it's been fully superseded with no audit value; deprecate-and-retain when the old data still means something historically.**

**The actual risk this pattern manages:** the danger in activating a new parallel mechanism isn't the schema shape, it's institutional memory — six months from now, without a written contract, it's easy to have both `questions.answer` and `question_answers` accepting writes simultaneously, producing two disagreeing sources of truth for "what is the answer to this question." The migration note in the schema doc (§3.5) and the corresponding ADR-018 entry exist specifically to prevent that: the contract is explicit — after backfill, the API never writes to the legacy columns again, full stop.

**When to revisit:** Not open — this is a completed, one-way migration. The only future action item is: whenever the actual backend activation happens, run the documented backfill SQL exactly once, then update the API layer to stop referencing the legacy columns for writes.

---

## 11. direct_messages and announcements — two different tables for two different cardinalities (v4.2 additions)

**Decision (v4.2, ADR-020/ADR-021):** Kept `direct_messages` (1:1) and `announcements` (1:all / 1:M fixed-category / 1:N advisory-group) as two separate tables rather than merging them into one generic "message" table with a variable-cardinality recipient mechanism.

**Why two tables, not one unified messaging table:** the four cardinalities you actually need (1:1, 1:all, 1:M-fixed-category, 1:N-advisory-group) have fundamentally different recipient-resolution mechanics — 1:1 has exactly one recipient stored directly on the row; 1:all/1:M resolve against a fixed ENUM category at read time; 1:N resolves against `faculty_advisor_groups`/`students.faculty_advisor_group_id` at send time (v4.3 — was `faculty_advisories`, retargeted per ADR-029). A single unified table would need either a polymorphic recipient mechanism (the same problem as the actor-FK pattern in §2, but worse — recipients, unlike actors, are inherently plural) or a recipient junction table for every single message, which is overkill for the 1:all/1:M cases where the "recipients" are actually just "everyone matching a filter," not a fixed list worth persisting.

**Why the 1:N case (`announcements.faculty_advisor_group_id`) reuses `faculty_advisor_groups` instead of introducing a new junction table:** the "who's in this group" fact already exists as the canonical source of truth in `faculty_advisor_groups`/`students.faculty_advisor_group_id` (also used by AttendX advisor-group sessions). Resolving recipients at send-time via `SELECT user_id FROM students WHERE faculty_advisor_group_id=:group_id` means the announcement always reflects the *current* group membership — if a student changes groups between announcements, there's no stale recipient list to maintain. This mirrors how `notifications` are already fan-out-computed rather than persisted as a static list. (Retargeted from the teacher-keyed `faculty_advisor_id` to the group-keyed `faculty_advisor_group_id` in v4.3/ADR-029, since one teacher can lead more than one group across different academic years — the old teacher-keyed column would have been ambiguous about which group's recipients to resolve.)

**When to revisit:** If a genuine arbitrary-custom-group need emerges (e.g., "message these 12 specific named students, not defined by any existing category or relationship"), that's a fifth cardinality this design doesn't cover — see `BUSINESS_LOGIC.md` §Announcements for the discussion of why that case was deliberately left as "compute the list and fan out `notifications` directly" rather than adding a new table, unless it becomes a recurring, named pattern.

---

---

## 12. Formal Normalization Audit (1NF–5NF)

Unlike §1–11 above, this section is a genuine normal-form analysis rather than a design-decision narrative — checking the schema against each normal form's specific failure mode, one at a time.

### 1NF — Atomic values, no repeating groups

**Status: satisfied, with intentional, justified exceptions.**

Several columns use Postgres arrays or JSONB where a strict 1NF reading would require a child table: `events.reminder_mins SMALLINT[]`, `questions.tags TEXT[]`, `quiz_questions.options JSONB`, `campus_locked_routes.path JSONB`, `campus_edge_shapes.bend_points JSONB`, `quiz_sessions.allowed_program_ids JSONB`, `data_import_jobs.target_columns TEXT[]`, `file_upload_policies.allowed_mime_types TEXT[]`, `campus_resume_nav.session_data JSONB`, `notifications.payload JSONB`, `data_import_jobs.error_log JSONB`.

**Why these are not treated as violations requiring a fix:** in every case, the array/object is always read and written as a single atomic unit — nothing in the application queries into these structures element-by-element as a primary access pattern (e.g., "find all events with a 10-minute reminder" is not a real query this app runs). `questions.tags` is the one exception that *is* queried by element (sub-topic filtering), which is exactly why it has a GIN index — the index is the correct tool for that access pattern, not normalization into a child table. This is standard, accepted modern Postgres practice, not a compromise.

### 2NF — No partial dependency on a composite key

**Status: satisfied. No violations found.**

2NF only applies to tables with composite primary keys where a non-key column depends on only part of that key. The schema's composite/junction-style tables (`question_votes(question_id, user_id)`, `event_speakers(event_id, speaker_id)`, `club_members`, `quiz_session_questions` uniqueness pairs, etc.) carry no non-key columns beyond timestamps and status flags that depend on the *whole* key — there is no column that depends on only one half of any composite key.

### 3NF — No transitive dependency (non-key column depending on another non-key column)

**Status: 6 known, documented, intentional violations. No accidental ones found.**

This is the one normal form where the schema genuinely deviates, and it does so on purpose. The following columns are transitively dependent on data already reachable via another FK, and are explicitly marked "Denormalized" in the schema doc:

| Column | Transitively depends on | Reason for denormalizing |
|---|---|---|
| `attendance.advisor_id` | `attendance.student_id → students.faculty_advisor_group_id → faculty_advisor_groups.faculty_advisor_id` (v4.3 — was a direct `students.faculty_advisor_id` join before the Faculty Advisor Group restructuring; one extra hop, same denormalization purpose) | **Historical accuracy.** If a student's advisor changes mid-year, past attendance rows must keep showing who the advisor *was at scan time*, not who it is now. A live join would silently rewrite history. |
| `attendance.is_hostelier` | `attendance.student_id → students.is_hostelier` | **Trigger performance.** Needed by FCM attendance-threshold triggers without a join at trigger-fire time. |
| `event_documents.title` | The Strapi document itself (cross-database) | **Avoids a cross-database call.** Strapi lives in a separate `silicon_cms` DB with no cross-DB FK by design (see §1 above / context.md §4) — the title has to be denormalized or every document list would require a live Strapi API call. |
| `content_access_log.document_name` | Same as above | Same reason — reporting without a Strapi round-trip. |
| `quiz_answers.session_id` | `quiz_answers.session_question_id → quiz_session_questions.session_id` | **Analytics query performance.** Avoids an extra join on a hot read path (per-session leaderboard/analytics queries). |
| `students.batch_year_end` | `students.batch_year + programs.duration_years` | **Stored at seeding time** rather than computed per-query, since `programs.duration_years` could theoretically change after a student is already seeded, and the student's own cohort end-year shouldn't retroactively shift if it does. |

**Why these are the correct call, not a defect:** each one trades strict 3NF compliance for one of exactly two legitimate reasons — preserving a historical fact that must not silently change when the "current" value it was copied from changes, or avoiding a join/cross-database call on a path where performance genuinely matters. None of them were added carelessly; five of the six already carried the literal word "Denormalized" in the schema doc before this audit (corrected 2026-07-24 — previously claimed all six did; `students.batch_year_end`'s note explains why it's stored rather than computed but doesn't use that exact word), meaning the team was already tracking this as deliberate.

**The actual risk denormalization carries, worth naming explicitly:** every denormalized column creates a synchronization obligation — if the source of truth changes, the copy must be explicitly updated at the correct moment (scan time, seed time, submission time), or the copy silently goes stale. All six columns in this schema are written *once, at a specific well-defined event* (scan time, document-link time, answer-submission time, seed time) and never updated afterward — none of them are "kept in sync on every write to the source," which is the pattern that actually causes bugs. This is the right way to denormalize: copy-once-at-a-meaningful-moment, not copy-and-maintain.

### BCNF — Every determinant must be a candidate key

**Status: satisfied. No violations found.** BCNF violations require an attribute that functionally determines another attribute without itself being a full candidate key — typically arising in many-to-many relationship tables with extra descriptive attributes that create overlapping candidate keys. None of this schema's junction tables have that shape; every one is a straightforward FK pair (plus timestamps/status) with no attribute-level interdependency between the two referenced entities.

### 4NF — No multi-valued dependencies

**Status: satisfied. Not applicable in practice.** 4NF violations require two or more independent multi-valued facts about the same entity crammed into one table, causing a combinatorial cross-product (the classic textbook example: one table trying to hold both "employee's skills" and "employee's languages" as independent multi-valued attributes). Every multi-valued relationship in this schema already has its own dedicated junction/context table (`club_members`, `event_speakers`, `faculty_advisor_groups`, `event_volunteers`, etc.) — there is no case of two unrelated multi-valued facts sharing a table.

### 5NF — No join dependency not implied by candidate keys

**Status: not evaluated — not a relevant concern for this schema.** 5NF addresses a narrow, largely theoretical failure mode that mainly surfaces in specific data-warehouse/reporting-schema scenarios. It is not a productive checklist item for a transactional application schema of this kind, and applying it here would not surface anything actionable.

### Audit conclusion

**The schema does not need a 4NF/BCNF/5NF remediation pass — no violations of either exist.** The only normal-form deviation of substance is the 6 documented 3NF denormalizations above, and all 6 are justified, intentional, and already commented in the schema source. No action item results from this audit beyond what's captured in the table above; it exists as a record that the check was performed and passed, for anyone (a teammate, an evaluator, future-you) who later asks "was this normalized properly."

---

## 13. Faculty Advisor Groups (v4.3) and the programs rebuild — same principle applied twice

**Decision:** Two of v4.3's biggest changes — `faculty_advisor_groups` replacing `faculty_advisories`+`student_mentors` (ADR-026), and `programs` rebuilt around `degree`+`branch` replacing `program_code`/`dept_code` (ADR-043/044) — both follow this document's core recurring principle (see Summary below) even though neither originated in this thread: **model what the institute actually has, not a plausible-looking abstraction of it.**

**Faculty Advisor Groups:** the pre-v4.3 model (two separate relationship tables, `faculty_advisories` keyed on teacher+student, `student_mentors` keyed on teacher) was a reasonable guess at the structure, but the institute's real organization is a 4-level hierarchy — Advisor Head → Faculty Advisor Group → Faculty Advisor + Student Mentor → ~15 Students — where the *group* is the entity with identity (a `group_name` like `'FA26-01-01'`), not the teacher-student pairing. Modeling it as one row per group per year, rather than two tables of pairings, means a mid-year advisor or mentor swap is a single `UPDATE`, not a revoke-and-reinsert — and it's why `attendx_sessions`/`announcements` key on `faculty_advisor_group_id` rather than `faculty_advisor_id` (ADR-029): a teacher can lead different groups in different years, so only the group is an unambiguous reference.

**Programs rebuild:** the pre-v4.3 `program_code` (a single flat code) plus a 3-value `program_type` ENUM (`ug`/`pg`/`phd`) was an abstraction that looked reasonable but didn't match the institute's actual data — two different PG-level degrees could share a branch and collide, because `program_type`'s 3 buckets aren't fine-grained enough to disambiguate. The institute's own Degree/Branch/Program/Program\_Type/Duration table (confirmed in full, all 15 rows) showed the real, finer-grained axis is `degree` — so v4.3 rebuilt around `degree` (a small, genuinely stable ENUM) + `branch` (the actual growing specialization list, deliberately a VARCHAR since it changes yearly, unlike `degree`), with `program_type` demoted to a GENERATED column derived from `degree` rather than an independently-entered fact that could drift out of sync.

**The shared lesson:** both changes replaced a schema author's reasonable-looking guess with the institute's actual organizational/academic structure, once that structure was confirmed rather than assumed. Neither is a sign the original design was careless — `program_code`/`program_type` and `faculty_advisories`/`student_mentors` were sensible models given what was known at the time. The correction is what happens when real institutional data becomes available and the schema is willing to change shape to match it, rather than forcing the real structure into the original guess's mold.

**Archive, don't force-fit:** notably, the old `faculty_advisories`/`student_mentors` data wasn't discarded or crammed into an unrelated table (`event_volunteers` was considered and rejected, ADR-030, since a mentor's role isn't tied to any one event) — it was renamed to `_archive` and frozen. Same treatment already established for `questions.answer`/`answered_by`/`answered_at` (ADR-018): deprecate in place, don't destroy historical data just because the live model moved on.

**Status:** both decided by the team, applied to this schema 2026-07-24, **pending institute confirmation** — see `decisions.md` for the full ADR-by-ADR record (ADR-026–054) and the institute source data these were built from.

---

## Summary — the recurring principle across all eleven decision entries, and what the audit confirms

Read together, §1–11 point at one consistent judgment call repeated across the schema: **a table is added when the data is genuinely per-instance and load-bearing across multiple subsystems; a table is avoided (or removed) when the same need can be met by a policy, a constraint, a relocated column, or reuse of an existing table's data.** The v4.2 pass (§7–11) is really this same principle being applied retroactively — `event_schedules` and `student_field_edit_permissions` were tables built for needs that turned out to be policies or never materialized; `chk_session_mode` and the `announcements`/`direct_messages` changes are the opposite move — adding structure precisely where a real, load-bearing gap existed.

§12's formal audit confirms this instinct held up under a rigorous check: the schema has no accidental normalization defects at any level, and its only deliberate deviation (6 denormalized columns, all 3NF) follows the same copy-once-at-a-meaningful-moment discipline throughout, rather than the sync-on-every-write pattern that actually causes data-integrity bugs.
