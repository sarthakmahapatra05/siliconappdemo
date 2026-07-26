# Debansu — Full Professional Skills Bundle
# Usage Guide · Built: 2026-07-04
# ════════════════════════════════════════════════════════════════════

## What's in this bundle

12 production-grade engineering skills split across two categories:

  Bucket 1 — Silicon Induction Production (8 skills)
    Tightly coupled to your specific stack, scale target, and architecture.
    These skills know about AttendX, ADR-001, 1000-1500 concurrent users,
    Oracle Cloud + Cloudflare + Firebase.

  Bucket 2 — General Engineering (4 skills)
    Fully reusable on any serious project. Transfer these to any future
    job, internship, or open-source work.

---

## BUCKET 1 — Silicon Induction Production

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 1. backend-component-generator

PURPOSE: Generate production-ready routes, services, models, and middleware
for your two backend stacks (Hono+Drizzle and Axum+SeaORM).

TRIGGER PHRASES:
  "generate a route for [feature]"
  "scaffold a service for [feature]"
  "create a Hono route for [endpoint]"
  "create an Axum handler for [endpoint]"
  "generate a Drizzle model for [table]"
  "generate a SeaORM entity for [table]"
  "add a migration for [table]"
  "generate the full backend for this contract: [paste contract]"

AUTO-DETECTS your stack from context:
  hono / drizzle-orm in context → generates Hono + Drizzle (TypeScript)
  axum / sea-orm in context     → generates Axum + SeaORM (Rust)

ALWAYS EMITS (safety patterns, no exceptions):
  ✓ Structured logging with correlation IDs (requestId on every log line)
  ✓ Graceful shutdown (SIGTERM handler, closes DB + Valkey cleanly)
  ✓ Startup env validation (fails hard if JWT_SECRET/DATABASE_URL missing)
  ✓ Typed errors mapped to correct HTTP status codes
  ✓ Parameterised queries only (never string-concatenated SQL)
  ✓ Atomic operations where race conditions are possible

PRODUCES (optionally):
  Endpoint Contract — a compact, language-agnostic format you paste into
  flutter-component-generator, react-component-generator, or
  api-docs-generator for real wiring with no guessing.
  Ask for it with: "emit contract" or "generate the contract too"

EXAMPLE WORKFLOW:
  1. "Generate a Hono route for QR attendance scan, emit the contract"
  2. Paste contract into flutter-component-generator:
     "Generate the scan confirmation screen, here's the contract: [paste]"
  3. "Generate tests for this" → test-suite-generator picks up

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 2. flutter-component-generator

PURPOSE: Generate production Flutter components, screens, services, and
Firebase integration for AttendX and Silicon Induction.

TRIGGER PHRASES:
  "generate a Flutter screen for [feature]"
  "generate a Flutter widget for [component]"
  "Flutter service for [API endpoint]"
  "generate the attendance scan screen"
  "add Crashlytics to [component]"
  "add FCM push notifications"
  "generate the QR scanner widget"

ALWAYS APPLIES (10 safety patterns):
  ✓ mounted check before every setState after await
  ✓ Three-state UI: loading / error / content on every async component
  ✓ GoRouter navigation (no direct Navigator.push)
  ✓ Crashlytics error reporting in unexpected catch blocks
  ✓ FCM push notification lifecycle (foreground + background)
  ✓ No PII in Hive local storage (only opaque IDs)

ENDPOINT CONTRACT CONSUMPTION:
  Paste a contract from backend-component-generator alongside the request:
  "Generate the scan result screen, here is the contract: [paste contract]"
  → API wiring generated from the real contract, no placeholder stubs

DESIGN PACKAGE CONSUMPTION:
  Paste a Design Package from design-reference-generator:
  "Generate the hero widget using this design package: [paste package]"
  → Real design tokens used, no hardcoded hex values

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 3. react-component-generator

PURPOSE: Generate production React components for the Silicon Induction
admin dashboard (coordinator views — live attendance, quiz management,
Q&A moderation, leaderboard).

STACK: React + Vite + Tailwind + TanStack Query + Zustand + React Router v6

TRIGGER PHRASES:
  "generate a React component for [feature]"
  "React dashboard page for [feature]"
  "real-time React component for [feature]"
  "React form for [feature]"
  "React table for [feature]"
  "wire this contract into React: [paste contract]"

