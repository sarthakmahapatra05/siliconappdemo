# SiliconInduction — Business Logic Reference

*Computed rules, derived signals, and cross-table logic not directly visible as a single column · Companion to SiliconInduction_DB_Schema_v4_2.md and SiliconInduction_PRD_v1_7.md (corrected 2026-07-24 — was v1.4, this document's date of 2026-07-18 predates the PRD's v1.5→v1.6→v1.7 correction passes the next day, and this reference was never bumped afterward)*

**Team:** Debansu · Sarthak
**Schema version covered:** v4.3
**Date:** 2026-07-18
**Purpose:** The schema doc says what the data shapes are. The PRD says what the product does at a feature level. Neither documents the actual *runtime logic* — the queries, derivations, and rules that combine multiple tables into an answer. This document is that catalog. Entries here are expected to grow continuously as features ship; unlike `SCHEMA_DESIGN_DECISIONS.md`, this is not a "mostly settled" document.

**How to use this document:** Each entry states the rule in plain English, the exact logic/query to compute it, which tables it touches, and — where relevant — why it's computed this way rather than stored directly.

---

## 1. Authentication & Password Management

### 1.1 Password change (logged-in user, old → new)

**Rule:** A logged-in user can change their own password by providing their current password and a new one. No token, no email — the JWT session itself is the identity proof.

**Logic:**
```
PATCH /users/me/password
Body: { current_password, new_password }

1. Verify JWT → extract user_id
2. Fetch users.password_hash WHERE id = user_id
3. Argon2id.verify(current_password, stored_hash) → if false, reject 401
4. new_hash = Argon2id.hash(new_password, {memoryCost:65536, timeCost:3, parallelism:1})
5. UPDATE users SET password_hash = new_hash, updated_at = NOW() WHERE id = user_id
6. Optionally: revoke all other refresh_tokens for this user (force re-login elsewhere)
```

**Tables touched:** `users` only.

**Why no `password_reset_tokens` involvement:** that table exists for the *forgot-password* flow (locked out, no valid session, identity proven via emailed token). This is a different flow entirely — the person is already authenticated. Conflating the two would mean building unnecessary token infrastructure for a case that doesn't need it. See `password_reset_tokens` in the schema doc §3.1 for the deferred forgot-password flow.

---

## 2. Content Access & Completion

### 2.1 "Has the student downloaded/viewed this document?"

**Rule:** Directly answerable — a row exists in `content_access_log` for that (student, content_ref_id, access_type).

**Logic:**
```sql
SELECT EXISTS(
  SELECT 1 FROM content_access_log
  WHERE student_id = :student_id
    AND content_ref_id = :doc_id
    AND access_type = 'viewed' -- or 'downloaded', or check both
)
```

**Tables touched:** `content_access_log`.

**Note:** Only *first* access is recorded (`UNIQUE(student_id, content_ref_id, access_type)`, `INSERT ON CONFLICT DO NOTHING`). This answers "did they ever open it," not "how many times" or "when was the most recent open." If recency/frequency ever becomes a real requirement, that's a schema change (drop the uniqueness, or add a separate `access_count`/`last_accessed_at`) — not solvable with the current table shape.

### 2.2 "Has the student *completed reading* this document?" — derived, not stored

**Rule:** There is no reliable, direct signal for "completed reading" a document — scroll position and time-on-page are weak, gameable proxies, especially once a student downloads the file and reads it outside the app entirely. Rather than fake a completion signal, this is derived from a real, harder-to-game action: **quiz performance on a quiz explicitly linked to that document.**

**Logic:**
```sql
-- "Has student X demonstrated they engaged with document Y?"
SELECT
  EXISTS(SELECT 1 FROM content_access_log
         WHERE student_id = :student_id AND content_ref_id = :doc_id) AS accessed,
  qa.final_score,
  qs.id AS quiz_session_id
FROM event_documents ed
JOIN quiz_sessions qs ON qs.event_document_id = ed.id
LEFT JOIN quiz_participants qa ON qa.session_id = qs.id AND qa.student_id = :student_id
WHERE ed.id = :event_document_id
```

