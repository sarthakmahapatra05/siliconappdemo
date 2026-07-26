# _BRIEFING.md — SiliconInduction Current State
# READ THIS FIRST before starting any work session.
# Updated by: Coordinator only.
# Sync #0 — 2026-07-19

---

## ⚡ Quick Status

```
Project:        SiliconInduction
Current sync:   Sync #5 — 2026-07-24 (Sessions 3-7 complete)
Schema version: v4.3 (67 active tables, 29 ENUMs, 10 deferred, 2 archived)
                 — merged into the mainline schema doc 2026-07-24 from
                 decisions.md (ADR-026–054): Faculty Advisor Group
                 restructuring, programs rebuilt around degree/branch,
                 users.email, antiragging_reports, and more. Institute
                 has not objected to anything in decisions.md, but hasn't
                 explicitly confirmed either — treat as the working
                 schema, not yet a final institute-signed-off one.
PRD version:    v1.7 (patched in place for v4.3 terminology, not renumbered)
Claude account: Single Claude Pro account (institute-paid, confirmed
                 2026-07-19) — see Key Decisions below. Sessions 3-7 in
                 Claude Pro chat; Sessions 9-12 become Claude Code in a
                 repo once Session 7 finishes (tasks.md TRANSITION section).
Timeline:       **7 days, full scope, no feature cut — see SEVEN_DAY_PLAN.md**
                 (added 2026-07-24, supersedes the PRD §10 "9 weeks from
                 Phase 0" estimate). Three parallel Claude Code streams
                 (Backend/Infra, Flutter Mobile, Realtime+Dashboards).
                 AttendX deliberately scheduled Days 3-5, not last —
                 it's the highest-risk feature and needs time to fix
                 issues the load test surfaces (Day 5), not zero slack
                 on Day 7.
Active phase:   Phase 0 — Foundation (not yet started; TRANSITION step
                 complete — repo prepared, zipped, ready to push).
                 Sessions 3-7 complete (root files, MASTER_REFERENCE_INDEX.md,
                 TAD.md all 7 sections, SACD.md all 10 sections, all 18 ADR
                 files — written 2026-07-24). Next: push the repo, open
                 Claude Code, start Day 1 of SEVEN_DAY_PLAN.md (account/
                 infra provisioning + Session 9 in parallel).
                 Note: ADR-026–054 (v4.3, decisions.md) do not yet have
                 standalone files — separate, not-yet-decided scope
                 question, not silently folded into Session 7.
Blockers:       **YES — institute IT server details (specs, access, OS,
                 network policy — ADR-055's Open Questions).** This is a
                 real blocker on Day 1 of SEVEN_DAY_PLAN.md, unlike the
                 items below: Docker Compose can't be meaningfully
                 deployed, and Postgres/Valkey tuning can't be trusted,
                 until these come back. Contact institute IT immediately
                 if not already done — this is now the most time-critical
                 open item in the whole project.
                 (Separately, not blocking: institute confirmation on
                 v4.3 is still outstanding — see decisions.md. Anti-
                 Ragging Reporting's institute/policy-review need,
                 ADR-040, is a separate outstanding item — see
                 SEVEN_DAY_PLAN.md Day 6.)
```

**decisions.md merge (2026-07-24):** a second work-stream, running in a
separate chat thread, produced ADR-026 through ADR-054 — a large schema
revision (Faculty Advisor Groups replace faculty_advisories+student_mentors,
programs rebuilt around degree/branch, users.email added, antiragging_reports
table, and more). Per project owner instruction (institute hasn't given
feedback either way — proceeding rather than waiting), **this has now been
fully merged into the mainline schema doc, PRD, context.md, tasks.md,
_GLOSSARY.md, _TRACKER.md, TAD.md, SCHEMA_DESIGN_DECISIONS.md, and
BUSINESS_LOGIC.md** — not left as a separate parked revision. The old
`faculty_advisories`/`student_mentors` tables are archived (renamed
`_archive`), not dropped. **Numbering collision caught and fixed
2026-07-24:** that thread's decisions.md originally also started at
ADR-022, colliding with this thread's ADR-022–025 (already applied here
first) — decisions.md was renumbered to ADR-026–054 to resolve it; the
`SiliconInduction_DB_Schema_v4_3_TESTING.md` file in the other thread
still needs the same shift applied, since it wasn't available here to fix
directly.

