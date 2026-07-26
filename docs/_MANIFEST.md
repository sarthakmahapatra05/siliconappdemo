# _MANIFEST.md — SiliconInduction Project Document Graph
# Created: 2026-07-19 | Current sync: Sync #0 — 2026-07-19

**SIMPLIFIED VERSION — no atomic file split.** This project uses a
**virtual split**: `MASTER_REFERENCE_INDEX.md` (Session 4) provides
line-number navigation into the monolithic schema/PRD files, so task
sessions read only the ranges they need without a physical file-splitting
architecture. The template this file is based on (`skills/PDG/templates/
manifest_template.md`) assumes physical atomic files
(`schema/schema_group1_auth.md`, `prd/prd_features_core.md`, etc.) —
**those files do not exist in this project and should not be created.**
Section A below lists the actual monolithic files. Section B is minimal
by design — there are no atomic-file dependency edges to track, since
there's only one schema file and one PRD file.

---

## A. File Registry

| File | Version | Updated | Domain | Description |
|---|---|---|---|---|
| _MANIFEST.md | Sync #0 | 2026-07-19 | root | This file. Simplified dependency notes + change log. |
| _BRIEFING.md | Sync #0 | 2026-07-19 | root | Always-current state summary for all sessions. |
| _GLOSSARY.md | Sync #0 | 2026-07-19 | root | Single source of truth for all project terms. |
| _TRACKER.md | Sync #0 | 2026-07-19 | root | Feature status matrix, Valkey/env registries, feature detail cards. |
| SiliconInduction_DB_Schema_v4_2.md | v4.3 (2026-07-24, filename unchanged — see its own version header) | 2026-07-24 | schema | Full schema reference — 67 active tables, 29 ENUMs, 10 deferred, 2 archived, ADR reference, migration notes. Single monolithic file (no split). |
| decisions.md | — (ADR-026–054, renumbered from ADR-022–050) | 2026-07-24 | schema | Source decision log for the v4.3 Faculty Advisor Group restructuring, programs rebuild, and related changes — fully merged into the schema doc and downstream docs 2026-07-24. Kept as the detailed rationale record; the schema doc's §9 is the condensed summary. |
| SiliconInduction_PRD_v1_7.md | v1.7 (patched 2026-07-24 for v4.3 terminology, not renumbered) | 2026-07-24 | prd | Full product requirements — features, API, screens, phases, risks. Single monolithic file (no split). |
| context.md | — (dated sections, §1–20) | 2026-07-24 | infra/history | Architecture rationale, infra decisions, ADR summaries, session history, dated correction sections (§19 location/region, §20 AI model/paid-infra findings). |
| SCHEMA_DESIGN_DECISIONS.md | — (unversioned, now 13 decisions) | 2026-07-24 | schema (reference) | Design rationale for 13 structural decisions (11 original + v4.3's Faculty Advisor Group/programs rebuild entry) + formal 1NF–5NF normalization audit. Companion to the schema file, not a replacement for any part of it. |
| BUSINESS_LOGIC.md | — (unversioned, growing) | 2026-07-24 | schema/prd (reference) | Computed-rule catalog — logic not visible as a single column. Includes an Open Items tracker. |
| SACD.md | — (unversioned, written Session 6, 2026-07-24) | 2026-07-24 | security (reference) | Security & Access Control Document — DB role hierarchy, all 6 column-level privileges, staff table security (ADR-015), JWT/Argon2id/rate limiting, AttendX security, content access control, AI security, guest security, API security. Single authoritative security reference. |
| decisions/adr_*.md (18 files) | — (written Session 7, 2026-07-24) | 2026-07-24 | schema/infra (reference) | Standalone ADR files: ADR-001–007, ADR-015–021, ADR-022–025 (ADR-008–014 already existed; ADR-026–054 from decisions.md not yet given standalone files — separate open question). Each documents Context/Decision/Alternatives/Consequences/References. |
| SEVEN_DAY_PLAN.md | — (written 2026-07-24) | 2026-07-24 | planning | Compressed build plan — 7 days, full 16-feature scope, no cut. Three parallel Claude Code streams, day-by-day schedule, AttendX deliberately front-loaded (Days 3-5) given it's the highest-risk feature. Supersedes PRD §10's duration/status columns (deliverable content there is still current). |
| tasks.md | — (unversioned) | 2026-07-19 | process | Session-by-session execution plan, Sessions 3–12. |
| comparative-statement-corrected.docx | — | 2026-07-19 | reference (external) | Free-tier vs. paid infrastructure comparison, fact-checked. NOT part of the build docs — informational only, referenced from context.md §20.2. |
| MASTER_REFERENCE_INDEX.md | — | 2026-07-19 | root | Session 4 — line-number map into schema/PRD. Complete. |
| TAD.md | — | 2026-07-19 | infra | Session 5 — Technical Architecture Document. In progress, Sections 1-2 of 7 complete. |
| PRODUCTION_PLAN.md | — | 2026-07-19 | infra | Converted from Production_Plan.txt (uploaded). VM/Docker/Cloudflare setup guide, corrected for current architecture. |
| RECOVERY.md | — | 2026-07-19 | infra | Converted from Recovery.txt (uploaded). Disaster recovery playbook, PostgreSQL tuning (verified), Argon2id params (corrected). |
| VALKEY_SETUP.md | — | 2026-07-19 | infra | Converted from Valkey_Setup.txt (uploaded). Valkey config/ops guide, version and key-naming corrected. |
| PAID_DEPLOYMENT_PLAN.md | — | 2026-07-19 | infra (not active) | New — AWS Lightsail (compute + managed database) paid alternative to PRODUCTION_PLAN.md. Not currently implemented; intended for a separate repo branch if/when the project moves off free tier. Chose AWS over Railway specifically because AWS publishes real contractual SLAs (verified against AWS's own SLA pages) where Railway's Pro tier has none — see context.md §20.2. Uses Lightsail's own managed PostgreSQL (not RDS — corrected after a project owner-provided pricing PDF caught unverified pricing and prompted re-verification); pricing verified directly ($24/mo compute, $30-60/mo database depending on tier). One open verification item flagged (pg_trgm availability on Lightsail — confirm before implementation, §2.4). |
| SACD.md | — | not yet created | security | Session 6 — Security & Access Control Document. |
| decisions/adr_001–007 + adr_015 | Decided | not yet created as files | decisions | Session 7 — currently documented only in context.md §9/§18.5/§18.10. |
| decisions/adr_008–014 | Decided | ✅ pre-existing | decisions | Referenced by Session 7 as a style guide; not re-verified in this session. |
| decisions/adr_016–021 | Decided | not yet created as files | decisions | Optional Session 7 scope extension — currently documented only in schema §9. See tasks.md Session 7 note. |
| PROJECT_SETUP.md | — | not yet created | process | Session 8. |
| FIRST_RUN_CHECKLIST.md | — | not yet created | infra | Session 9. |

---

## B. Dependency Notes (minimal — no atomic-file split)

*Under the atomic-file model, this section would be a large table of
MUST_SYNC/DERIVES_FROM/REFERENCES edges between dozens of small files.
That doesn't apply here — there is one schema file and one PRD file, so
"does the PRD need to sync with the schema" is really just "read both
before making a claim about either." The dependency relationships that
actually matter in this project are between the small number of
higher-level documents, listed below.*

| From | To | Type | Reason |
|---|---|---|---|
| SiliconInduction_DB_Schema_v4_2.md | SiliconInduction_PRD_v1_7.md | MUST_SYNC | PRD's feature descriptions, API endpoints, and screen inventory must reflect actual table/column names. Drift here caused real rework earlier in this project (PRD v1.3 still described event_schedules/event_instances 5 sections after they were dropped from schema v4.2) — check both together, not just one. |
| SiliconInduction_DB_Schema_v4_2.md | SCHEMA_DESIGN_DECISIONS.md | MUST_SYNC | Design rationale must reference actual current table/column names and ADR numbers. |
| TAD.md (Sections 2-7, service architecture) | PAID_DEPLOYMENT_PLAN.md | MUST_SYNC | The paid plan's service list, health checks, and DB conventions (PgBouncer, no-SEQUENCE-PKs, silicon_app/silicon_cms split) must track TAD.md's architecture — the hosting provider changes, the application architecture doesn't. If TAD.md's service list changes, audit PAID_DEPLOYMENT_PLAN.md's Phase 4 for drift. |
| SiliconInduction_DB_Schema_v4_2.md | BUSINESS_LOGIC.md | MUST_SYNC | Computed-rule queries must reference actual current column names (verified once already — caught a wrong FK assumption about session_display_grants.granted_by during BUSINESS_LOGIC.md's own build; re-verify claims against schema, don't trust prior BUSINESS_LOGIC.md content blindly when the schema changes). |
| SiliconInduction_DB_Schema_v4_2.md | _GLOSSARY.md | MUST_SYNC | Glossary terms must match current schema terminology (table/column/ENUM names, ADR numbers). |
| SiliconInduction_DB_Schema_v4_2.md | _TRACKER.md | MUST_SYNC | Feature status matrix "Schema" column and feature detail cards' table lists must match actual current schema. |
| context.md | _BRIEFING.md | MUST_SYNC | Key Decisions table in _BRIEFING.md is a summary of ADRs/decisions documented in context.md — must stay in sync when context.md gets a new dated correction section (§19, §20, and any future §N). |
| context.md §11 (Valkey namespaces) | _TRACKER.md (Valkey registry) | MUST_SYNC | _TRACKER.md's Valkey registry was built from context.md §11 — if a new key pattern is added to one, add it to the other. |
| context.md §12 (env vars) | _TRACKER.md (env var registry) | MUST_SYNC | Same relationship as above, for environment variables. |
| tasks.md | _BRIEFING.md | MUST_SYNC | tasks.md's session plan and _BRIEFING.md's "Active phase" / "Next Sync" fields must agree on what session comes next. |
| Any schema/PRD change | _MANIFEST.md (this file) | MUST_SYNC | Section A's version numbers must be bumped whenever the file they describe changes version. |

---

## C. Change Protocol

### When any file changes:

1. Edit the target file. Update its version tag (or "last changed" date, for unversioned files) in this manifest's Section A.
2. Look up the file in Section B (column "From"). List all downstream files.
3. For each downstream: apply the action for its edge type.
   - MUST_SYNC → audit downstream. Update if affected. Log either way. (This project has no DERIVES_FROM edges — there's no generated/derived file to regenerate under the virtual-split model.)
4. Update Section A for all files touched.
5. Add entry to Section D Change Log.
6. Produce a Session Output Note (`skills/PDG/templates/session_output_note.md`).

### Cross-file changes go through the coordinator:
Never edit a file outside your task scope directly.
Write a Change Request in your Session Output Note.
Coordinator applies CRs during sync.

### A note on why this matters more than it might seem to:
This project has already had two real incidents where a fact changed in
one place and wasn't propagated everywhere it needed to (the Pune/Mumbai
location error touched 4 documents before it was caught; the Gemini 1.5
Flash reference was repeated in both context.md and _GLOSSARY.md even
after the first correction pass). The change protocol above exists
specifically to prevent a third occurrence — treat Section B as a
checklist, not a formality.

---

## D. Change Log

| Date | Sync # | Files Changed | What Changed | Downstream Audited | Audit Result |
|---|---|---|---|---|---|
| 2026-07-19 | 0 | SiliconInduction_DB_Schema_v4_1_1.md → v4.2 | Dropped event_schedules/event_instances, student_field_edit_permissions; activated question_answers/question_answer_votes; added chk_session_mode; Gap A (direct_messages) + Gap B (announcements advisory_group) | PRD, tasks.md, _GLOSSARY.md, _TRACKER.md | CLEAN — all propagated |
| 2026-07-19 | 0 | SiliconInduction_PRD_v1_3.md → v1.4 → v1.5 | v1.4: aligned to v4.2. v1.5: corrected Oracle VM region (Mumbai→Hyderabad) | context.md, tasks.md | CLEAN — all propagated |
| 2026-07-19 | 0 | SiliconInduction_PRD_v1_5.md → v1.6 | Follow-up sweep during Session 5 prep found the v1.5 pass had only fixed 2 of 9 Gemini 1.5→3.5 references — remaining 7 (§5.14, §10, §15) and a stale "8 content types" count fixed | context.md (already correct, no change needed), tasks.md, _GLOSSARY.md, _TRACKER.md, _BRIEFING.md, _MANIFEST.md (this file), MASTER_REFERENCE_INDEX.md | CLEAN — all propagated (this row's own audit) |
| 2026-07-19 | 0 | context.md | §19 added (institution name/location/region correction), §20 added (Gemini model + Railway findings) | schema doc header, PRD, tasks.md, _GLOSSARY.md, _TRACKER.md, _BRIEFING.md | CLEAN — all propagated |
| 2026-07-19 | 0 | context.md | Session 5 prep found: broken §22 cross-reference (should be §19, 2 instances) in §2; stale table count in §4 ("51 active+12 deferred" → 65/10); stale content-type count in §4/§7 (8→9, missing club-page); stale ENUM count in §6 (29→28) | No downstream files had inherited these specific stale numbers (verified via grep) — fix was contained to context.md itself | CLEAN |
| 2026-07-19 | 0 | tasks.md, _GLOSSARY.md, _TRACKER.md, _BRIEFING.md, _MANIFEST.md (this file) | Propagated PRD v1.5→v1.6 rename throughout (19+2+1+5+4 reference updates respectively) | MASTER_REFERENCE_INDEX.md | CLEAN — see next row |
| 2026-07-19 | 0 | tasks.md | Patched to match v4.2/v1.6; ADR-016–021 flagged as optional Session 7 extension; trigger count corrected 7→6 | None downstream (tasks.md is a leaf in this graph — nothing else derives from it) | CLEAN |
| 2026-07-19 | 0 | Production_Plan.txt, Recovery.txt, Valkey_Setup.txt uploaded → PRODUCTION_PLAN.md, RECOVERY.md, VALKEY_SETUP.md | Converted 3 older infra .txt files to .md, surfacing 16 total conflicts against current project state. Resolved: sitpune.edu.in confirmed as placeholder domain (real one pending from institute); dashboard framework confirmed React (Vite), not Next.js. Auto-corrected (matched existing firm decisions, no discussion needed): Valkey 8→9, Argon2id parallelism 4→1, JWT 24h→15min/7-day, Valkey key naming unprefixed→namespaced, open ports 3000-3001→zero-inbound-ports architecture, Gemini 1.5→3.5, dropped v3.x table names, Arunanshu removed from team-access lists, PostgreSQL tuning figures verified correct | TAD.md Section 2 (verified — no change needed, source confirmed my figures), SiliconInduction_PRD_v1_6.md → v1.7 (5 remaining Next.js mentions fixed) | CLEAN — see next 2 rows for the PRD propagation |
| 2026-07-19 | 0 | SiliconInduction_PRD_v1_6.md → v1.7 | Fixed the PRD's last 5 stale "Next.js" mentions (§4, §5.11, §5.12, §9, §10) — a pre-existing inconsistency (PRD mixed "React (Vite)" and "Next.js" for the same dashboards) that predated this session, surfaced by the infra file conversion above | tasks.md, _GLOSSARY.md, _TRACKER.md, _BRIEFING.md, _MANIFEST.md (this file), MASTER_REFERENCE_INDEX.md | CLEAN — all propagated (this row's own audit) |
| 2026-07-19 | 0 | tasks.md, _GLOSSARY.md, _TRACKER.md, _BRIEFING.md, _MANIFEST.md (this file), MASTER_REFERENCE_INDEX.md | Propagated PRD v1.6→v1.7 rename throughout | None further downstream | CLEAN |
| 2026-07-19 | 0 | NORMALIZATION_NOTES.md → SCHEMA_DESIGN_DECISIONS.md | Renamed (name overstated content); added §12 formal 1NF–5NF audit | BUSINESS_LOGIC.md (2 internal cross-refs fixed) | CLEAN |
| 2026-07-19 | 0 | BUSINESS_LOGIC.md | Created (8 sections + Open Items tracker) | None yet — new file | N/A (initial creation) |
| 2026-07-19 | 0 | comparative-statement.docx → comparative-statement-corrected.docx | AI model, SLA claim, cost figure, summary paragraph corrected against live sources | context.md §20.2 (findings recorded there) | CLEAN |
| 2026-07-19 | 0 | _GLOSSARY.md, _TRACKER.md, _BRIEFING.md created | Session 3 root files — see each file's own content for detail | N/A (initial creation, this sync) | CLEAN |
| 2026-07-19 | 0 | _MANIFEST.md created | This file | N/A (initial creation, this sync) | CLEAN |
| 2026-07-19 | 0 | PAID_DEPLOYMENT_PLAN.md created | New parallel document (not active) — AWS Lightsail + RDS paid alternative to PRODUCTION_PLAN.md. Rejected Railway (already fact-checked in context.md §20.2, no SLA on affordable tier) in favor of AWS, verified to publish real contractual SLAs (99.5-99.99% Lightsail, 99.95% RDS) directly from AWS's own SLA documentation | _MANIFEST.md Section A (registered), no other files affected — this is a new, currently-inactive document | CLEAN |
| 2026-07-19 | 0 | PAID_DEPLOYMENT_PLAN.md corrected | Project owner supplied an AWS Lightsail pricing PDF and questioned unverified pricing claims. Found: (1) compute price was wrong (~$20-24 estimated vs. $24 actual verified), (2) RDS pricing was never independently verified (a real gap the project owner caught), (3) Lightsail has its own managed PostgreSQL service, missed in the original draft. After discussing the tradeoff with the project owner, switched the whole database architecture from RDS to Lightsail Managed Database — simpler networking, same verified SLA family, matches team's operational capacity. Corrected the SLA table (99.95% applies to HA tier only, not Standard — a second verification-pass correction). Flagged one still-open item: pg_trgm extension availability on Lightsail, not resolved by research, needs a 30-second live check before implementation (§2.4) | Phase 1 (compute price), Phase 2 (fully rewritten from RDS to Lightsail Managed DB), Phase 4 (Docker Compose notes), Migration Path — all within this same file | CLEAN |
| 2026-07-19 | 0 | tasks.md revised (v1.0 → v1.1) | Institute now provides a Claude Pro account, eliminating the multi-free-account model tasks.md was built around. SESSION 8 ("Claude Project Setup" — per-account file distribution, hand-written system prompts) removed entirely and replaced with a TRANSITION section describing the actual new hand-off point: Sessions 3-7 stay in Claude Pro chat (now one continuous account instead of several free ones); after Session 7, all docs move into a newly-created repo's docs/ directory, and Sessions 9-12 become Claude Code sessions reading directly from the repo filesystem instead of per-session uploads. Fixed 5 "Session type" labels (3-7), 4 "Upload to this session" blocks (9-12, now "reference material already in the repo"), the document-state tree (added 4 missing files: PRODUCTION_PLAN.md, RECOVERY.md, VALKEY_SETUP.md, PAID_DEPLOYMENT_PLAN.md; removed PROJECT_SETUP.md; corrected a stale note claiming context.md §8 still predates ADR-015 — it was already fixed earlier this session), the Quick Reference table (removed Session 8's row, updated 9-12's phrasing), and the top-of-document Key Decision preamble (Phase E description) | None downstream — tasks.md remains a leaf in the dependency graph | CLEAN |
| 2026-07-24 | 1 | context.md §5, §6 | **Follow-up correction — the 2026-07-19 row above for schema v4.1.1→v4.2 claimed §4's table count and §6's ENUM count were fixed; on review this was only partially true.** §5 ("Complete v4.0 Schema Summary") still carried the old 51/12/63 figures below §4's already-corrected 65/10/75 — added an explicit forward-pointer note rather than rewriting the historical snapshot. §6's ENUM table still listed `recurrence_type` as active (29 rows) despite the header already saying "28 active" — removed the row, fixed `board_type`'s values, added the missing `club-page` to `cms_content_type`, and added `recurrence_type` to the Retired line. Also fixed §12's DATABASE_URL example (was using db name "siliconinduction," should be "silicon_app") and updated the trigger count (6→7, see next row) | tasks.md (trigger count), TAD.md (trigger count, DATABASE_URL note), _BRIEFING.md (AttendX status) | CLEAN |
| 2026-07-24 | 1 | SiliconInduction_DB_Schema_v4_2.md | `trg_student_mentors_revoke_grants` added to §6 (was designed in BUSINESS_LOGIC.md §4.3 but never added to the DDL — closes that open item). `uq_one_official_answer` promoted from a recommendation to an actual enforced partial unique index on `question_answers`. Fixed duplicated `created_by`/`created_at`/`updated_at` rows in the `events` table definition. Added a missing data-cleanup step to the `board_type` ENUM migration notes. Removed the speculative `idx_users_email` from the current Index Reference. Clarified `campus_resume_nav`'s upsert/expiry behavior. Marked `questions.answered_by` deprecated in the FK Reference Map | context.md, tasks.md, _BRIEFING.md, _MANIFEST.md (this file) — all updated same pass | CLEAN |
| 2026-07-24 | 1 | SiliconInduction_PRD_v1_7.md (patched in place, not renamed — see its own version header) | Consolidated fix pass from the documentation review: merged the duplicate Admin/Staff role rows and fixed "four" roles → seven; fixed stale guest_users/user_role/user_profiles/module_progress references in §4/§5.13/§6.3; reconciled the 500-vs-2000 concurrent-user contradiction to 2000; removed the stale cached Gemini "15 RPM" figure from §13; corrected the unsupported tags-based search and tenant_id claims in §5.3/§11; merged duplicate iOS rows in §11; fixed Phase 0 status to "Not Started"; added the missing `PATCH /users/me/password` endpoint to §7.1; clarified `PATCH /users/:id/role`'s scope and reworded an ambiguous "module resources" phrase in §5.8 | _GLOSSARY.md, _TRACKER.md, _BRIEFING.md, _MANIFEST.md, MASTER_REFERENCE_INDEX.md (line map — verify still accurate, no lines added/removed by this pass) | CLEAN |
| 2026-07-24 | 1 | _BRIEFING.md | Assigned ADR-022 (AI model) and ADR-023 (hosting platform), closing the ADR-numbering gap flagged in the documentation review. Resolved Q-3 (mentor-revocation trigger, now in schema DDL) and updated AttendX's feature-status note accordingly | MASTER_REFERENCE_INDEX.md (ADR Index, Section 5) | CLEAN — see next row |
| 2026-07-24 | 1 | decisions.md (new file, from a separate chat thread) | Received for the first time — ADR-026–054 (originally ADR-022–050 in that file, before renumbering), a schema v4.3 revision (Faculty Advisor Groups, programs rebuild, users.email, antiragging_reports, and more) applied to `SiliconInduction_DB_Schema_v4_3_TESTING.md` there. **Caught a numbering collision:** that file independently started its own log at ADR-022, colliding with this thread's already-applied ADR-022–025. Renumbered decisions.md to ADR-026–054 (all internal cross-references verified after the shift) rather than re-touch the seven mainline files that already reference ADR-022–025 | _BRIEFING.md (Quick Status, pending-work note) | Partially resolved — v4.3 TESTING schema file (other thread) still needs the same +4 shift applied |
| 2026-07-24 | 2 | decisions.md merge (all v4.3 changes applied to mainline) | Per project owner instruction (institute hadn't responded either way — proceeding rather than waiting): fully merged ADR-026–054 into the schema doc (67 active tables, 29 ENUMs, new `faculty_advisor_groups`/`faculty_advisor_group_rooms`/`antiragging_reports` tables, `programs` rebuilt, `faculty_advisories`/`student_mentors` archived not dropped), and propagated to the PRD, context.md, tasks.md, `_GLOSSARY.md`, `_TRACKER.md`, `TAD.md`, `SCHEMA_DESIGN_DECISIONS.md`, `BUSINESS_LOGIC.md`, and this file. `MASTER_REFERENCE_INDEX.md` regenerated a third time same day (line numbers shifted again). Also reworked the mentor-revocation trigger (ADR-025) in place, since v4.3's restructuring removed the table it originally watched — see schema §6 | Every file listed above | CLEAN |
| 2026-07-24 | 3 | Full audit pass (requested explicitly, post-merge) | Found and fixed 5 further issues the merge propagation missed: a miscited ADR number in the new `faculty_advisor_groups` table (wrote ADR-023, an unrelated hosting decision, instead of ADR-027); a stale `tasks.md` Session 11 block claiming the mentor-revocation trigger "wasn't yet built" directly below the same trigger already listed as built; a stale `dept_code` seed-data instruction; a stale "department" field on the PRD's club-list screen spec (clubs are dept-agnostic since ADR-038); and a stale `students.faculty_advisor_id` reference in `TAD.md`'s AttendX write-path diagram. Verified all markdown tables across all files parse with consistent column counts, and spot-checked a sample of ADR citations against the master ADR table | SiliconInduction_DB_Schema_v4_2.md, tasks.md, SiliconInduction_PRD_v1_7.md, TAD.md | CLEAN |
| 2026-07-24 | 4 | SACD.md (new file — Session 6 deliverable) | Written per tasks.md's Session 6 outline, all 10 sections: DB Role Hierarchy (now 5 roles incl. import_role), Column-Level Privileges (now 6, was 4 per the stale tasks.md outline — corrected inline), Staff Table Security, JWT Security, Argon2id/rate limiting, AttendX Security, Content Access Control (updated for Faculty Advisor Groups), AI Security (blocked-table list updated for v4.3), Guest Security, API Security. Also fixed tasks.md's own stale "4 privileged columns" outline text to match | tasks.md (Session 6 outline count), _BRIEFING.md (Active phase status) | CLEAN |
| 2026-07-24 | 5 | Q-2 resolved (staff live-QR access, BUSINESS_LOGIC.md §4.2) | Project owner clarified the actual rule: session creator can grant session_display_grants to any student mentor present OR teacher colleagues (no schema change — granted_to already targets users(id) generically); staff (staff_role IN admin/developer, explicitly not it_support) bypass the grants mechanism entirely and can view/display any live session's QR with no restriction — resolved in favor of freely-available over emergency-only-with-audit-trail. This also means the earlier proposal to retarget session_display_grants.granted_by (teachers→users) was unnecessary and has been marked superseded, not deleted, in BUSINESS_LOGIC.md for history | SACD.md §7, _BRIEFING.md (Q-2), _TRACKER.md (AttendX open items) | CLEAN |
| 2026-07-24 | 6 | decisions/adr_*.md (18 new files — Session 7 deliverable) | Wrote standalone ADR files for all 18 ADRs scoped to Session 7 (ADR-001–007, ADR-015–025 — ADR-008–014 already existed, ADR-026–054 from decisions.md are explicitly out of this scope, a separate not-yet-decided question). Each follows Context/Decision/Alternatives Considered/Consequences/References. Caught one citation error while writing (ADR-018 initially misattributed ADR-024 to decisions.md; corrected — ADR-022–025 all originate in this thread, not decisions.md) | _BRIEFING.md (Active phase, Sync #) | CLEAN |
| 2026-07-24 | 7 | SEVEN_DAY_PLAN.md (new file) + PRD §10 fix | Project timeline compressed from an estimated 9 weeks to 7 days, full scope, no feature cut — wrote the compressed plan (3 parallel Claude Code streams, day-by-day schedule, AttendX deliberately scheduled Days 3-5 rather than last given it's the highest-risk feature). While rebuilding the schedule, resolved the inconsistency flagged between tasks.md's 15(+1)-feature list and PRD §10's phase table: Guest Access and Content Access Tracking were missing from every phase row; a stale "event scheduling" deliverable was still listed in Phase 4 despite that feature being removed in v4.2 (ADR-017); App Feedback and Induction Marks were miscategorized as FUTURE/deferred "Extras" despite being core features in tasks.md's own list; direct_messages was listed as a separate deferred item despite already being covered under Announcements; data_import_jobs was listed separately despite being an Admin Dashboard capability; Anti-Ragging Reporting (v4.3) wasn't in the table at all | tasks.md (Repeat-for note), _BRIEFING.md (Timeline field) | CLEAN |

---

## Sync #1 — 2026-07-24: Documentation Review Fix Pass

*A full consistency review across all 16 project files (tasks.md, context.md, the schema doc, the PRD, this file and its three companions, MASTER_REFERENCE_INDEX.md, TAD.md, SCHEMA_DESIGN_DECISIONS.md, BUSINESS_LOGIC.md, and the four infra docs) surfaced ~25 findings — stale terminology left behind by the v4.0 rename, a few internal contradictions, a handful of concrete bugs (a rate-limit number, a wrong database name, duplicated table rows), and some genuine security-relevant gaps. This sync applies the fixes. See each file's own Change Log row above for specifics; the review report itself is available separately if a full narrative writeup is wanted.*

## E. Pending Change Requests

| CR-ID | Requested By | Target File | Priority | Status | Description |
|---|---|---|---|---|---|
| — | — | — | — | — | No pending CRs |

---

## F. Known Open Items (cross-referenced, not duplicated)

*Full detail lives in the source files below — this is an index so a
session doesn't have to read every file to know these exist.*

| Item | Detail Location | Blocking? |
|---|---|---|
*(ADR-016–021 standalone files — RESOLVED 2026-07-24. Session 7's scope is now confirmed as all 18 missing ADR files (001-007, 015-021, 022-025), not just the original 8. Removed from this table; see _BRIEFING.md Q-1 and tasks.md Session 7.)*
| Staff live-QR access design | BUSINESS_LOGIC.md §4.2 | No — relevant at Session 12+ |
| "Completed reading" score threshold | BUSINESS_LOGIC.md §2.2 | No — relevant when Event Documents reaches API status |
| Arbitrary custom-group messaging (5th cardinality) | BUSINESS_LOGIC.md §3.5 | No — deliberately deferred, revisit only if it becomes a recurring pattern |
| pg_trgm extension availability on Lightsail Managed DB | PAID_DEPLOYMENT_PLAN.md §2.4 | No — plan is inactive; must resolve before implementing the paid plan, not before continuing the free-tier build |

*(Mentor-revocation cascade trigger — RESOLVED 2026-07-24, `trg_student_mentors_revoke_grants` added to schema §6. Removed from this table; see Change Log below.)*