COMPONENT TYPES (auto-detected):
  Page/Route      → "page", "view", "screen"
  Data Table      → "table", "list", "attendance"
  Real-Time       → "live", "real-time", "WebSocket"
  Form            → "form", "create", "edit"
  Modal/Dialog    → "modal", "dialog", "confirm"
  Dashboard Layout→ "layout", "shell", "sidebar"
  Card/Stat Widget→ "card", "stat", "widget", "metric"
  Toast           → "toast", "notification", "alert"

ALWAYS APPLIES (10 safety patterns):
  ✓ Real exponential backoff + jitter in WebSocket hook
    (prevents thundering herd at 1000-1500 users on server restart)
  ✓ Token refresh + 401 interceptor with concurrent deduplication
    (5 simultaneous 401s → exactly 1 network refresh call)
  ✓ Three-state UI: loading / error / content
  ✓ Error Boundary on every page-level component tree
  ✓ Code splitting: React.lazy + Suspense per route
  ✓ Accessible HTML: semantic elements, aria-live on live regions

VALIDATED: 12/12 real runtime tests pass (useWebSocket exponential
backoff, token refresh deduplication, component rendering in jsdom).
Proof artifacts in validation/ inside the skill.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 4. design-reference-generator

PURPOSE: Clone any web design into Flutter, React, Vue, or HTML — with
full design token extraction, animation inventory, and fidelity report.
Supports GitHub repo extraction for public repos.

TRIGGER PHRASES:
  "clone this design: [paste HTML/CSS/JSX]"
  "port this to Flutter: [paste code]"
  "extract the design tokens from this: [paste code]"
  "https://github.com/owner/repo" (triggers Step -1 repo discovery)
  "https://raw.githubusercontent.com/..." (direct file fetch)
  "clone this and emit the design package" (for Flutter/React handoff)

GITHUB REPO EXTRACTION (Step -1):
  Provide any public GitHub URL → downloads zip, classifies files by
  design relevance, negotiates scope (A/B/C/D options), extracts only
  what you confirm. Private repos require direct file upload instead.
  Validated against shadcn-ui/ui (9,751-file real repo).

OUTPUTS (Steps 1-6):
  1. Component Boundary Map
  2. Design Token extraction (colors, spacing, typography, shadows)
  3. Animation Inventory
  4. Full component code in target framework
  5. Fidelity Report (with WCAG 2.1 AA accessibility audit)
  5.5 Design Package (optional, for Flutter/React handoff)

DESIGN PACKAGE HANDOFF:
  "emit the design package" → compact format consumed directly by
  flutter-component-generator or react-component-generator for
  token-accurate generation with no guessing.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 5. deployment-pipeline-guide

PURPOSE: Generate CI/CD pipelines, Docker configs, reverse proxy configs,
and the production readiness checklist for your specific infra.

INFRA: Oracle Cloud VM + Docker + Cloudflare + Firebase + GitHub Actions

TRIGGER PHRASES:
  "generate the GitHub Actions pipeline"
  "set up CI/CD for this project"
  "Docker Compose for production"
  "Nginx config for Silicon Induction"
  "Cloudflare Tunnel config"
  "production readiness checklist"
  "rollback strategy"
  "health check endpoint"

PIPELINE STAGES (auto-generated):
  lint → test gate → build Docker → [build+deploy React frontend] →
  smoke load test → [DB migration] → deploy staging →
  [DB migration] → deploy production (manual approval) →
  health check → auto-rollback on failure

KEY SAFETY FEATURES:
  ✓ DB migration step runs BEFORE image swap (both staging and production)
  ✓ Vite build + Cloudflare Pages deploy for React admin dashboard
  ✓ Startup env validation baked into readiness gate
  ✓ Auto-rollback to last-known-good image on health check failure
  ✓ Nginx vs Cloudflare Tunnel comparison always shown — never silent pick

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 6. load-performance-testing

PURPOSE: Generate k6 load test scripts targeting 1000-1500 concurrent
users. Models real induction day traffic, not generic load patterns.

TRIGGER PHRASES:
  "load test the [endpoint]"
  "can this handle 1500 users?"
  "generate a k6 script for [feature]"
  "test the WebSocket connection ceiling"
  "validate induction day readiness"
  "spike test for QR scanning"
  "quiz fan-out burst test"