---

## 📋 What Changed This Sync

*This is Sync #0 — the first sync. There is no prior sync to diff against.
Everything below reflects the cumulative state as of 2026-07-19, following
a substantial documentation correction pass (schema v4.1.1→v4.2, PRD
v1.3→v1.5→v1.6→v1.7, context.md §19/§20 corrections, a follow-up sweep that
caught 7 remaining stale Gemini 1.5 references the v1.5 pass had missed,
and a resolution of a pre-existing Next.js/React(Vite) inconsistency in
the PRD that predated this session entirely — three uploaded infra files
(PRODUCTION_PLAN.md, RECOVERY.md, VALKEY_SETUP.md, converted from .txt)
surfaced this and 4 other real conflicts, all resolved with the project
owner directly). Future syncs will show real deltas here.*

| File | Change Summary | Affects |
|---|---|---|
| SiliconInduction_DB_Schema_v4_1_1.md → v4.2 | Dropped event_schedules/event_instances (ADR-017) and student_field_edit_permissions (ADR-016); activated question_answers/question_answer_votes (ADR-018); added chk_session_mode CHECK (ADR-019); Gap A — direct_messages.recipient_id retargeted to users(id) (ADR-020); Gap B — announcements gains faculty_advisor_id + advisory_group audience (ADR-021) | schema, api, features |
| SiliconInduction_PRD_v1_3.md → v1.6 | v1.4: aligned to schema v4.2, documented Gap A/B. v1.5: corrected Oracle VM region (Mumbai→Hyderabad) and 2 of 9 Gemini references. v1.6: follow-up sweep caught and fixed the remaining 7 Gemini 1.5→3.5 references (§5.14, §10, §15) plus a stale "8 content types" count, which the v1.5 pass had missed | api, features, infra |
| SiliconInduction_PRD_v1_6.md → v1.7 | Three uploaded infra files (Production_Plan.txt, Recovery.txt, Valkey_Setup.txt) converted to PRODUCTION_PLAN.md/RECOVERY.md/VALKEY_SETUP.md, surfacing 16 total conflicts against current state. Resolved with project owner: React (Vite) confirmed correct (not Next.js) — fixed the PRD's last 5 stale "Next.js" mentions (§4, §5.11, §5.12, §9, §10), a pre-existing inconsistency that predated this session | api, features, infra |
| context.md | §19 added — institution name/location correction (SIT/Pune → Silicon University/Bhubaneswar) and Oracle region correction. §20 added — Gemini model correction (1.5 Flash → 3.5 Flash) and Railway paid-infra findings (recorded, not applied — project stays free tier) | infra |
| tasks.md | Patched to match v4.2/v1.7 throughout; ADR-016–021 added as optional Session 7 scope extension; trigger count corrected (7→6, trg_prevent_self_elevation removed — no longer applicable post-ADR-015) | infra, process |
| SCHEMA_DESIGN_DECISIONS.md (new) | 12 sections — 11 design-decision entries + a formal 1NF–5NF normalization audit. Renamed from NORMALIZATION_NOTES.md (name overstated original content) | schema (reference) |
| BUSINESS_LOGIC.md (new) | 8 sections cataloging computed rules not visible as a single column (completion-via-quiz derivation, 4-cardinality messaging model, mentor-revocation cascade, etc.). Includes an Open Items tracker for 4 not-yet-built items | schema (reference), features |

---

## 🗂️ Current Canonical File Versions

*Note: this project uses a virtual split via MASTER_REFERENCE_INDEX.md
(Session 4), NOT physical atomic files. The template this section is based
on assumed atomic files (schema_group1_auth.md, prd_features_core.md, etc.)
— those do not exist in this project. Do not create them. This table lists
the actual monolithic files instead.*