"Completed" (for reporting purposes) = `accessed = TRUE AND final_score >= threshold` (threshold is a product decision, not a schema value — suggest configuring it per-quiz rather than hardcoding).

**Tables touched:** `content_access_log`, `event_documents`, `quiz_sessions` (via `event_document_id`), `quiz_participants`.

**Why not a boolean "mark as read" self-report instead:** an unverified self-report is trivially gameable and provides no real signal to the institute — it would satisfy the letter of "track completion" but not the intent. If a lightweight, *unverified* self-report is explicitly wanted for documents with no linked quiz, that's a third `content_type='document'` case added to the existing `content_progress` table (status: not_started/in_progress/completed, self-toggled) — no new table needed, just an additional valid value for an existing column. This has not been built; flagging as an option, not a decision.

---

## 3. Announcements, Notifications & Messaging

### 3.1 Cardinality model — four distinct sender→recipient shapes

The product supports exactly four messaging cardinalities, each backed by different tables/mechanisms:

| Cardinality | Definition | Mechanism | Recipient resolution |
|---|---|---|---|
| **1:1** | Any authority → any possible user | `direct_messages` (v4.2: `recipient_id → users(id)`) | Recipient is the row itself — no resolution needed |
| **1:all** | High-level authority (not normal teacher) → everyone | `announcements` with `audience='all'` | All active users, filtered by role at read time |
| **1:M** | Fixed named categories — "all students," "all volunteers," "this club," "this dept" | `announcements` with `audience` ENUM value + `club_id`/`program_id` scoping | Category match at read time (`WHERE audience = :aud [AND club_id = :id]`) |
| **1:N** | Specific Faculty Advisor Group → its own ~15 students, year-wise | `announcements` with `audience='advisory_group'` + `faculty_advisor_group_id` (v4.3, ADR-029 — was `faculty_advisor_id` in v4.2/ADR-021) | `SELECT user_id FROM students WHERE faculty_advisor_group_id = :group_id` |

### 3.2 1:N advisory-group announcement — full send logic

**Rule:** A faculty advisor announces to exactly their own currently-assigned group, resolved live at send time (not a static stored list). If one advisor leads two groups (possible across different academic years, ADR-045), that's two separate announcements — one per group — since group membership, not the teacher, is the actual recipient scope.

**Logic:**
```sql
-- 1. Faculty advisor creates announcement
INSERT INTO announcements (title, content, audience, faculty_advisor_group_id, created_by, ...)
VALUES (:title, :content, 'advisory_group', :group_id, :creator_user_id, ...);

-- 2. API-layer permission check (before insert): creator must BE the advisor
--    for this specific group. Faculty Advisor can only set
--    faculty_advisor_group_id to a group where they are faculty_advisor_id.
--    Staff can set faculty_advisor_group_id to any group.

-- 3. Fan-out worker resolves current recipients at send time:
SELECT user_id FROM students
WHERE faculty_advisor_group_id = :group_id;

-- 4. INSERT notifications + notification_log rows for each resolved user_id (bulk insert, not per-row loop)
```

**Tables touched:** `announcements`, `faculty_advisor_groups`, `students`, `notifications`, `notification_log`.

**Why resolved at send time, not stored as a fixed list:** if a student changes groups *after* an announcement is sent but the group composition matters for a re-send or an edit, live resolution against `students.faculty_advisor_group_id` always reflects the current group — no separate recipient list to keep in sync. This mirrors the existing pattern used for `notifications` fan-out generally (computed, not persisted as a static distribution list).

**Constraint enforced at DB level:** `chk_announcement_advisory_scope` — `faculty_advisor_group_id` is set if and only if `audience = 'advisory_group'`. See schema doc §3.6. (Retargeted from `faculty_advisor_id` to `faculty_advisor_group_id` in v4.3, ADR-029 — see SCHEMA_DESIGN_DECISIONS.md §11 for why.)

