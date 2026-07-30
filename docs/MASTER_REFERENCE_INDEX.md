# MASTER_REFERENCE_INDEX.md — SiliconInduction Navigation Map

**Purpose:** Replaces physical file-splitting. Task sessions read only the
line ranges they need from the monolithic schema/PRD files, instead of
loading the entire document. Built from `SiliconInduction_DB_Schema_v4_2.md`
(2,055 lines, content is v4.3 as of 2026-07-24 — filename unchanged, see
the doc's own version header) and `SiliconInduction_PRD_v1_7.md` (862 lines).

**Built:** Session 4, 2026-07-19. **Regenerated 2026-07-24 (twice — once
after the documentation-review fix pass, again after merging `decisions.md`'s
v4.3 schema revision).** Every line number below was re-extracted fresh via
`grep -n` against the current files, not patched by estimation.

**⚠ Schema status:** the schema doc's content (`SiliconInduction_DB_Schema_v4_2.md` — filename unchanged) is v4.3 as of 2026-07-24, applying `decisions.md`'s Faculty Advisor Group restructuring, programs rebuild, and related changes (ADR-026–054). **This is the actual mainline now — not a separate working revision.** (Corrected 2026-07-24 — this note previously said v4.3 was "the team's working next revision," separate from a v4.2 mainline; that was accurate right up until the merge happened the same day, and this note simply wasn't updated afterward, the same gap `_BRIEFING.md` had before it was caught.) **Still pending institute confirmation** — the institute hasn't explicitly signed off, but the team is proceeding rather than waiting (project owner's call, not a technical one). If institute feedback ever requires changes to `faculty_advisor_groups`/`programs`/etc., that's a real rework risk against everything built since this merge, not just a documentation update.

**⚠️ Read this before using Section 3:** the PRD's `§5.x` and `§7.x`
subsections are **not in numeric order in the physical file** — §5.18,
§5.15, §5.19, §5.16, §5.17 appear (in that order) between §5.10 and §5.11,
and §7.5/§7.9 are out of sequence too. **Always use the line numbers below,
never assume "§5.12 comes right after §5.11 in the file."**

---

## Section 1 — Foundational Reference Block

*Everything every task session needs regardless of which feature it's
working on. Reference this block in every session's first message instead
of re-deriving it.*

### Deployment Stack Summary
```
Compute:      Institute-provided server [changed 2026-07-26, ADR-055 —
              was Oracle Cloud ARM VM (4 OCPU/24GB/Hyderabad); Oracle's
              credit-card signup requirement was a hard blocker. Specs/
              OS/access/network policy pending institute IT — do not
              assume the old specs transfer]
Runtime:      Docker Compose
Database:     PostgreSQL 16-alpine (silicon_app)
Pool:         PgBouncer, transaction mode, 500 client → 20 real connections
Cache/Nonce:  Valkey 9-alpine (self-hosted, free — never a paid Redis service)
Backend:      Bun + Hono
ORM:          Drizzle ORM ^0.29 / Drizzle Kit ^0.20
Dashboards:   React (Vite) — Admin + Faculty Incharge
Tunnel:       Cloudflare Tunnel
Storage:      Firebase Cloud Storage (asia-south1 / Mumbai — kept here
              deliberately; Google Cloud has no Hyderabad region)
Notifications:Firebase FCM (Mumbai)
AI:           Gemini 3.5 Flash, free tier [corrected 2026-07-19 from
              Gemini 1.5 Flash, shut down — see context.md §20]
CMS:          Strapi v5 CE, separate silicon_cms DB, no cross-DB FK
Cost:         $0/month, 100% free tier (confirmed 2026-07-19 — no Railway
              or other paid hosting; see context.md §20.2)
```
Full detail: `_BRIEFING.md` "Deployment Stack" section, `context.md` §2/§19/§20.

### DB Role Hierarchy
Referenced in schema doc §7 (Column-Level Privileges, lines 1769–1781):
`app_role` (default, most restricted) < `notif_service_role` (fcm_token
read access) < `admin_role` (student_id on questions, correct_option_id
on quiz_questions) < `developer_role` (staff table writes). `import_role`
(added 2026-07-24) is a separate, narrower role for the bulk-import worker
only — not part of this ladder, see schema §7 and TAD.md §3.

### PgBouncer Constraint (critical — affects every migration)
**Never use SEQUENCE-based PKs.** Transaction-mode PgBouncer is
incompatible with SEQUENCE PKs across pooled connections. Every table
uses `UUIDv7` (`gen_uuidv7()` or `gen_random_uuid()`) instead. This
applies to all 67 active tables without exception — if a Session 10
Drizzle file ever defines a `serial`/`bigserial` PK, that's a bug.

### Firebase Storage Path Conventions
```
/modules/           — Strapi module resources (still live — file_upload_policies
                      itself lists /modules/ as a current example)
/maps/               — campus floor plan SVGs (campus_floor_assets)
/speakers/           — speaker avatars
/clubs/logos/        — club logos
/clubs/banners/      — club banners
/import-export/      — data_import_jobs uploaded files
```
Region: `asia-south1` (Mumbai). Bucket env var: `FIREBASE_STORAGE_BUCKET`.

### Drizzle Kit Rules
- 12 schema files (see Section 2 table below for exact table→file mapping)
- No SEQUENCE PKs (see PgBouncer constraint above)
- Migrations live in `db/migrations/`
- File list and per-file table assignments: `tasks.md` Session 10 section

### Column-Level Privilege Summary (6 as of 2026-07-24 — schema lines 1769–1781)
| Column/Table | Table | Restriction |
|---|---|---|
| fcm_token | users | REVOKE SELECT FROM app_role; GRANT to notif_service_role only |
| staff_role | staff | REVOKE INSERT/UPDATE FROM app_role; developer_role only |
| student_id | questions | REVOKE SELECT FROM app_role; GRANT admin_role (prevents Q&A deanonymization) |
| correct_option_id | quiz_questions | REVOKE SELECT FROM app_role; GRANT admin_role (server-side scoring only) |
| password_hash | users | REVOKE UPDATE FROM import_role specifically (not app_role, which needs it for legitimate password change/reset) |
| (whole table) | antiragging_reports | REVOKE SELECT FROM app_role entirely (v4.3, ADR-040/048) — visibility restricted to staff_role='admin' at the app layer |

### ENUM Complete List
29 active ENUMs (v4.3 — was 28). Full list with values: schema doc lines 82–121.
Retired: `user_role` (v4.0), `location_type` (v4.0), `recurrence_type` (v4.2), `dept_code` (v4.3).

### SIC Format Rule (never violate)
Student Identification Code — opaque institute-assigned username (e.g.
`24BCSH86`). **Never parsed by the app.** Treat as an opaque string always,
in every layer (frontend, backend, DB). Full detail: context.md §13,
`_GLOSSARY.md` "SIC" entry. (v4.3 adds an optional `users.email` for
contact/notification only — does not change this rule, ADR-034.)

---

## Section 2 — Schema Line Map

*Source: `SiliconInduction_DB_Schema_v4_2.md`, 2,055 lines total (content
v4.3). Re-extracted 2026-07-24 via direct grep against the current file —
do not reuse any pre-2026-07-24 numbers, they no longer apply; the schema
doc grew substantially from both the documentation-review fix pass and
the decisions.md v4.3 merge.*

### Top-Level Sections
| Section | Lines |
|---|---|
| Document Notes | 17–31 |
| §1 Schema Overview | 32–81 |
| §2 ENUM Types (29 active) | 82–121 |
| §3 Table Definitions | 122–1445 |
| §4 Complete Index Reference | 1446–1587 |
| §5 Foreign Key Reference Map | 1588–1692 |
| §6 Triggers & Computed Behaviors | 1693–1768 |
| §7 Column-Level Privileges | 1769–1781 |
| §8 Migration Notes (v3.7→v4.0 through v4.2→v4.3) | 1782–1995 |
| §9 ADR Reference | 1996–2055 (EOF) |

### Group ① Identity & Auth — §3.1, lines 124–309
| Table | Line |
|---|---|
| users (base table, gains email v4.3/ADR-034) | 126 |
| students | 145 |
| teachers (gains is_advisor_head, drops employee_id — v4.3) | 166 |
| guests | 188 |
| staff | 203 |
| programs (REBUILT v4.3 — degree/branch replace program_code/dept_code/parent_id) | 223 |
| refresh_tokens | 276 |
| role_change_audit | 289 |
| password_reset_tokens ◇ (deferred) | 302 |

### Group ② Sub-roles & Relationships — §3.2, lines 310–393
| Table | Line |
|---|---|
| faculty_advisor_groups ◆ (v4.3 — REPLACES faculty_advisories + student_mentors, ADR-026) | 312 |
| class_representatives | 345 |
| event_volunteers | 359 |
| ~~student_field_edit_permissions~~ REMOVED v4.2 (ADR-016) | 373 |
| semester_advance_log | 377 |

*(faculty_advisories, student_mentors ARCHIVED v4.3 — renamed `_archive`,
frozen, not app-referenced, no longer listed as active tables here.)*

### Group ③ Campus Structure — §3.3, lines 394–554
| Table | Line |
|---|---|
| campus_nodes (gains description — v4.3/ADR-039) | 399 |
| campus_floor_nodes | 415 |
| campus_floor_assets | 431 |
| campus_edges | 447 |
| campus_floor_edges | 464 |
| campus_edge_preferences | 478 |
| campus_floor_edge_costs | 489 |
| campus_edge_shapes | 496 |
| campus_floor_edge_shapes | 503 |
| campus_floor_permissions | 510 |
| campus_locked_routes | 517 |
| campus_resume_nav | 528 |
| campus_route_optimizations | 542 |

### Group ④ Induction Events — §3.4, lines 555–686
| Table | Line |
|---|---|
| events (gains mode, primary_location_id renamed — v4.3) | 557 |
| ~~event_schedules~~ / ~~event_instances~~ REMOVED v4.2 (ADR-017) | 580 |
| attendance | 588 |
| session_feedback | 610 |
| speakers | 623 |
| event_speakers | 638 |
| event_documents | 646 |
| faculty_advisor_group_rooms ◆ (new v4.3, ADR-031) | 667 |

### Group ⑤ QnA — §3.5, lines 687–773
| Table | Line |
|---|---|
| qna_boards | 689 |
| questions | 712 |
| question_votes | 730 |
| question_answers (ACTIVATED v4.2, ADR-018) | 738 |
| question_answer_votes (ACTIVATED v4.2, ADR-018) | 755 |

### Group ⑥ Content & CMS Bridge — §3.6, lines 774–931
| Table | Line |
|---|---|
| content_progress | 776 |
| content_access_log | 794 |
| cms_permissions | 815 |
| cms_submissions | 829 |
| announcements (v4.3 retargets to faculty_advisor_group_id, ADR-029) | 843 |
| notification_log | 879 |
| notifications | 892 |
| notification_preferences | 909 |
| static_content_versions | 920 |

### Group ⑦ Community — §3.7, lines 932–967
| Table | Line |
|---|---|
| clubs (drops program_id — v4.3/ADR-038) | 934 |
| club_members | 955 |

### Group ⑧ AttendX — §3.8, lines 968–1091
| Table | Line |
|---|---|
| attendx_sessions (chk_session_mode relaxed v4.3/ADR-051; retargeted to faculty_advisor_group_id/ADR-029) | 970 |
| attendx_nonce_log | 1022 |
| attendx_disputes | 1032 |
| attendx_overrides | 1048 |
| attendx_scan_summary | 1060 |
| session_display_grants | 1077 |

### Group ⑨ Quiz — §3.9, lines 1092–1179
| Table | Line |
|---|---|
| quiz_questions | 1096 |
| quiz_sessions | 1113 |
| quiz_session_questions | 1133 |
| quiz_participants | 1150 |
| quiz_answers | 1163 |

### Group ⑩ System & Admin — §3.10, lines 1180–1318
| Table | Line |
|---|---|
| app_versions | 1182 |
| app_feedback | 1195 |
| direct_messages (recipient_id retargeted v4.2, ADR-020/Gap A) | 1215 |
| data_import_jobs | 1233 |
| file_upload_policies | 1252 |
| induction_marks | 1262 |
| antiragging_reports ◆ (new v4.3, ADR-040/048) | 1282 |
| ai_query_log ◆ (promoted from deferred v4.3, ADR-037) | 1302 |

### Group ⑪ Deferred / Future — §3.11, lines 1319–1445
| Table | Line |
|---|---|
| user_points ◇ | 1336 |
| point_events ◇ | 1344 |
| ai_conversations ◇ | 1354 |
| password_reset_tokens ◇ (duplicate ref, see also line 302) | 1366 |
| class_attendance_sessions ◇ | 1378 |
| class_attendance_records ◇ | 1393 |
| floor_assistant_alerts ◇ | 1404 |
| user_passkeys ◇ | 1417 |
| class_enrollment_cache ◇ | 1430 |

**Table count check:** 67 active tables (Group①:8, ②:4, ③:13, ④:7, ⑤:5,
⑥:9, ⑦:2, ⑧:6, ⑨:5, ⑩:8 — sums to 67). Deferred: 10 (Group①:1 +
Group⑪:9). Archived (not counted in either): 2
(faculty_advisories_archive, student_mentors_archive).

---

## Section 3 — PRD Line Map

*Source: `SiliconInduction_PRD_v1_7.md`, 862 lines total (was 854 before
the v4.3 propagation pass — §5.18 grew substantially). Re-extracted
2026-07-24. **Physical file order**, NOT numeric §-order — see the
warning at the top of this document.*

| Section | Lines |
|---|---|
| §1 Executive Summary | 23–31 |
| §2 Problem Statement (+ §2.1, §2.2) | 32–49 |
| §3 Goals & Success Metrics (+ §3.1, §3.2) | 50–72 |
| §4 Users & Roles | 73–89 |
| §5.1 Auth | 92–104 |
| §5.2 Home Dashboard | 105–117 |
| §5.3 Campus Navigation | 118–135 |
| §5.4 Live Q&A (WebSocket) | 136–149 |
| §5.5 Announcements | 150–169 |
| §5.6 Induction Modules (CMS) | 170–186 |
| §5.7 Student Clubs | 187–204 |
| §5.8 Admin Panel | 205–217 |
| §5.9 AttendX | 218–234 |
| §5.10 Session Feedback Gate | 235–245 |
| §5.18 Student Mentor System & Advisor Group Attendance (rewritten 2026-07-24 for v4.3 — grew from 21 to 28 lines) ⚠ out of numeric order | 246–273 |
| §5.15 Live Quiz Sessions ⚠ out of numeric order | 274–287 |
| §5.19 Event Documents ⚠ out of numeric order | 288–301 |
| §5.16 Event Scheduling (v1.4: describes the REMOVAL of event_schedules/event_instances, ADR-017) ⚠ out of numeric order | 302–312 |
| §5.17 Sub-role System | 313–327 |
| §5.11 Admin Dashboard (React Vite, Staff Access Only) | 328–343 |
| §5.12 Faculty Incharge & Advisor Dashboard | 344–361 |
| §5.13 Guest User Access | 362–371 |
| §5.14 AI Features (FUTURE, Phase 8 — corrected 2026-07-24, this section previously said Phase 7; PRD §10's own table has always had AI Features at Phase 8) | 372–381 |
| §6.1 Technology Choices & Rationale | 382–407 |
| §6.2 Deployment Architecture | 408–415 |
| §6.3 Database Schema Overview | 416–434 |
| §7 API Endpoint Summary | 435–438 |
| §7.1 Auth Endpoints (incl. PATCH /users/me/password) | 439–451 |
| §7.2 User Endpoints | 452–465 |
| §7.3 Events, Questions, Announcements, Locations, Clubs, Modules | 466–501 |
| §7.4 AttendX & Feedback Endpoints | 502–515 |
| §7.6 Quiz Endpoints | 516–531 |
| §7.7 Event Scheduling Endpoints — REMOVED in v1.4 (stub only) | 532–535 |
| §7.8 System & Admin Endpoints | 536–550 |
| §7.5 Dashboard-Specific Endpoints ⚠ out of numeric order | 551–571 |
| §7.9 Staff Management Endpoints | 572–579 |
| §8 Non-Functional Requirements (+ §8.1–8.4) | 580–647 |
| §9 Screen Inventory | 648–685 |
| §10 Development Phases | 686–702 |
| §11 Out of Scope for v1 | 703–720 |
| §12 Constraints & Assumptions (+ §12.1, §12.2) | 721–760 |
| §13 Risks & Mitigations | 761–778 |
| §14 Design System (+ §14.1–14.3) | 779–826 |
| §15 Glossary | 827–862 (EOF) |

---

## Section 4 — Feature Cross-Reference

*For each feature per tasks.md's session plan (15 original + Anti-Ragging
Reporting, added v4.3 — see below). Schema/PRD line ranges pulled from
Sections 2/3 above. Valkey namespaces from `_TRACKER.md`.*

### Auth
```
Schema lines: 124–309 (Group ①, all 9 tables — users gains email, v4.3)
PRD lines: 92–104 (§5.1), 439–451 (§7.1 endpoints, incl. password
           change), 73–89 (§4 roles)
Tables involved: users, students, teachers, staff, guests,
                 refresh_tokens, role_change_audit, programs
ADRs: ADR-001 (SIC not email), ADR-006 (password reset deferred),
      ADR-015 (staff user type), ADR-034 (users.email, v4.3)
Valkey namespaces: auth:role:{user_id}, auth:lockout:{ip},
                   auth:refresh:{token_hash}
Build phase: Session 12 (first feature)
Dependencies: none (first feature)
```

### Campus Navigator
```
Schema lines: 394–554 (Group ③, all 13 tables — campus_nodes gains
              description, v4.3/ADR-039)
PRD lines: 118–135 (§5.3)
Tables involved: campus_nodes, campus_floor_nodes, campus_floor_assets,
                 campus_edges, campus_floor_edges, campus_edge_preferences,
                 campus_floor_edge_costs, campus_edge_shapes,
                 campus_floor_edge_shapes, campus_floor_permissions,
                 campus_locked_routes, campus_resume_nav,
                 campus_route_optimizations, teachers (office_node_id FK)
ADRs: ADR-039 (campus_nodes.description, v4.3)
Valkey namespaces: none registered (pathfinding is compute, not cached)
Build phase: not yet scheduled in tasks.md Sessions 3–12
Dependencies: Auth (for user_id on campus_resume_nav/campus_locked_routes)
```

### CMS/Modules
```
Schema lines: 776–842 (Group ⑥, content_progress/content_access_log/
              cms_permissions/cms_submissions only — announcements/
              notifications are a separate feature entry below)
PRD lines: 170–186 (§5.6)
Tables involved: content_progress, content_access_log, cms_permissions,
                 cms_submissions
ADRs: none dedicated
Valkey namespaces: none registered
Build phase: not yet scheduled
Dependencies: Auth, Strapi service running
```

### Announcements (+ direct_messages, Gap A/B)
```
Schema lines: 843–878 (announcements + notification_log), 892–919
              (notifications, notification_preferences), 1215–1232
              (direct_messages)
PRD lines: 150–169 (§5.5), 502–515 (§7.4 partial — feedback), 536–579
           (§7.8/§7.5/§7.9 — admin/dashboard endpoints incl. messaging)
Tables involved: announcements (faculty_advisor_group_id, v4.3/ADR-029),
                 notification_log, notifications,
                 notification_preferences, direct_messages
ADRs: ADR-020 (direct_messages retargeted, Gap A), ADR-021
      (announcements advisory_group, Gap B), ADR-029 (retargeted to
      faculty_advisor_group_id, v4.3)
Valkey namespaces: none registered
Build phase: not yet scheduled
Dependencies: Auth, faculty_advisor_groups (for advisory_group resolution)
```

### Live Q&A
```
Schema lines: 687–773 (Group ⑤, all 5 tables)
PRD lines: 136–149 (§5.4)
Tables involved: qna_boards, questions, question_votes, question_answers,
                 question_answer_votes
ADRs: ADR-014 (qna_boards model), ADR-018 (question_answers activated)
Valkey namespaces: qna:upvotes:{question_id}, qna:session:{event_id}:live,
                   qna:ratelimit:upvote:{user_id}, qna:pubsub:{board_id}
Build phase: not yet scheduled
Dependencies: Auth, Events (for board_type='event' boards)
```

### AttendX (+ Feedback Gate + Student Mentor Attendance + Faculty Advisor Groups)
```
Schema lines: 968–1091 (Group ⑧, all 6 tables), 310–344
              (faculty_advisor_groups — Group ②), 667–686
              (faculty_advisor_group_rooms — Group ④)
PRD lines: 218–234 (§5.9), 235–245 (§5.10 Feedback Gate), 246–273
           (§5.18 Faculty Advisor Group/Student Mentor — rewritten for
           v4.3; note: physically appears out of numeric order)
Tables involved: attendx_sessions, attendx_nonce_log, attendx_disputes,
                 attendx_overrides, attendx_scan_summary,
                 session_display_grants, faculty_advisor_groups,
                 faculty_advisor_group_rooms
ADRs: ADR-012 (configurable dispute window), ADR-019 (chk_session_mode),
      ADR-026 (faculty_advisor_groups replaces faculty_advisories/
      student_mentors), ADR-029 (retargeted to group), ADR-031 (room
      allocation), ADR-045 (one group per teacher per year), ADR-051
      (chk_session_mode relaxed for group-within-event)
Valkey namespaces: attendx:nonce:{sid}:{nonce}, attendx:session:{sid}:state,
                   attendx:device:{sid}:{hash}, attendx:session:{id}:failures,
                   attendx:session:{id}:response_ms
Build phase: not yet scheduled (Sessions 3-12 only get through Auth)
Dependencies: Auth, Events (for event-linked sessions)
Open items: staff live-QR access design (BUSINESS_LOGIC.md §4.2) — open.
  Mentor-revocation cascade: RESOLVED, trg_fa_group_mentor_revoke_grants
  in schema §6.
```

### Clubs
```
Schema lines: 932–967 (Group ⑦, both tables — clubs drops program_id, v4.3)
PRD lines: 187–204 (§5.7)
Tables involved: clubs, club_members
ADRs: ADR-038 (clubs.program_id dropped, v4.3)
Valkey namespaces: none registered
Build phase: not yet scheduled
Dependencies: Auth
```

### Live Quiz
```
Schema lines: 1092–1179 (Group ⑨, all 5 tables)
PRD lines: 274–287 (§5.15 — note: physically appears out of numeric
           order), 516–531 (§7.6 endpoints)
Tables involved: quiz_questions, quiz_sessions, quiz_session_questions,
                 quiz_participants, quiz_answers
ADRs: ADR-052 (confirmed group-wise reporting only, no per-group
      parallel sessions, v4.3)
Valkey namespaces: NONE REGISTERED YET — register before implementing.
Build phase: not yet scheduled
Dependencies: Auth, Events (optional link), Event Documents (optional
              link via event_document_id)
```

### Admin Dashboard
```
Schema lines: (cross-cutting — reads from most groups, no dedicated tables)
PRD lines: 328–343 (§5.11 — note: physically appears after §5.17,
           out of numeric order)
Tables involved: cross-cutting (users/students/teachers/staff for user
                 mgmt, attendx_* for oversight, announcements for posting)
ADRs: ADR-015 (staff-only access to this dashboard)
Valkey namespaces: none dedicated
Build phase: not yet scheduled
Dependencies: Auth, most other features (reads across the board)
```

### Faculty Dashboard
```
Schema lines: (cross-cutting — no dedicated tables; reads clubs, events,
              attendx_sessions, faculty_advisor_groups, event_documents)
PRD lines: 344–361 (§5.12 — Faculty Incharge & Advisor Dashboard)
Tables involved: cross-cutting
ADRs: none dedicated
Valkey namespaces: none dedicated
Build phase: not yet scheduled
Dependencies: Auth, Clubs, AttendX, Event Documents
```

### Guest Access
```
Schema lines: 188–202 (guests table, Group ①)
PRD lines: 362–371 (§5.13)
Tables involved: guests, users (base)
ADRs: none dedicated
Valkey namespaces: reuses auth:* namespaces
Build phase: not yet scheduled
Dependencies: Auth
```

### Event Documents
```
Schema lines: 646–666 (event_documents, Group ④)
PRD lines: 288–301 (§5.19 — note: physically appears out of numeric
           order)
Tables involved: event_documents, events, content_access_log (for
                 download tracking), quiz_sessions (optional link via
                 event_document_id)
ADRs: none dedicated
Valkey namespaces: none registered
Build phase: not yet scheduled
Dependencies: Auth, Events
```

### Content Access Tracking
```
Schema lines: 794–814 (content_access_log, Group ⑥)
PRD lines: (no dedicated §5.x section — covered within §5.6 CMS,
           170–186, and referenced in §5.19 Event Documents, 288–301)
Tables involved: content_access_log
ADRs: none dedicated
Valkey namespaces: none registered
Build phase: not yet scheduled
Dependencies: Auth, CMS/Modules or Event Documents (whichever content
              type is being tracked)
```

### Induction Marks
```
Schema lines: 1262–1281 (induction_marks, Group ⑩)
PRD lines: (no dedicated §5.x section — referenced in §7.8 System &
           Admin Endpoints, 536–550)
Tables involved: induction_marks, students, quiz_sessions (score source)
ADRs: none dedicated
Valkey namespaces: none registered
Build phase: not yet scheduled
Dependencies: Auth, AttendX (attendance_pts source), Live Quiz (mcq_pts
              source)
```

### App Feedback
```
Schema lines: 1195–1214 (app_feedback, Group ⑩)
PRD lines: (no dedicated §5.x section — referenced in §7.8, 536–550)
Tables involved: app_feedback
ADRs: none dedicated
Valkey namespaces: feedback:ratelimit:{user_id}
Build phase: not yet scheduled
Dependencies: Auth
```

### Anti-Ragging Reporting ◆ (new v4.3 — not part of the original 15-feature list)
```
Schema lines: 1282–1301 (antiragging_reports, Group ⑩)
PRD lines: none dedicated yet — mentioned only in decisions.md (ADR-040/
           048/050); PRD update not yet done, worth adding a §5.x entry
           when this feature is scheduled
Tables involved: antiragging_reports
ADRs: ADR-040 (table added, flagged for institute/policy review),
      ADR-048 (staff_role='admin' visibility for now), ADR-050
      (informational page is separate CMS content, not this table)
Valkey namespaces: none registered
Build phase: not yet scheduled
Dependencies: Auth
Note: flagged for institute/policy review given its regulatory weight
      (UGC anti-ragging regulations) — confirm the committee process
      alongside whoever owns it before treating this as build-ready,
      not just schema-ready.
```

---

## Section 5 — ADR Index

*Status key: [FILE: path] = standalone file exists. [PENDING FILE] =
decision documented but no standalone file yet (Session 7 territory —
now scoped to all 18 missing files, not just the original 8, per
_BRIEFING.md Q-1 resolved 2026-07-24).*

```
ADR-001: SIC not email [FILE: decisions/adr_001_auth_username.md]
ADR-002: Biometric removed [FILE: decisions/adr_002_biometric_drop.md]
ADR-003: Oracle Cloud VM not college server, Hyderabad region [FILE: decisions/adr_003_oracle_cloud_vm.md — SUPERSEDED by ADR-055, 2026-07-26]
ADR-004: Valkey not Redis [FILE: decisions/adr_004_valkey_not_redis.md]
ADR-005: Firebase Storage not S3/Drive [FILE: decisions/adr_005_firebase_storage.md]
ADR-006: Password reset deferred [FILE: decisions/adr_006_password_reset_deferred.md]
ADR-007: Biometric hash never stored [FILE: decisions/adr_007_no_biometric_hash.md]
ADR-008: users split (CTI pattern) [FILE: decisions/adr_008.md]
ADR-009: [FILE: decisions/adr_009.md]
ADR-010: Developer role flag [FILE: decisions/adr_010.md — SUPERSEDED by ADR-015]
ADR-011: [FILE: decisions/adr_011.md]
ADR-012: Configurable dispute window [FILE: decisions/adr_012.md]
ADR-013: [FILE: decisions/adr_013.md]
ADR-014: qna_boards model [FILE: decisions/adr_014.md]
ADR-015: Staff user type (supersedes ADR-010) [FILE: decisions/adr_015_staff_user_type.md]
ADR-016: student_field_edit_permissions removed [FILE: decisions/adr_016_student_field_edit_removed.md; schema doc §9, line 2015]
ADR-017: event_schedules/event_instances removed [FILE: decisions/adr_017_event_schedules_removed.md; schema doc §9, line 2016]
ADR-018: question_answers/question_answer_votes activated [FILE: decisions/adr_018_question_answers_activated.md; schema doc §9, line 2017]
ADR-019: attendx_sessions.chk_session_mode added [FILE: decisions/adr_019_chk_session_mode.md; schema doc §9, line 2018]
ADR-020: direct_messages.recipient_id retargeted [FILE: decisions/adr_020_direct_messages_retargeted.md; schema doc §9, line 2019]
ADR-021: announcements advisory_group (Gap B) [FILE: decisions/adr_021_announcements_advisory_group.md; schema doc §9, line 2020]
ADR-022: AI model — Gemini 3.5 Flash [FILE: decisions/adr_022_gemini_model.md; schema doc §9, line 2021; _BRIEFING.md Key Decisions]
ADR-023: Hosting platform — free tier only [FILE: decisions/adr_023_free_tier_hosting.md; schema doc §9, line 2022; _BRIEFING.md Key Decisions]
ADR-024: uq_one_official_answer constraint added [FILE: decisions/adr_024_official_answer_constraint.md; schema doc §9, line 2023]
ADR-025: trg_student_mentors_revoke_grants added [FILE: decisions/adr_025_mentor_revocation_trigger.md; schema doc §9, line 2024 — reworked same day into trg_fa_group_mentor_revoke_grants, see ADR-026]
ADR-026: faculty_advisor_groups replaces faculty_advisories+student_mentors [FILE: schema doc §9, line 2025 — full rationale in decisions.md]
ADR-027: FK by id not group_name [FILE: schema doc §9, line 2026]
ADR-028: Reassignment history in role_change_audit [FILE: schema doc §9, line 2027]
ADR-029: attendx_sessions/announcements retargeted to group [FILE: schema doc §9, line 2028]
ADR-030: Legacy data archived not force-migrated [FILE: schema doc §9, line 2029]
ADR-031: faculty_advisor_group_rooms dedicated table [FILE: schema doc §9, line 2030]
ADR-032: teachers.is_advisor_head added [FILE: schema doc §9, line 2031]
ADR-033: teachers.employee_id dropped [FILE: schema doc §9, line 2032]
ADR-034: users.email added [FILE: schema doc §9, line 2033]
ADR-035: Superseded by ADR-043 [FILE: schema doc §9, line 2034]
ADR-036: events.mode added [FILE: schema doc §9, line 2035]
ADR-037: ai_query_log promoted to active [FILE: schema doc §9, line 2036]
ADR-038: clubs.program_id dropped [FILE: schema doc §9, line 2037]
ADR-039: campus_nodes.description added [FILE: schema doc §9, line 2038]
ADR-040: antiragging_reports added, flagged for review [FILE: schema doc §9, line 2039]
ADR-041: Self-service password change confirmed [FILE: schema doc §9, line 2040]
ADR-042: Admin/developer password reset confirmed [FILE: schema doc §9, line 2041]
ADR-043: programs rebuilt around degree+branch [FILE: schema doc §9, line 2042]
ADR-044: dept_code dropped entirely [FILE: schema doc §9, line 2043]
ADR-045: One faculty_advisor_groups row per teacher/year [FILE: schema doc §9, line 2044]
ADR-046: events.mode confirmed no hybrid [FILE: schema doc §9, line 2045]
ADR-047: Password reset logging confirmed [FILE: schema doc §9, line 2046]
ADR-048: Anti-Ragging visibility — staff admin for now [FILE: schema doc §9, line 2047]
ADR-049: events.meeting_url not needed [FILE: schema doc §9, line 2048]
ADR-050: Anti-Ragging info page — CMS content [FILE: schema doc §9, line 2049]
ADR-051: chk_session_mode relaxed for group-within-event [FILE: schema doc §9, line 2050]
ADR-052: Live Quiz/QnA group-wise reporting only [FILE: schema doc §9, line 2051]
ADR-053: programs.parent_id dropped [FILE: schema doc §9, line 2052]
ADR-054: events.location_id renamed [FILE: schema doc §9, line 2053]
ADR-055: Switch to institute-provided server, supersedes ADR-003 [FILE: decisions/adr_055_institute_server_switch.md; schema doc §9, line 2054 — specs received (Core i3/8GB/256GB), below target but accepted; see the ADR file's Resource Budget Analysis]
ADR-056: Natural-key resolution for bulk import/manual entry [FILE: decisions/adr_056_natural_key_resolution.md; schema doc §9, line 2055; full mechanism in BUSINESS_LOGIC.md §7.2]
```

**Note (updated 2026-07-26 — this whole block was previously stale for
ADR-001–007, ADR-015, and ADR-016–025):** all of those were marked
`[PENDING FILE]` or `[FILE: schema doc §9 only]` here despite Session 7
(2026-07-24) having already written standalone files for every one of
them. This index simply wasn't updated after Session 7 landed — fixed
now, along with adding ADR-055 and marking ADR-003 superseded.

**Note:** ADR-026–054 originated in a separate chat thread's `decisions.md`
(schema v4.3, applied there to `SiliconInduction_DB_Schema_v4_3_TESTING.md`)
and were renumbered from that document's own ADR-022–050 on 2026-07-24 to
avoid colliding with ADR-022–025 above. Full decision text, including SQL
and rationale beyond the schema doc's §9 summary, lives in `decisions.md`.
**Status: internally decided, not yet institute-confirmed.**

Per `_BRIEFING.md` Q-1 (resolved 2026-07-24): Session 7's scope now covers
all 18 missing ADR files (ADR-001–007, ADR-015–025 non-v4.3, plus
ADR-026–054 if the v4.3 merge is confirmed by then) — source ADR-016
onward from the schema doc's §9 table and §8's migration notes (NOT
context.md, which predates all of ADR-016 onward), and ADR-026–054
specifically from `decisions.md` for full rationale.

---

## Maintenance note

This index is a snapshot. Every line number here is invalidated the moment
someone edits the schema doc or PRD above the point being referenced. This
document has now been regenerated twice in one day (2026-07-24) for
exactly that reason — first after a documentation-review fix pass edited
the schema doc, then again after merging `decisions.md`'s v4.3 schema
revision, which added ~200 lines and moved most table locations. Per
`_MANIFEST.md` Section C's change protocol: whenever either source file
changes, re-run Steps 1–2 of this session's build process (grep
extraction) and update the affected line ranges — do not assume a
previously-correct line number is still correct after an edit upstream of
it, and do not assume "the PRD didn't change much so the schema doc
probably didn't either" — check both independently, every time.