SCRIPTS INCLUDED (all node --check validated):
  ramp-up-test.js           — gradual climb to 1500, finds degradation
  spike-test.js             — instant burst (QR scan / answer submission)
  soak-test.js              — 4-hour sustained (catches memory leaks)
  ws-ceiling-test.js        — validates ADR-001 WebSocket claim
  quiz-fanout-burst-test.js — server→client push + answer burst
  qna-upvote-spike-test.js  — contract-derived example

SAFETY BUILT IN:
  env-guard.js   — refuses to run against any non-allow-listed host
  auth-helper.js — per-VU distinct identity + auto JWT refresh

ADR-001 LINK:
  ws-ceiling-test.js directly answers the open question from your
  real-time architecture decision. If ceiling < 1000 → the skill
  states the ADR review trigger has fired and horizontal scaling
  must move from "future option" to "required before launch."

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 7. test-suite-generator

PURPOSE: Generate comprehensive test suites for code produced by
backend-component-generator and flutter-component-generator.

TRIGGER PHRASES:
  "generate tests for this" (paste or reference code)
  "add test coverage for [feature]"
  "unit tests for [service]"
  "integration tests for [endpoint]"
  "add a concurrency test for [atomic operation]"

DEFAULT SCOPE (always comprehensive — not happy-path only):
  ✓ Unit tests      — mocked dependencies, fast
  ✓ Integration     — real test DB, transaction-rollback isolated
  ✓ Contract tests  — deep-validates response against Endpoint Contract
  ✓ Concurrency     — real Promise.all / tokio::join!, proves atomicity

STACKS:
  Hono + Drizzle   → Vitest / Bun test runner
  Axum + SeaORM    → cargo test + tokio::test
  Flutter          → flutter_test + mocktail
  React            → React Testing Library + Vitest + MSW

VALKEY SAFETY:
  afterEach cleans test:* prefixed keys explicitly — transaction
  rollback does NOT undo Valkey writes, a common concurrency test bug.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 8. api-docs-generator

PURPOSE: Generate Markdown docs, OpenAPI 3.0 YAML, and Postman
collections for your API endpoints.

TRIGGER PHRASES:
  "document this API: [paste routes]"
  "generate OpenAPI for this endpoint"
  "generate docs from this contract: [paste Endpoint Contract]"
  "create a Postman collection for these routes"

INPUT MODES (A-E):
  A — Paste route handler code
  B — Upload source files
  C — Plain English description
  D — Mixed
  E — Endpoint Contract (FASTEST — contract IS the spec, no inference)

GENERATES:
  ✓ Markdown with curl examples for every endpoint
  ✓ OpenAPI 3.0 YAML (valid, all $refs resolved)
  ✓ Postman collection JSON
  ✓ Rate limit response headers (429, X-RateLimit-*)
  ✓ Deprecation markers (deprecated: true, x-sunset, x-successor)

---

## BUCKET 2 — General Engineering

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 9. /deep

PURPOSE: Elite reasoning for architecture decisions, security analysis,
complex code generation, and pre-merge review. The hub that all other
skills hand off to for hard decisions.

TRIGGER PHRASES:
  /deep architecture  → structural decision + full ADR
  /deep security      → STRIDE threat model + full attack surface
  /deep code          → production-grade adversarially-checked code
  /deep review        → pre-merge adversarial code review
  /deep swe           → general software engineering first principles

WHEN TO USE /deep vs. other skills:
  Need a route fast?              → backend-component-generator
  Is the nonce service secure?    → /deep security
  How to architect real-time?     → /deep architecture
  Review before merging?          → /deep review

ADR FORMAT now includes:
  ✓ Observability phase — "how will we know this is working/failing?"
  ✓ Load-test constraint field — which k6 script validates this ADR
  ✓ Review trigger — specific measurable condition to revisit

ARCHITECTURE + LOAD-TEST LOOP:
  /deep architecture (ADR) → load-performance-testing (validates claim)
  → bring result back to /deep architecture (supersedes ADR with
    measured constraint if review trigger fired)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 10. db-schema-reviewer