### 3.3 1:1 direct message — any authority to any user (v4.2, Gap A)

**Rule:** Any teacher or staff member can send a private message to any user — student, teacher, guest, or another staff member — not just to students.

**Logic:**
```sql
-- API-layer check: sender's user_type must be 'teacher' or 'staff'
INSERT INTO direct_messages (sender_id, recipient_id, subject, body, priority)
VALUES (:sender_user_id, :recipient_user_id, :subject, :body, :priority);
```

**Tables touched:** `direct_messages` only.

**Why the recipient-side has no role restriction:** the sender-side restriction (must be teacher/staff) already gates who can *initiate* — there's no product reason to also restrict who can *receive*. A student cannot send a `direct_message` as sender (enforced at API layer), but can receive one from any teacher/staff sender.

### 3.4 Announcement priority/urgency handling — emergency bypass

**Rule:** `is_emergency=TRUE` announcements bypass `notification_preferences` entirely and push to all active users immediately, regardless of opt-out settings.

**Logic:**
```sql
-- Normal announcement fan-out respects preferences:
SELECT u.id FROM users u
LEFT JOIN notification_preferences np ON np.user_id = u.id AND np.category = :announcement_category
WHERE u.is_active = TRUE
  AND (np.enabled IS NULL OR np.enabled = TRUE)  -- default enabled if no row exists
  AND [audience match logic from §3.1];

-- Emergency announcement fan-out ignores preferences:
SELECT u.id FROM users u WHERE u.is_active = TRUE;  -- no preference join at all
```

**Tables touched:** `announcements`, `notification_preferences`, `users`.

### 3.5 Admin/staff bulk custom-group messaging (arbitrary named group) — deliberately unsolved

**Status:** Not built. This is a fifth cardinality — "message these 12 specific named students, not defined by any category or relationship" — that none of the four shapes in §3.1 covers.

**Recommended approach if/when needed:** don't add a table for this unless it becomes a recurring, named pattern (e.g., "message everyone who hasn't submitted their report" happening every induction week). If it's a rare one-off, the pragmatic answer is: compute the ad-hoc recipient list in application code (however the "12 students" are identified — a query, a manual selection, a CSV upload via `data_import_jobs`), then loop `direct_messages` inserts, OR bulk-insert directly into `notifications`/`notification_log` without ever creating a persisted `announcements` row (since there's no fixed category this belongs to). If it becomes common enough to need a real feature, that's the trigger to design a proper `announcement_recipients` junction table — not before.

---

## 4. AttendX & Attendance

### 4.1 Event and quiz timing independence

**Rule:** A quiz linked to an event can be created, run, and scored at any time — before, during, or well after the event's own lifecycle (`draft`→`published`→`live`→`completed`). Nothing in the schema or business logic ties quiz availability to event status.

**Logic:** `quiz_sessions.event_id` (nullable) and `quiz_sessions.event_document_id` (nullable) are independent FKs with no CHECK or trigger relating them to `events.status`. A teacher can `POST /quiz/sessions` referencing a `completed` event with zero restriction.

**Tables touched:** `quiz_sessions`, `events` (read-only reference, no coupling).

**Why this is intentional, not an oversight:** the real institute use case is "release a study-guide document after the event ends, then quiz on it once students are home" (see `event_documents.released_at`, schema §3.4/§5.19 in PRD) — quiz-after-event is the *expected* pattern, not an edge case to guard against.

### 4.2 Admin/staff access to a live, in-progress QR (session continuity) — RESOLVED 2026-07-24

**Status:** Resolved. Staff get a full bypass — no grant needed, no restriction to emergency-only. Simpler than the earlier proposal below turned out to require.