| File | Version | Last Changed |
|---|---|---|
| SiliconInduction_DB_Schema_v4_2.md | v4.2 | 2026-07-19 |
| SiliconInduction_PRD_v1_7.md | v1.7 | 2026-07-19 |
| context.md | — (unversioned, dated sections) | 2026-07-19 (§20 added) |
| SCHEMA_DESIGN_DECISIONS.md | — (unversioned) | 2026-07-19 |
| BUSINESS_LOGIC.md | — (unversioned, growing document) | 2026-07-19 |
| tasks.md | — (unversioned) | 2026-07-19 |
| _GLOSSARY.md | Sync #0 | 2026-07-19 |
| _TRACKER.md | Sync #0 | 2026-07-19 |
| _BRIEFING.md | Sync #0 | 2026-07-19 (this file) |
| _MANIFEST.md | Sync #0 | pending — next file in this session |
| MASTER_REFERENCE_INDEX.md | — | 2026-07-19 (Session 4, complete) |
| TAD.md | — | 2026-07-19 (Session 5, in progress — Sections 1-2 of 7 complete) |
| PRODUCTION_PLAN.md | — | 2026-07-19 (converted from Production_Plan.txt, corrected) |
| RECOVERY.md | — | 2026-07-19 (converted from Recovery.txt, corrected) |
| VALKEY_SETUP.md | — | 2026-07-19 (converted from Valkey_Setup.txt, corrected) |
| SACD.md | — | not yet created (Session 6) |

---

## 🔑 Key Decisions (permanent reference)

*These decisions are final. Do not re-open without flagging to Debansu.
Corrected/updated entries from earlier template versions are marked.*

| Decision | What | Why | ADR |
|---|---|---|---|
| Auth identifier | Username (SIC — opaque, never parsed) | Institute-seeded, consistent across batch | ADR-001 |
| Biometric | Removed | Not needed at institute scale, unreliable hardware | ADR-002 |
| Compute | ~~Oracle Cloud ARM VM~~ → **Institute-provided server** (2026-07-26) | Oracle's credit-card signup requirement was a hard blocker — neither developer has one, and asking the institute for one doesn't fit the 7-day timeline. Compute layer only; specs/access/network policy pending institute IT — see ADR-055's Open Questions. | ADR-003 (superseded), ADR-055 |
| Cache/nonce store | Valkey 9 (not Redis) | Same protocol, Linux Foundation, free — self-hosted, never a paid managed cache. Confirmed 2026-07-19: project is 100% free tier. | ADR-004 |
| File storage | Firebase Cloud Storage, **Mumbai (asia-south1)** | No egress fees, direct download, free tier. Region kept at Mumbai even after the VM moved to Hyderabad — Google Cloud has no Hyderabad region; Mumbai/Delhi(asia-south2) are the only two India options, Mumbai is closer. Deliberate mixed-region setup, not an inconsistency. | ADR-005 |
| Password reset | Deferred (forgot-password/email flow only) | No SMTP provisioned yet, staff-initiated reset is the fallback. Password *change* (logged-in, old→new) needs no token table — stateless endpoint, see BUSINESS_LOGIC.md §1.1. | ADR-006 |
| Biometric hash | Never stored | Device secure enclave only, legal/privacy | ADR-007 |
| Staff as separate user_type | admin/developer/it_support split from teachers | teachers.is_admin/is_developer removed; staff has its own table with REVOKE INSERT/UPDATE FROM app_role | ADR-015 |
| student_field_edit_permissions removed | Moved to backend config (STUDENT_EDITABLE_FIELDS) | Was a global policy mismodeled as a per-student DB grant, not a genuine per-student need | ADR-016 |
| event_schedules/event_instances removed | Plain events rows + optional series_label | No genuine rule-based recurrence use case in induction week | ADR-017 |
| question_answers/question_answer_votes activated | Multi-answer QnA (was deferred) | questions.answer/answered_by/answered_at now deprecated, read-only legacy columns | ADR-018 |
| attendx_sessions.chk_session_mode | CHECK constraint added | DB-level enforcement that event-linked and advisor-group-standalone modes are mutually exclusive | ADR-019 |
| direct_messages.recipient_id retargeted | students(user_id) → users(id) | 1:1 messaging must support any authority to any user type (Gap A) | ADR-020 |
| announcements.faculty_advisor_group_id + advisory_group | New audience value, resolves from students.faculty_advisor_group_id (v4.3 — was faculty_advisor_id/faculty_advisories, retargeted ADR-029) | 1:N broadcast: faculty advisor group to its own ~15 students (Gap B) | ADR-021, ADR-029 |
| AI model | Gemini 3.5 Flash (free tier) | **Corrected 2026-07-19** — was Gemini 1.5 Flash, fully shut down. A first-pass replacement (2.5 Flash-Lite) was also rejected — retires Oct 16, 2026. Free tier confirmed, not moving to paid. See context.md §20. | ADR-022 (assigned 2026-07-24 — previously undocumented as an ADR despite being a permanent, ADR-grade decision) |
| Hosting platform | Oracle Free + Firebase free tier only — no Railway | Confirmed 2026-07-19: project stays 100% free tier. A paid-infrastructure comparison (Railway) was fact-checked and found to overstate reliability (no SLA on Pro tier) and understate cost (~$70-100+/mo, not $54-65) — findings recorded in context.md §20.2 for future reference only, not applied. | ADR-023 (assigned 2026-07-24, same reasoning as ADR-022 above) |
| Claude account model | Single Claude Pro account (institute-paid), not multiple free accounts | Confirmed 2026-07-19: institute now pays for Claude Pro, eliminating the constraint the original multi-account plan (tasks.md Session 8) was built around. Sessions 3-7 continue in Claude Pro chat (one account, not several). After Session 7, all docs move into a new repo and Sessions 9-12 become Claude Code sessions working directly in that repo — no more per-session file uploads. | — (documented in tasks.md TRANSITION section and v1.1 revision note) |