PURPOSE: Audit any PostgreSQL schema across 10 categories. Use before
any migration ships to production.

TRIGGER PHRASES:
  "review my schema: [paste DDL or DBML]"
  "audit this database design"
  "check my indexes"
  "is my RLS configured correctly?"
  "check my PgBouncer pool sizing at 1500 users"
  "does this schema have proper PITR backup set up?"

10 AUDIT CATEGORIES:
  1.  Naming Conventions
  2.  Index Coverage          ← most findings come from here
  3.  ENUM Design
  4.  NULL Safety & Constraints
  5.  Security (RLS)          ← critical for student data
  6.  Performance
  7.  Storage Structure
  8.  General Best Practices
  9.  Backup & PITR           ← advisory, frequently missed
  10. Connection Pool Sizing  ← advisory, critical at 1000-1500 users

OUTPUT: Health score (0-100) + prioritised findings + fix SQL.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 11. bug-audit-checklist

PURPOSE: Adversarial 4-pass code audit — finds bugs that normal code
review and test suites miss.

TRIGGER PHRASES:
  "audit this code: [paste code]"
  "find bugs in this service"
  "security audit this handler"
  "check this for race conditions"
  "what could go wrong with this?"
  "adversarial review before launch"

4-PASS STRUCTURE:
  Pass 1 — Finding identification (10 categories, P0-P3 priority)
  Pass 2 — Fix generation (non-obvious fixes explained)
  Pass 3 — Verification (fixes don't introduce new issues)
  Pass 4 — Summary scorecard

10 ADVERSARIAL CATEGORIES:
  SEC  — auth bypass, injection, IDOR
  NULL — null/undefined/missing fields
  ERR  — unhandled exceptions and error propagation
  LIFE — lifecycle and memory (mounted checks, connection cleanup)
  RACE — race conditions and concurrency bugs
  EDGE — boundary conditions and edge cases
  PERF — performance problems and N+1 queries
  UX   — user experience issues
  INT  — API contract mismatches
  RES  — resilience: what happens when Valkey/DB is slow or down?

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 12. github-readme-generator

PURPOSE: Generate READMEs, SECURITY.md, and CONTRIBUTING.md that look
professional and actually serve their purpose.

TRIGGER PHRASES:
  "generate a README for [project]"
  "create SECURITY.md for this project"
  "generate CONTRIBUTING.md"
  "add a CI status badge to my README"
  "generate docs for: [describe project]"

DEPTH OPTIONS (auto-detected or specify):
  Minimal  — personal/learning projects
  Standard — internship/academic projects
  Full     — open-source or client-facing projects

ALWAYS INCLUDES:
  ✓ CI/CD status badge (wired to actual deploy-pipeline.yml filename)
  ✓ Stack-appropriate technology badges

ON REQUEST:
  ✓ SECURITY.md — responsible disclosure policy + known security controls
  ✓ CONTRIBUTING.md — setup, commit convention, branch strategy, PR process

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 13. observability-config-generator  [BUCKET 1 — Silicon Induction]

PURPOSE: Generate structured log queries, log-based alerting scripts,
Docker log rotation config, and the induction-day operations runbook.
Zero new infrastructure — works entirely from the structured JSON logs
already emitted by backend-component-generator's requestLogger middleware.

TRIGGER PHRASES:
  "set up alerting for Silicon Induction"
  "generate observability config"
  "induction day readiness checklist"
  "set up Discord alerts"
  "log queries for [condition]"
  "how do I know if Valkey is down?"
  "generate the operations runbook"
  "set up log rotation"

WHAT IT GENERATES:
  ✓ Log query library (references/log-query-library.md)
    — 40+ jq one-liners for every diagnostic question:
      error rate, p95 latency, per-endpoint breakdown,
      scan success rate, Valkey errors, DB pool status,
      WebSocket error rate, container resource usage
  ✓ Alerting scripts (scripts/alert-*.sh)
    — 5 cron-scheduled scripts: health check (every 1min),
      error rate (every 5min), latency (every 5min),
      dependencies/Valkey/DB/WS (every 2min),
      disk space (every 15min)
    — All fire to the Discord webhook already configured
      in deployment-pipeline-guide (no new credentials)
    — deploy-alerting.sh installs everything in one command
  ✓ Docker log rotation config (daemon.json + compose additions)
    — prevents disk fill during the 4-hour induction event
  ✓ Induction day runbook (references/induction-day-runbook.md)
    — T-1 day / T-30min / T+0 checklists
    — Incident response for every failure mode:
      QR scans failing, slow loading, WS disconnections,
      Valkey down, DB errors, disk full, planned restart

ALERT THRESHOLDS (calibrated to load-performance-testing k6 values):
  Service down:      health check non-200 × 2 consecutive → RED
  Error rate:        > 1% 5xx in 5 min → YELLOW
  p95 latency:       > 500ms scan / > 1000ms general → YELLOW
  Valkey errors:     any in 2 min → RED
  DB pool:           any pool error in 2 min → YELLOW
  WS failure rate:   > 5% in 5 min → YELLOW
  Disk space:        > 80% used → YELLOW, > 90% → RED

VALIDATED: 5/5 functional tests pass against mock structured logs
  ✅ Error rate detection (3% > 1% threshold correctly triggers)
  ✅ p95 latency calculation from durationMs field
  ✅ Valkey error detection (cache_connection_closed event)
  ✅ DB pool exhaustion detection (jq operator precedence bug fixed)
  ✅ Health check consecutive failure state tracking

DEPLOY IN ONE COMMAND:
  export DISCORD_WEBHOOK_URL="https://discord.com/api/webhooks/..."
  bash /opt/silicon-induction/scripts/deploy-alerting.sh


━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 14. postgresql-query-optimiser  [BUCKET 2 — General Engineering]

PURPOSE: Takes slow query input (EXPLAIN ANALYZE output, raw SQL,
Drizzle/SeaORM query, or a description of slowness) and produces root
cause classification, index recommendations, ORM-native query rewrites,
and a verification EXPLAIN ANALYZE to confirm improvement.

TRIGGER PHRASES:
  "this query is slow"
  "EXPLAIN ANALYZE: [paste output]"
  "optimize this query: [paste SQL or Drizzle]"
  "why is the scan endpoint slow?"
  "sequential scan on [table]"
  "N+1 query in [service]"
  "index this query"

THREE INPUT MODES:
  A — EXPLAIN ANALYZE output (best — most information)
  B — Raw SQL or Drizzle/SeaORM query (generates EXPLAIN command first)
  C — Description only (infers from endpoint + table characteristics)

SIX ROOT CAUSE TYPES:
  RC1 — Missing index (seq scan on filtered column)
  RC2 — Wrong index (exists but not used — column order, type mismatch)
  RC3 — Stale statistics (large estimated vs actual row divergence)
  RC4 — N+1 query pattern (ORM fetching in a loop)
  RC5 — Missing pagination (unbounded result set)
  RC6 — Join order / missing join index

FIXES ALWAYS EMITTED IN:
  ✓ Raw SQL (CREATE INDEX CONCURRENTLY — always, never blocking)
  ✓ Drizzle TypeScript (index() in schema definition)
  ✓ SeaORM Rust (Index::create() in migration)
  ✓ Verification EXPLAIN ANALYZE to run after fix

SILICON INDUCTION CALIBRATION:
  High priority tables: attendance_records (~1500 rows/session),
  qr_nonces (high write volume), qna_questions, game_scores
  Required indexes documented in references/index-patterns.md

VALIDATED: Parser correctly identifies all 3 signals from real
EXPLAIN ANALYZE output (seq scan on 15000 rows, 13500 filtered,
sort spilling to disk 2184kB, 1118ms → ~5ms with composite index)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 15. database-migration-safety-checker  [BUCKET 2 — General Engineering]

PURPOSE: Reviews migration files BEFORE they run. GO/NO-GO verdict
with specific safe alternatives for every NO-GO finding. The safety
gate between drizzle-kit generate and bun run db:migrate in production.

TRIGGER PHRASES:
  "check this migration: [paste SQL or Rust]"
  "is this migration safe to run live?"
  "will this ALTER TABLE block traffic?"
  "can I run this migration without a maintenance window?"
  "adding a column to [table] — is it safe?"
  "dropping a column — what do I need to know?"
  "migration before deploy"

INPUT FORMATS:
  A — Drizzle migration .sql file (from drizzle-kit generate)
  B — SeaORM migration .rs file (from sea-orm-cli)
  C — Raw SQL migration
  D — Description → generates the safe migration pattern

CHECKS PERFORMED:
  ✓ Lock analysis — every DDL classified by lock type and duration
  ✓ Data loss risk — irreversible operations flagged CRITICAL
  ✓ Rollback completeness — down() exists, actually reversible?
  ✓ Zero-downtime compliance — backward-compatible with current image?

SILICON INDUCTION CONTEXT:
  Migrations run BEFORE image swap in deploy-pipeline.yml. An
  AccessExclusiveLock on attendance_records during an active session
  = all QR scans blocked for the lock duration. Any lock >50ms
  during a live event is a visible user-facing failure.

VALIDATED: 8/8 classification tests pass against real Drizzle SQL
patterns — quoted identifiers handled correctly (Drizzle always quotes).

SAFE PATTERN LIBRARY (references/safe-migration-patterns.md):
  All common dangerous operations with Drizzle + SeaORM safe alternatives:
  □ Adding index → always CONCURRENTLY (+ how to run outside transaction)
  □ Adding NOT NULL column → 2-step: nullable first, then constrain
  □ Changing column type → expand-then-contract across deploys
  □ Adding foreign key → NOT VALID then VALIDATE separately
  □ Dropping column → 3-deploy: stop using → comment → drop
  □ Renaming column → trigger-bridge across 4 deploys

---

## HOW THE SKILLS WORK TOGETHER

The skills form a pipeline, not a collection of independent tools.

FULL FEATURE BUILD WORKFLOW:
  1. /deep architecture      → ADR for the structural decision
  2. db-schema-reviewer      → audit new tables before writing code
  3. backend-component-generator → generate route + service + model
                                   → EMITS ENDPOINT CONTRACT
  4. flutter-component-generator → consume contract → Flutter screen
     react-component-generator   → consume contract → React page
  5. api-docs-generator          → consume contract → OpenAPI docs
  6. test-suite-generator        → comprehensive test suite
  7. bug-audit-checklist         → adversarial audit of all output
  8. /deep review                → pre-merge review
  9. load-performance-testing    → validate at scale before launch
  10. deployment-pipeline-guide  → CI/CD pipeline + production deploy

DESIGN-TO-CODE WORKFLOW:
  1. design-reference-generator → clone any design (or GitHub repo)
                                 → EMITS DESIGN PACKAGE
  2. flutter-component-generator → consume package → Flutter component
     react-component-generator   → consume package → React component

ARCHITECTURE VALIDATION LOOP:
  1. /deep architecture      → ADR with load-test constraint field
  2. load-performance-testing → run the k6 script that tests the claim
  3. /deep architecture      → bring result back as hard constraint
                              → supersede ADR if review trigger fired

---

## QUICK TRIGGER REFERENCE

  I want to...                       Use this skill
  ─────────────────────────────────  ────────────────────────────────────
  Generate a backend route/service   backend-component-generator
  Generate a Flutter screen          flutter-component-generator
  Generate a React component         react-component-generator
  Clone any web design               design-reference-generator
  Extract from a GitHub repo         design-reference-generator (GitHub URL)
  Document my API                    api-docs-generator
  Write tests                        test-suite-generator
  Load test at 1500 users            load-performance-testing
  Deploy to production               deployment-pipeline-guide
  Audit my PostgreSQL schema         db-schema-reviewer
  Find bugs adversarially            bug-audit-checklist
  Make an architecture decision      /deep architecture
  Security threat model              /deep security
  Pre-merge code review              /deep review
  Write complex/critical code        /deep code
  Generate a README / SECURITY.md    github-readme-generator
  Set up alerts / log queries        observability-config-generator
  Optimize a slow query              postgresql-query-optimiser
  Check a migration before deploy    database-migration-safety-checker
  Induction day runbook              observability-config-generator

---

## INSTALLATION

  unzip debansu-full-professional-bundle.zip -d /tmp/pro_bundle
  cd /tmp/pro_bundle/skills/
  for f in *.skill; do
    name=$(basename "$f" .skill)
    rm -rf /mnt/skills/user/$name
    mkdir -p /mnt/skills/user/$name
    unzip "$f" -d /mnt/skills/user/$name
  done
  echo "Done"