**The actual rule (as clarified by the project owner):**
- The session creator (typically the Faculty Advisor, or whoever's `created_by`) can grant `session_display_grants` to **any student mentor present, or to their teacher colleagues** — the recipient isn't limited to "the one designated mentor." This needs no schema change: `session_display_grants.granted_to` already targets `users(id)` generically (not `students(user_id)`), so granting to a fellow teacher was already representable — it just wasn't documented as an intended use before now.
- **Staff (`staff_role IN ('admin', 'developer')` — explicitly NOT `it_support`) need no grant at all.** They can view/display the live rotating QR for *any* active session, created by anyone, with no `session_display_grants` row and no per-session permission check. This is a blanket bypass, not an emergency-only path with an audit trail — the earlier open question ("emergency-only vs. freely available") is resolved in favor of freely available.

**What this means for the earlier proposal below (superseded, kept for
history):** the FK retarget it called for
(`session_display_grants.granted_by`: `teachers(user_id)` → `users(id)`)
is **not needed**. That proposal assumed staff would need to appear as
the `granted_by` on a grant row — but staff don't create grant rows for
themselves at all under the actual rule; they bypass the grants table
entirely at the read/display layer. `granted_by` can stay
`FK→teachers(user_id) RESTRICT`, since only the actual session creator
(always a teacher in practice) grants to mentors/colleagues.

**Implementation (API-layer only, no schema change):**
```
-- Viewing/displaying a session's live QR:
IF requesting_user.user_type = 'staff'
   AND requesting_user.staff_role IN ('admin', 'developer') THEN
  ALLOW — no session_display_grants lookup needed
ELSE
  ALLOW only if requesting_user created the session (attendx_sessions.created_by)
     OR an active session_display_grants row exists for this user+session
END IF

-- Creating a session_display_grants row (delegating display access):
-- unchanged from today's design — the session creator can grant to
-- any user (student mentor or teacher colleague), granted_by stays
-- the creating teacher's own id.
```

**Tables touched:** none new. `session_display_grants` schema is
unchanged; this is purely an authorization-check addition in the API
layer for the QR-display read path.

**it_support is deliberately excluded** from this bypass — only
`admin`/`developer` staff roles get unrestricted QR access, matching the
project's general pattern of treating `it_support` as a narrower
operational role than `admin`/`developer` elsewhere in the schema (see
SACD.md §1/§3).

---

*(Superseded proposal, kept for history — see "RESOLVED" note above for
why the FK retarget below turned out to be unnecessary.)*

**What exists today:** `POST /sessions` returns the initial QR to the session creator. `session_display_grants` lets the *session creator* (a teacher) delegate ongoing display rights to one specific person (a CR, volunteer, or student mentor). There is no documented endpoint for staff to take over or view the live rotating QR of a session **they didn't create**.

**Original recommended logic (not adopted):** extend the `session_display_grants` INSERT authorization to allow `user_type='staff'` to self-grant or force-grant display access to *any* active session, mirroring the existing precedent that staff can already perform manual overrides regardless of who created the session (`attendx_overrides.faculty_id` accepts "teacher or staff"). This would have required retargeting `session_display_grants.granted_by` from `teachers(user_id)` to `users(id)` (the same actor-FK pattern used elsewhere — see `SCHEMA_DESIGN_DECISIONS.md` §2). Not needed under the actual resolved rule above, since staff never appear as `granted_by` at all — they bypass the grants mechanism entirely rather than using it.

**Tables touched:** `session_display_grants`, `attendx_sessions`.

### 4.3 Student mentor reassignment cascade (trigger, not app logic — reworked for v4.3)

**Rule:** A student mentor holds the role until they leave the institute (rare turnover) or `faculty_advisor_groups.student_mentor_id` is changed to someone else (v4.3, ADR-026 — was a standalone `student_mentors.revoked_at` flag before the Faculty Advisor Group restructuring). When the mentor changes, any *open* `session_display_grants` the outgoing mentor holds for that group's sessions must be automatically revoked too — this should not depend on a human remembering an extra manual step.

**Logic (DB trigger, not business logic in the API layer — see rationale below):**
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

**Tables touched:** `faculty_advisor_groups`, `session_display_grants`, `attendx_sessions`.

**Why a DB trigger rather than API-layer logic:** the mentor role changes rarely by design (holds until institute exit or explicit reassignment). Rare-but-real events are exactly the kind of thing a busy advisor or admin will forget to handle manually when the moment actually arrives — the structural guarantee (enforced by Postgres, not by hoping every code path that reassigns a mentor also remembers to clean up grants) is the right tool here. **Resolved 2026-07-24 — added to the schema §6 DDL as `trg_student_mentors_revoke_grants`, then reworked the same day** when the v4.3 Faculty Advisor Group restructuring (independent thread) removed the standalone `student_mentors` table this trigger originally watched — same intent, adapted to the new table shape, renamed to `trg_fa_group_mentor_revoke_grants`.

### 4.4 Dispute resolution and the teacher_note field

**Rule:** Both approval and denial of a dispute record a resolution justification in the same `teacher_note` field (not separate `approval_reason`/`denial_reason` columns).

**Logic:**
```sql
UPDATE attendx_disputes
SET status = :new_status,  -- 'approved' or 'denied'
    teacher_note = :resolution_note,
    resolved_by = :resolver_user_id,
    resolved_at = NOW()
WHERE id = :dispute_id AND status = 'pending';
```

**Tables touched:** `attendx_disputes`.

**Why one field, not two:** both outcomes need a justification note for audit purposes; there's no product reason to force the field name to differ by outcome. See schema §18.8 audit finding (context.md) — this was a deliberate consolidation, not an oversight (the earlier `denial_reason` column was removed once `teacher_note` was confirmed to cover both paths).

---

## 5. Campus Navigation

### 5.1 Teacher office search → route resolution

**Rule:** A student searches for a teacher by name; the app resolves the teacher's office to a campus node and runs pathfinding from the student's current location.

**Logic:**
```sql
-- 1. Resolve teacher's office node
SELECT t.office_node_id, cn.name AS room_name
FROM teachers t
JOIN campus_nodes cn ON cn.id = t.office_node_id
WHERE t.display_name ILIKE '%' || :search_query || '%'
  AND t.office_node_id IS NOT NULL;

-- 2. Run existing Dijkstra pathfinding, same as any other navigation request
GET /campus/navigate?from={student_current_node}&to={office_node_id}
```

**Tables touched:** `teachers`, `campus_nodes`. Reuses the existing unified Dijkstra pathfinding — no separate pathfinding logic for teacher search.

**Note:** teachers with `office_node_id IS NULL` (not yet seeded, or no fixed office) are excluded from search results — this should surface as "location not available" in the UI rather than a broken route, not silently omit the teacher from name search results entirely.

### 5.2 Resume navigation expiry

**Rule:** A student's in-progress navigation state auto-expires 12 hours after being saved, with no cleanup job required — expiry is enforced by a `GENERATED` column, not by application code checking a timestamp.

**Logic:**
```sql
-- campus_resume_nav.expires_at is GENERATED ALWAYS AS (created_at + INTERVAL '12 hours')
-- Retrieval query naturally excludes expired rows:
SELECT session_data FROM campus_resume_nav
WHERE user_id = :user_id AND expires_at > NOW();
```

**Tables touched:** `campus_resume_nav`.

**Why no cleanup job needed:** the row is allowed to remain in the table indefinitely after expiry (it's just never returned by the retrieval query) — this is a query filter, not a data lifecycle decision. If table bloat from stale rows ever becomes a real concern at scale, a periodic `DELETE WHERE expires_at < NOW() - INTERVAL '30 days'` pg_cron job could be added, but this hasn't been necessary to date given the small expected row count (one active row per user, overwritten on each new navigation start via `UNIQUE(user_id)`).

---

## 6. Events & Scheduling

### 6.1 Pre-creating and rescheduling events

**Rule:** An authority can create an event for a future date/time, and change that timing later — no special "scheduling" mechanism is needed; this is a plain mutable record.

**Logic:**
```sql
-- Create (any time before the event actually happens)
INSERT INTO events (title, starts_at, ends_at, status, ...) VALUES (..., 'draft');

-- Reschedule (any time, including after creation)
UPDATE events SET starts_at = :new_start, ends_at = :new_end WHERE id = :event_id;

-- pg_cron sweep (every 5 min) picks up the new time automatically on its next run:
UPDATE events SET status='live' WHERE starts_at<=NOW() AND status='published';
UPDATE events SET status='completed' WHERE ends_at<=NOW() AND status='live';
```

**Tables touched:** `events` only.

**Why this needed no schema support beyond plain columns:** this is precisely why `event_schedules`/`event_instances` were safe to remove in v4.2 (see `SCHEMA_DESIGN_DECISIONS.md` §8) — the simple create-now/publish-later/reschedule-anytime flow was never dependent on the recurrence machinery. It's ordinary CRUD on mutable timestamp columns plus an existing periodic sweep job.

### 6.2 External speaker registration

**Rule:** External speakers (no institute account) are added directly as standalone `speakers` rows — never routed through guest registration or any auth flow.

**Logic:**
```sql
INSERT INTO speakers (name, designation, organisation, bio, is_external, user_id)
VALUES (:name, :designation, :org, :bio, TRUE, NULL);

INSERT INTO event_speakers (event_id, speaker_id, role_label)
VALUES (:event_id, :speaker_id, :role);
```

**Tables touched:** `speakers`, `event_speakers`. Never touches `users`/`guests`.

**Why this is correct as designed:** an external speaker doesn't need to log in, submit questions, or do anything requiring auth — `speakers.user_id` exists specifically for the rare case of an *internal* speaker (a teacher presenting) who already has an account, and stays NULL otherwise.

---

## 7. Bulk Data Operations

### 7.1 Admin Excel/CSV import-update-export without direct DB access

**Rule:** Admin uploads a spreadsheet; the backend validates, processes, and applies it — no direct SQL required for routine bulk data operations.

**Logic:**
```
1. Admin uploads file to Firebase Storage (/import-export/) via existing upload flow
2. POST /admin/import { file_url, table_name, mode, target_columns? }
   mode ∈ {'import_append', 'import_overwrite', 'import_update', 'export', 'bulk_update'}
3. Backend validates table_name against an explicit allowlist (blocks sensitive tables:
   users.password_hash, refresh_tokens, staff, antiragging_reports (v4.3, ADR-040/048), etc. — never importable via this path)
4. Creates data_import_jobs row (status='processing')
5. Background worker connects as `import_role` (added 2026-07-24 — see
   TAD.md §3), not `app_role`: parse file → **resolve natural-key
   references (usernames → UUIDs — see §7.2, added 2026-07-26)** →
   validate rows → apply per mode → record success/failure counts +
   error_log JSONB per row
6. GET /admin/import/:id polls status until 'completed'/'failed'
```

**Tables touched:** `data_import_jobs` (audit/tracking), plus whatever `table_name` targets (e.g. bulk-seeding `students`, `teachers`).

**Why an explicit table allowlist matters here specifically:** this is the one feature in the entire app that's *designed* to let an admin write broadly to the database from a spreadsheet — it's the correct, controlled channel for that power, which is exactly why it must never be allowed to target auth-sensitive tables (`password_hash`, `refresh_tokens`, `staff`) regardless of what mode is requested. **Resolved 2026-07-24 — this is no longer app-layer-only.** The background worker now connects as a dedicated `import_role` (rather than the general `app_role`) with `REVOKE UPDATE (password_hash) ON users FROM import_role` and no grants on `staff`/`refresh_tokens` — a real database-level backstop, not just an allowlist a future refactor could silently bypass. `app_role` itself is untouched and keeps normal `password_hash` write access for the legitimate password-change/reset flow. Still worth a periodic manual review of the allowlist as new tables are added to the schema, since the DB-level backstop only covers the columns/tables enumerated today.

### 7.2 Natural-key resolution — usernames in, UUIDs stored (added 2026-07-26, ADR-056)

**The problem:** every table in this schema uses UUID surrogate keys —
correct for the database (see `SCHEMA_DESIGN_DECISIONS.md` §1's CTI
pattern and §2's actor-FK pattern), but meaningless to a human filling in
a spreadsheet or a form. Nobody uploading `faculty_advisor_groups` data
knows `students.user_id`'s UUID — they know the SIC (`24BCSH86`), because
that's the only identifier that's actually meaningful to them. Left
unaddressed, bulk import (and manual one-row-at-a-time entry) simply
doesn't work for any table with a person-reference column, which given
the actor-FK pattern's reach, is most of the schema.

**Scope — this is not a one-table problem.** Every column below stores a
UUID referencing `users`/`students`/`teachers` and needs the same
resolution treatment. Representative, not exhaustive (the pattern is the
point — see "Where this lives," below, for why one mechanism covers all
of these rather than one bespoke fix per table):

```
faculty_advisor_groups: advisor_head_id, faculty_advisor_id, student_mentor_id
class_representatives, event_volunteers: student_id, assigned_by
clubs: faculty_incharge
programs: hod_id
club_members, quiz_participants, attendance, question_votes, etc.: user_id/student_id
campus_locked_routes, campus_route_optimizations, qna_boards, events,
  event_documents, faculty_advisor_group_rooms, announcements: created_by/
  triggered_by/allocated_by
attendx_overrides, session_display_grants, attendx_disputes: faculty_id/
  granted_by/granted_to/resolved_by
direct_messages: sender_id, recipient_id
data_import_jobs: initiated_by
induction_marks: updated_by
antiragging_reports: reporter_id, handled_by
semester_advance_log: advanced_by
```

**The mechanism: resolve before validate, not instead of validate.**

```
resolveUserRef(identifier: string, expectedType?: 'student'|'teacher'|'staff'|'guest')
  → { resolved: true, userId: UUID }
  | { resolved: false, reason: 'not_found' | 'wrong_type' }
```

- Looks up `users.username = identifier` (unique, per `idx_users_username`
  — a username identifies exactly one user regardless of type, so there's
  no ambiguity to resolve, only existence to confirm).
- When `expectedType` is given (e.g. `faculty_advisor_id` should resolve
  to a `teacher`, not a `student`), checks `users.user_type` matches and
  fails clearly if not — catches "someone typed a student's SIC into the
  advisor column" as a specific, named error, not a confusing downstream
  FK failure or, worse, a silently-wrong write.
- Failure is a row-level failure, not a batch failure — slots directly
  into `data_import_jobs.error_log` JSONB, same mechanism §7.1 already
  has, just with a specific, useful message: `"row 12: faculty_advisor_id
  'FIC123' not found as a teacher"` rather than a raw FK-violation error.

**Batch resolution, not one lookup per row.** A 500-row import
naturally has far fewer *distinct* usernames than rows (a mentor's
username might appear across 15 student rows, for instance). Resolve
once per distinct username, not once per row: collect every
username-bearing value across the whole file first, one query
(`SELECT id, username, user_type FROM users WHERE username = ANY($1)`),
build an in-memory lookup map, then resolve every row against that map.
Same correctness, a fraction of the database round-trips — the
difference between "the minimum amount of code necessary" and code that
happens to work but wasn't built with the actual data volume in mind.

**Import ordering is now a real constraint, not just good practice:**
resolution requires the referenced person to already exist in
`users`/`students`/`teachers`/`staff`. Bulk imports must run in
dependency order — identity tables first, then anything referencing
them. `faculty_advisor_groups` can't resolve a mentor's username if that
student hasn't been imported yet. Document this explicitly wherever
import instructions live (`manual_steps.md`, or a future admin-facing
import guide) — don't leave it as something a user discovers by hitting
a wall of "not_found" errors on their first attempt.

**Export must mirror it, or the round-trip breaks the other way.** An
admin who exports `faculty_advisor_groups` to review/edit and re-import
should see usernames, not raw UUIDs, in the export — `SELECT
u.username FROM users u WHERE u.id = t.advisor_head_id` (or a join,
batched the same way as the reverse direction) for every column in the
resolution scope above. Building only the import direction and not the
export direction reintroduces the same problem one step later, the
moment someone tries to edit an exported file.

**Manual UI (one row at a time) gets a better version of the same fix,
not just a workaround.** The bulk-import case can only report a failure
after submission; a form field can do better — resolve the typed
username live, on blur or debounced keystroke, and show a confirmation
("`24BCSH86` → Priya Sharma, CSE, Batch 2026") or a clear error before
the admin even submits. Same `resolveUserRef` function, called from a
different entry point — not a separate implementation.

**Recommended, not yet decided: case/whitespace tolerance in the lookup
itself.** SICs are treated as opaque strings everywhere in this system
(ADR-001, `context.md` §13) — that rule is about not parsing meaning out
of the SIC, and doesn't have to mean the resolution *lookup* can't be
forgiving of a stray space or inconsistent casing from manual
spreadsheet entry, which is a much more error-prone input path than a
login form. If adopted, this is a property of the lookup query only
(e.g. `WHERE LOWER(TRIM(username)) = LOWER(TRIM($1))`) — the canonical
stored value and every other use of `username` elsewhere in the system
stay exactly as strict as they are today.

**Generalizes beyond usernames — worth knowing even if not built now.**
The same shape of problem exists anywhere a bulk file would naturally
reference something by its human-meaningful natural key rather than its
UUID — `programs` by `degree`+`branch` (its real unique key post-v4.3
rebuild, ADR-043) rather than `programs.id`, for instance, if a bulk
import ever needs to set a student's program. Not designing that now,
but the mechanism above should stay general enough (a lookup-table
concept, not something hardcoded to `users.username` specifically) that
extending it later is adding a second resolution map entry, not building
a second mechanism.

**Where this lives:** one shared resolution utility, called from both
the bulk-import worker (`data_import_jobs`) and any manual-entry API
endpoint that accepts a person-reference field — not duplicated per
table or per entry point. This is the same "reuse before creating"
principle the project's own `universal_prompt.md` states directly, and
the actor-FK pattern's own rationale (`SCHEMA_DESIGN_DECISIONS.md` §2)
already implies it: if dozens of columns share the same reference
pattern, they share the same resolution need too.

---

## 8. Open Items — logic discussed but not yet implemented

This section tracks business rules that were discussed and decided in principle but do not yet have corresponding code. Move an entry out of this section (into its relevant numbered section above) once implemented.

| # | Rule | Status | Blocking on |
|---|---|---|---|
| 1 | §2.2 — "Completed reading" via quiz-link derivation | Design agreed, threshold not yet decided | Decide per-quiz completion score threshold (product decision) |
| 2 | §3.5 — Arbitrary custom-group messaging | Deliberately deferred | Revisit only if it becomes a recurring, named pattern — not before |
| 3 | §7.2 — Case/whitespace tolerance in natural-key (username) resolution | Design agreed for the mechanism itself; this one sub-property recommended, not decided | Decide whether the lookup query normalizes case/whitespace, or requires exact match — low-stakes either way, but pick one deliberately |

*(Item removed 2026-07-24: §4.2 — Staff live-QR access to sessions they didn't create. RESOLVED — staff (admin/developer) get a full bypass, no grant needed; session_display_grants itself needs no schema change since granted_to already targets any user. See §4.2 above.)*

*(Item removed 2026-07-24: §4.3 — Student mentor revocation cascade trigger. RESOLVED — `trg_student_mentors_revoke_grants` has been added to the schema §6 DDL. See §4.3 above.)*