---

## 📌 Pending Change Requests

*CRs waiting to be applied. Check if any target your current task.*

| CR-ID | Target File | Priority | What's Needed | Status |
|---|---|---|---|---|
| None | — | — | — | — |

---

## ❓ Open Decisions (waiting for Debansu)

*Do not proceed on anything marked Blocking: YES until resolved.*

| Q-ID | Question | Blocking | From |
|---|---|---|---|
| ~~Q-1~~ | ~~Extend Session 7 scope to write standalone ADR files for ADR-016–021?~~ — **RESOLVED 2026-07-24: yes, extend.** Session 7 now writes all of ADR-001–007, ADR-015, ADR-016–021, ADR-022–025 (18 files total — ADR-008–014 already exist). Reasoning: the project already had a two-tier system (some ADRs get standalone files, some are inline-only in schema §9) that MASTER_REFERENCE_INDEX.md's ADR Index had to explicitly track with [FILE]/[PENDING FILE] tags — full coverage removes that split, and since ADR-016–025's content is already fully written out (schema §9, this document, TAD.md), Session 7 is now a formatting/consolidation pass into the ADR template, not fresh authoring. See tasks.md Session 7 for the updated file list. | — | tasks.md Session 7 |
| ~~Q-2~~ | ~~Staff live-QR access to AttendX sessions they didn't create~~ — **RESOLVED 2026-07-24: freely available, no grant needed.** Staff (admin/developer, not it_support) bypass session_display_grants entirely for viewing/displaying any live QR. Session creator can grant display access to any student mentor or teacher colleague (session_display_grants.granted_to already supports this, no schema change). | — | BUSINESS_LOGIC.md §4.2 |
| ~~Q-3~~ | ~~Apply the mentor-revocation grant-cascade trigger (trg_student_mentors_revoke_grants) to the schema DDL~~ — **RESOLVED 2026-07-24: added to schema §6.** No longer open. | — | BUSINESS_LOGIC.md §4.3 |
| Q-4 | "Completed reading" quiz-score threshold — what score counts as demonstrating engagement with a linked document? | NO — not blocking; only relevant when Event Documents feature reaches API status | BUSINESS_LOGIC.md §2.2 |

---

## 🚦 Feature Status Snapshot

*Full detail (Valkey keys, env vars, API routes) lives in _TRACKER.md — this is a summary view only.*

