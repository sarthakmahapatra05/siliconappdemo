# CLAUDE.md — SiliconInduction Repo Instructions

Read this file automatically at the start of every session in this repo.
Also read `universal_prompt.md` at the repo root — the broader,
tool-agnostic coding-principles prompt (validate-before-coding checklist,
reuse-first mindset) that applies regardless of which tool is doing the
work.

## Before any task

1. Read `docs/_BRIEFING.md` first — always-current project status,
   schema version, active phase, open decisions.
2. **Read `docs/SEVEN_DAY_PLAN.md`** — the project is on a 7-day
   compressed timeline (full scope, no feature cut), not the original
   9-week estimate. Know which day and which stream (Backend/Infra,
   Flutter Mobile, or Realtime+Dashboards) the current task belongs to
   before starting it — this affects how much parallelism to expect and
   which other work might be landing in `main` at the same time.
3. For any schema or PRD question, use `docs/MASTER_REFERENCE_INDEX.md`
   to find the relevant line range in `docs/SiliconInduction_DB_Schema_v4_2.md`
   or `docs/SiliconInduction_PRD_v1_7.md` — don't read either whole file
   unless the task genuinely needs all of it. Both are large (schema doc
   ~2,000+ lines, PRD ~860 lines).
4. For anything touching auth, permissions, or data access, read
   `docs/SACD.md` before writing code — it's the single authoritative
   security reference (DB roles, column-level privileges, JWT, password
   hashing, AttendX security, content access control, guest security,
   API security).
5. For "why is this table/column shaped this way," check
   `docs/SCHEMA_DESIGN_DECISIONS.md` before assuming something is a
   mistake — several intentional 3NF violations and design choices are
   documented there with rationale.
6. For business logic not visible as a single column (computed rules,
   cross-table derivations), check `docs/BUSINESS_LOGIC.md`.

## Current schema status — read this before touching any table

The schema doc (`docs/SiliconInduction_DB_Schema_v4_2.md` — filename
says v4.2, content is **v4.3** as of 2026-07-24) includes a large
restructuring merged in from `docs/decisions.md` (ADR-026–054): Faculty
Advisor Groups replace the old faculty_advisories/student_mentors
tables, `programs` was rebuilt around degree/branch, `users.email` was
added, `antiragging_reports` was added, and more. **This is pending
institute confirmation** — the team hasn't received an explicit
sign-off, but has also not been told to hold off, and is proceeding on
that basis. If a task depends on institute-specific details that might
still change (anything in `docs/decisions.md`'s scope), flag it rather
than assuming it's final.

## Working conventions

- **Before integrating any feature into the real tech stack, running
  migrations, or rebuilding Docker containers:** use the BuildSafety
  skill's PRE-BUILD checklist if present in this repo
  (`skills/BuildSafety/SKILL.md`). Register any new Valkey key patterns
  in `docs/_TRACKER.md` before implementing them — this is required for
  BuildSafety's collision-detection process to actually catch anything.
- **Never make an architectural decision unilaterally.** Surface it and
  ask — the same discipline this project has followed throughout its
  documentation phase (see the ADR log: `docs/decisions/adr_*.md` for
  ADR-001–025, `docs/decisions.md` for ADR-026–054). If a new decision
  gets made during a coding session, it should get its own ADR before
  the session ends, not stay undocumented in a commit message.
- **Cross-check before trusting a stale-looking number.** This project
  has had repeated instances of a fact being fixed in one document but
  not propagated to every place it's mentioned (see `docs/_MANIFEST.md`'s
  change log for the full history). If two documents disagree on a
  count or a detail, treat it as a real bug to fix, not a coincidence to
  ignore — and check `docs/_MANIFEST.md`'s change log first, since the
  discrepancy may already be a known, tracked item.
- **End every work session with a Session Output Note** —
  `docs/decisions/session_output_note.md` as a running log (create it if
  it doesn't exist yet): what was built, what changed, what's still open.
  This is the Claude Code equivalent of `_MANIFEST.md`'s change log for
  the documentation-only phase — keep the same discipline going forward.
- **Table/schema facts change together.** If a migration changes a
  table's columns, check whether `docs/MASTER_REFERENCE_INDEX.md`'s line
  numbers for that table (and everything after it in the same file) need
  regenerating — this repo has already hit that exact problem twice
  during the documentation phase (see `_MANIFEST.md`'s Sync #1 and the
  decisions.md merge entries).

## Where things are

```
CLAUDE.md                               — this file, read automatically by Claude Code
universal_prompt.md                     — tool-agnostic coding principles, read this too
design_html_files/                      — reference HTML/CSS/JS design mockups (filled in by the team)
reference_feature_code/                 — reference implementations to consult before building a feature (filled in by the team)
docs/
├── _BRIEFING.md                        — read first, always current
├── _MANIFEST.md                        — file registry + full change log
├── _GLOSSARY.md                        — every project term, one source of truth
├── _TRACKER.md                         — feature status, Valkey/env registries
├── MASTER_REFERENCE_INDEX.md           — line-range map for the two big files below
├── SiliconInduction_DB_Schema_v4_2.md  — schema reference (content: v4.3)
├── SiliconInduction_PRD_v1_7.md        — product requirements
├── context.md                         — architecture rationale, infra decisions, history
├── SCHEMA_DESIGN_DECISIONS.md          — why the schema is shaped the way it is
├── BUSINESS_LOGIC.md                   — computed rules, cross-table logic
├── SACD.md                             — security & access control (read before any auth/permissions work)
├── decisions.md                        — v4.3 restructuring log (ADR-026–054), pending institute confirmation
├── decisions/adr_*.md                  — standalone ADR files (ADR-001–025, except 008-014 which predate this list)
├── SEVEN_DAY_PLAN.md                   — current build timeline (7 days, full scope) — supersedes PRD §10's duration/status columns
├── manual_steps.md                     — account setup + installation checklist (free-tier plan)
├── PRODUCTION_PLAN.md                  — Oracle VM + Cloudflare setup detail
├── RECOVERY.md                         — disaster recovery, Postgres tuning, Argon2id params
├── VALKEY_SETUP.md                     — Valkey config, testing, monitoring
├── PAID_DEPLOYMENT_PLAN.md             — researched fallback if free tier ever proves insufficient (not active)
└── tasks.md                            — the session-by-session build plan this repo is following
```

**On `design_html_files/` and `reference_feature_code/`:** empty as of
this commit — the team fills these in as design mockups and reference
implementations become available. Check them before building any UI or
feature that might already have a design reference or prior
implementation to reuse (see `universal_prompt.md`'s "Understand the
Project Before Coding" section) — an empty folder here means nothing's
been added yet, not that checking is optional.

## Team

Debansu and Sarthak, B.Tech CSE Batch 2025, Silicon University. Two staff
accounts (`staff_role='developer'`) are the only privileged DB
credentials — see `docs/SACD.md` §1/§3.