| Feature | Schema | API | Frontend | Status |
|---|---|---|---|---|
| Auth | ✓ v4.2 | ✗ | ✗ | Schema done — first feature to build (Session 12) |
| Campus Navigator | ✓ v4.2 | ✗ | ✗ | Schema done; standalone HTML prototype exists (SU Campus Navigator) |
| CMS/Modules | ✓ v4.2 | ✗ | ✗ | Schema done (Strapi-owned) |
| Announcements (+ direct_messages) | ✓ v4.2 | ✗ | ✗ | Schema done, incl. Gap A/B |
| Live Q&A | ✓ v4.2 | ✗ | ✗ | Schema done; HTML/CSS/JS prototype exists |
| AttendX (+ Feedback Gate + Student Mentor Attendance) | ✓ v4.3 | ✗ | ✗ | Schema done, incl. chk_session_mode + trg_fa_group_mentor_revoke_grants; no open items remaining — staff live-QR access (Q-2) resolved 2026-07-24, no schema change needed |
| Clubs | ✓ v4.2 | ✗ | ✗ | Schema done |
| Live Quiz | ✓ v4.2 | ✗ | ✗ | Schema done; Valkey namespace not yet registered |
| Admin Dashboard | ✓ v4.2 | ✗ | ✗ | Schema done |
| Faculty Dashboard | ✓ v4.2 | ✗ | ✗ | Schema done, incl. Advisor Group + Document Release views |
| Guest Access | ✓ v4.2 | ✗ | ✗ | Schema done |
| Event Documents | ✓ v4.2 | ✗ | ✗ | Schema done |
| Content Access Tracking | ✓ v4.2 | ✗ | ✗ | Schema done |
| Induction Marks | ✓ v4.2 | ✗ | ✗ | Schema done |
| App Feedback | ✓ v4.2 | ✗ | ✗ | Schema done |

---

## 🏗️ Deployment Stack (reference)

```
Compute:      Institute-provided server [changed 2026-07-26 — was Oracle
              Cloud ARM VM (4 OCPU/24GB/Hyderabad); Oracle's credit-card
              signup requirement was a hard blocker. Specs/OS/access/
              network policy pending institute IT — see ADR-055. Do NOT
              assume the old 4 OCPU/24GB figures transfer to the new
              server until confirmed.]
Runtime:      Docker Compose (all services) [assumes root/sudo access on
              the new server — unconfirmed, see ADR-055 Open Questions]
Database:     PostgreSQL 16-alpine (named volume /data/pg)
Pool:         PgBouncer (transaction mode, 500→20)
Cache/Nonce:  Valkey 9-alpine (Redis-compatible, self-hosted, free —
              REDIS_URL env var name is inherited from client libraries;
              always points at self-hosted Valkey, never a paid service)
Backend:      Bun + Hono
Dashboards:   React (Vite) — Admin + Faculty Incharge
              [corrected — was Next.js in earlier planning]
Tunnel:       Cloudflare Tunnel (cloudflared container)
Storage:      Firebase Cloud Storage (asia-south1 / Mumbai — kept here
              deliberately; Google Cloud has no Hyderabad region)
Notifications:Firebase FCM (Mumbai)
Crash/Stats:  Firebase Crashlytics + Analytics
AI:           Gemini 3.5 Flash API, free tier [corrected 2026-07-19 — was
              Gemini 1.5 Flash, fully shut down; see context.md §20]
Hosting cost: $0/month — 100% free tier by deliberate choice. A paid
              Railway alternative was evaluated and rejected (no SLA on
              the affordable tier, real cost ~$70-100+/mo not the ~$54-65
              first estimated) — see context.md §20.2. Not on the table
              unless explicitly revisited.
One-time:     $25 (Google Play Console developer registration, applies
              regardless of hosting choice)
```

---

## 📖 How to Start a Work Session

1. Read this file completely.
2. Read `skills/PDG/SKILL.md` (note: its atomic-file-splitting model is
   superseded by the virtual MASTER_REFERENCE_INDEX.md approach — see
   tasks.md's "Why This Session Exists" note for Session 3/4. Follow
   tasks.md's actual session plan, not the skill file's original design.)
3. Read AUDIT/BuildSafety skills if relevant to your task.
4. State your session scope: "This session will [do X]. Done when [Y]."
5. Work within scope. If you need something outside scope → CR only.
6. Checkpoint every 30-40 messages.
7. End with a Session Output Note (PDG templates/session_output_note.md).

*Never start work without reading this file first.*
*Never end a session without producing a Session Output Note.*
*Never assume a fact (region, model version, pricing) is still current —
this project has twice needed a multi-document correction pass after an
assumption went stale (Pune→Bhubaneswar, Gemini 1.5→shutdown). When in
doubt, verify against a live source before writing it into a permanent
file.*

---

## 📅 Next Sync

Trigger: Session 5 (TAD.md, all 7 sections) is complete. Session 6
(SACD.md) is next.
Expected: Continuing in the same Claude Pro chat/account — no session
boundary requiring a sync in the old multi-account sense; this section
will matter more once the project reaches the repo/Claude Code phase
(see tasks.md TRANSITION section) and genuinely separate work sessions
resume.
Last sync completed: None — this is still Sync #0
