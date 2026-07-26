

**SILICON UNIVERSITY  —  B.TECH CSE**

*Debansu  ·  Sarthak*

| SiliconInduction *Smart Campus Induction App* Product Requirements Document  ·  v1.7 |
| :---: |

| Document Type | Product Requirements Document (PRD) |
| :---- | :---- |
| **Project** | SiliconInduction — Smart Campus Induction Application |
| **Institution** | Silicon University, Bhubaneswar, Odisha |
| **Programme** | B.Tech Computer Science Engineering — Batch 2024 |
| **Target Users** | First-year students · Faculty · Faculty Incharge (club/cell) · Admin staff · Volunteers · Guests |
| **Platform** | Android (APK) · React (Vite) Admin Dashboard · React (Vite) Faculty Incharge Dashboard |
| **Version** | 1.7 — Dashboard Framework Consistency: 5 remaining "Next.js" references (§4, §5.11, §5.12, §9, §10) corrected to React (Vite), confirmed as the correct framework by project owner 2026-07-19. Document had been internally inconsistent (mixing both names) since before this session's involvement. |
| **Patched** | 2026-07-24 (in place, version number not bumped) — consolidated fix pass from a full documentation review: merged duplicate Admin/Staff role rows (§4, four roles → seven), fixed stale guest_users/user_role/user_profiles/module_progress references (§4, §5.13, §6.3), reconciled the 500-vs-2000 concurrent-user contradiction (§3.2/§8.1), removed a stale cached Gemini rate-limit figure (§13), corrected unsupported tags-search/tenant_id claims (§5.3, §11), merged duplicate iOS rows (§11), fixed Phase 0 status (§10), added the missing PATCH /users/me/password endpoint (§7.1), and two smaller clarity fixes (§5.8, §7.2). Later the same day: v4.3 terminology propagation (Faculty Advisor Groups, programs rebuild — throughout), V-15's blocked-table list updated for v4.3, and a club-list screen spec fix (§5.7, stale "department" field). Latest pass: §10 Development Phases corrected — Guest Access, Content Access Tracking, and Anti-Ragging Reporting were missing from every phase row; a stale "event scheduling" deliverable removed (that feature doesn't exist, ADR-017); App Feedback and Induction Marks moved out of the "FUTURE/Extras" bucket into required scope (both are core features per tasks.md, not deferred); timeline superseded by `SEVEN_DAY_PLAN.md`. |
| **Status** | Active Development · DB Schema v4.2 |
| **Team** | Debansu  ·  Sarthak |
| **Date** | 19 July 2026 |

# **1\. Executive Summary**

SiliconInduction is a mobile application built for Silicon University to digitise and streamline the annual first-year induction programme. The induction week is the first significant experience new students have with the institution. Currently it is managed through printed schedules, WhatsApp groups, and in-person directions — leading to missed sessions, confusion about room locations, and no centralized channel for official announcements.

SiliconInduction replaces this with three integrated surfaces: a Flutter Android app for students with personalized schedules, campus navigation, live Q\&A, AttendX QR-based attendance, and live quiz sessions; a React (Vite) Admin Dashboard for system-wide management; and a React (Vite) Faculty Incharge Dashboard for club and cell-specific oversight. All three connect to the same Bun backend with role-filtered responses.

| ℹ  Project Context This is a final-year B.Tech project by two CSE students (Debansu, Sarthak) at Silicon University. The deliverable is a working system handed over to the IT department before Induction Day. Infrastructure: Oracle Cloud Always Free ARM VM (4 core/24GB, Hyderabad region — ap-hyderabad-1, $0/month) running Docker Compose, accessed via Cloudflare Tunnel (HTTPS, no open ports). Firebase services (FCM, Cloud Storage, Crashlytics, Analytics) used for push notifications, file storage, and observability — all on Firebase free tier, Mumbai region (asia-south1; Google Cloud has no Hyderabad region, so Mumbai remains the closer of the two available India options). Ongoing monthly cost: $0. Google Play one-time: $25. APK distributed via Firebase App Distribution during testing; Google Play for release. |
| :---- |

# **2\. Problem Statement**

## **2.1  Current State**

Every year, approximately 1,000 new students arrive at Silicon University for a week-long induction programme. The current process has five significant pain points:

| \# | Pain Point | Impact on Students & Staff |
| :---: | ----- | ----- |
| **1** | Paper schedules and WhatsApp updates | Students miss sessions when schedules change. No single source of truth. |
| **2** | No way to find rooms or buildings | New students regularly arrive late to their first CSE class. Faculty spend 20+ minutes per session directing students. |
| **3** | Q\&A during sessions is unmanaged | Large sessions with 200+ students have no structured way to submit or upvote questions. Most questions go unasked. |
| **4** | No central announcement channel | Important updates (room changes, deadline extensions) reach students hours late or not at all. |
| **5** | Club registration is paper-only | Students cannot discover clubs in advance. Sign-up sheets at the Club Fair are chaotic and prone to errors. |

## **2.2  Why Build vs Buy**

Commercial event apps (Whova, Guidebook) charge per-event licensing fees that exceed the department's budget. They also raise data privacy concerns — student data would be stored on vendor-controlled cloud infrastructure. SiliconInduction is self-hosted on Oracle Cloud Always Free infrastructure (no vendor lock-in, no data leaves our control), costs $0/month to run, and is maintainable by IT staff after the development team graduates.

# **3\. Goals & Success Metrics**

## **3.1  Primary Goals**

* Every student can view the real-time induction schedule and receive announcements before a session begins.

* Every student can find any room, building, or facility on campus without asking another person.

* Faculty can moderate live Q\&A sessions with structured question submission and upvoting.

* IT staff can operate, backup, and restart the system without development team assistance.

## **3.2  Measurable Success Criteria**

| Metric | Target | How Measured |
| ----- | ----- | ----- |
| App install rate among new students | \> 80% of batch | Firebase Analytics DAU / Firebase App Distribution install count |
| API response time (p95) | \< 300ms | k6 load test, Grafana dashboard |
| System uptime during induction week | \> 99.5% | Prometheus uptime panel |
| Concurrent users supported | \> 2000 | k6 load test at 2000 VUs (corrected 2026-07-24 — was 500, a stale figure from an earlier/smaller-scale draft never reconciled with this project's actual stated scale of 1,000-2,000 students; §8.1/§8.4 below already used 2000) |
| Announcement delivery time | \< 60 seconds | notification\_log.sent\_at timestamp |
| IT handover: system restarted without dev team | Pass | IT staff session using README only |

# **4\. Users & Roles**

SiliconInduction has seven distinct user roles (corrected 2026-07-24 — previously stated as four, a stale count from an early draft; also merges a duplicate "Admin" row into "Staff" below, since ADR-015 folded admin into the staff\_role model rather than keeping it a separate role). Each role has a different primary job-to-be-done and a different permission set enforced at the API level.

| Role | Volume | Primary Job | Key Permissions |
| ----- | ----- | ----- | ----- |
| **Student** | \~1,000 | Find schedule, navigate campus, ask questions, join clubs, scan attendance | Read events/announcements; submit questions; upvote; attend events; join clubs; AttendX QR scan; submit session feedback |
| **Guest** | Variable | View public content during induction (parents, industry visitors, media) | Public events (published only); public announcements (audience=all); campus navigation read-only. Separate guests table (renamed from guest\_users in v4.0) — no RBAC role, separate auth middleware. |
| **Faculty** | \~50 | Run sessions, post announcements, moderate Q\&A | All student permissions; create events (pending review); post announcements; approve/answer/reject questions; manage own club. Faculty also access AttendX (start sessions, approve overrides). |
| **Faculty Incharge** | \~20 | Manage assigned club/cell via dedicated web dashboard | Same DB role as Faculty. React (Vite) dashboard filters all data to their specific club/cell (WHERE faculty\_incharge = :user\_id). Features: club member management, join request approvals, club announcements, meeting schedule. |
| **Volunteer** | \~20 | Assist with induction logistics, post volunteer-targeted notices | Read all; post announcements to volunteers audience only |
| **Staff (Admin/Developer/IT Support)** | 2–3 | System-level operations, bulk data management, debugging, user/role management, event/content moderation | Separate user\_type='staff'. staff\_role IN ('admin','developer','it\_support'). Admin = all system permissions, publish events, change non-staff user roles, delete content, access admin panel. Developer = full DB + system access, including staff\_role changes themselves (Debansu, Sarthak). Not teachers — dedicated system operators. (Merged 2026-07-24 from a separate, now-removed "Admin" row — see note above.) |
| **Student Mentor** | \~50 | Assist faculty advisor with daily attendance for assigned student group | Student sub-role (not a separate user type). Assigned via faculty\_advisor\_groups.student\_mentor\_id (v4.3 — was a standalone student\_mentors table). Can display QR for group AttendX sessions via session\_display\_grants. Cannot CREATE sessions. |

| ⚠  Role Security Notes Role determined by users.user\_type ENUM ('student','teacher','guest','staff'). Staff (admin/developer/it\_support) are a separate user type — NOT teachers. teachers.is\_admin and teachers.is\_developer have been REMOVED (ADR-015). Admin and developer privileges live in staff.staff\_role with DB-level restriction (REVOKE INSERT/UPDATE FROM app\_role on staff table). Role changes logged to role\_change\_audit. Faculty and Staff accounts are pre-seeded — they do not self-register. Students self-register as user\_type=student only. Sub-roles via context tables: class\_representatives, event\_volunteers, club\_members.role, faculty\_advisor\_groups (v4.3 — was student\_mentors). Content creation permissions: Staff=all; HOD=dept-scoped; Faculty Incharge=club-scoped; Faculty Advisor=advisory-group scoped; Normal Teacher=limited. |
| :---- |

# **5\. Features**

## **5.1  Authentication & Onboarding**

Student accounts use an institute-assigned SIC (Student Identification Code) as their username — e.g. 24BCSH86 for B.Tech CSE students. The SIC is treated as an opaque string; the app never parses it. Batch year, section, and roll number are seeded independently. Login uses SIC (username) + password. Email is optional and not used for authentication. Faculty and Admin accounts are pre-seeded by the development team before Induction Day — they do not self-register. Passwords are hashed with Argon2id (explicit parameters: 64MB memory, 3 iterations, parallelism 1). JWT access tokens expire in 15 minutes; refresh tokens expire in 7 days (extended during induction week) and are rotated on every use. All tokens are stored in the OS Keychain/Keystore via flutter\_secure\_storage — never in SharedPreferences.

| Capability | Behaviour |
| ----- | ----- |
| Register | Username (institute-assigned) \+ password \+ display name. Role is always student for self-registration. Faculty, Staff (admin/developer), and Volunteer accounts are pre-seeded by the development team. |
| Login | Username \+ password. 5 attempts max per IP per minute; account locked for 15 minutes after 5 failures. Constant-time verification prevents timing attacks. |
| Token Refresh | Automatic via Dio interceptor. Refresh token is rotated on every use. Reuse of an old refresh token revokes all sessions for that user. |
| Password Reset | ⚠ DEFERRED — email delivery not yet provisioned. Current approach: admin initiates reset via PATCH /admin/users/:id/reset-password. The password\_reset\_tokens table is schema-ready and activates with no schema change when email is enabled. |
| Logout | Refresh token revoked in DB. Valkey auth cache cleared. The app navigates to the login screen. |
| Session Persistence | Splash screen checks stored access token on startup. If valid, the user goes directly to home. No re-login after app restart. |

## **5.2  Home Dashboard**

The home screen is the primary surface for students during induction week. It shows personalized content based on the logged-in user's name and role.

| Component | Description |
| ----- | ----- |
| Welcome Header | Personalised greeting with the student's display\_name (stored in students table, not users). Initials avatar rendered from display\_name — no image stored (avatar\_url removed in v4.0). Batch year and semester shown as subtitle. |
| Induction Program Panel | Tap to expand. Shows today's event schedule (filtered by date from the events table). Live events shown with green indicator. Includes quiz results chart. |
| Quick Access Cards | Six feature cards: Induction Program, Announcements & Events, Campus Navigation, Student Clubs, Syllabus View, Code & Conduct. Each navigates to the corresponding screen. |
| Announcements Feed | Expandable accordion list. Shows announcements filtered by user role. A new badge appears on announcements posted in the last 24 hours. Supports attachments. |
| Bottom Navigation | Custom animated bottom nav bar with Home, Induction, Navigate tabs. NavigationRail on tablets. |
| Pull-to-Refresh | Clears Hive offline cache and re-fetches all home screen data from the API. |

## **5.3  Campus Navigation**

An interactive map and search system that replaces asking a person for directions.

* Search bar: full-text search across location names (corrected 2026-07-24 — previously also claimed "and tags," but campus_nodes/campus_floor_assets carry no tags column in schema v4.2; tags exist only on the questions table for Q&A, a different feature). Results include step-by-step walking directions stored per-location in the database.

* Map: OpenStreetMap tiles via flutter\_map, centred on Silicon University GPS coordinates. A pin appears at the searched location. Indoor floor plan overlays are SVG files stored in Firebase Cloud Storage (asia-south1, /maps/ folder) and rendered using the flutter\_svg package. Node positions (pos\_x, pos\_y) from campus\_floor\_nodes are overlaid on the SVG canvas using svg\_width and svg\_height from campus\_floor\_assets as the coordinate space. The navigator uses a two-level graph: campus\_nodes (outdoor/building level) + campus\_floor\_nodes (indoor per-floor), bridged by stairwell nodes. Pathfinding: unified Dijkstra across both levels. Accessibility routing: is\_accessible flag on nodes and locked routes. Resume navigation: server-persisted in campus\_resume\_nav (12hr expiry). Route optimization: POST /admin/campus/optimize-routes (admin-only, logged to campus\_route\_optimizations).

* Building filter chips: dynamically generated from the database — one chip per unique building name.

* Popular locations: quick-tap shortcuts for a short admin-curated list of commonly-searched locations (corrected 2026-07-24 — previously described as "top 5 by tag count," but there's no tag or visit-count tracking on campus_nodes to rank by; if usage-based ranking becomes a real requirement, that's a new tracked column/table to design deliberately, not something to assume already exists).

* Teacher office search: students can search by teacher name. Backend resolves teachers.office\_node\_id to the campus\_node for their office. Runs Dijkstra from current location to the teacher's office node. Teacher's room name displayed from campus\_nodes.name. Teacher data seeded from institute-provided list (name, designation, office location).

* Directions panel: appears below the map after a search. Shows room name, building, floor, estimated distance, and numbered steps.

* Offline: location data cached in Hive for 7 days. Map tiles require the internet.

## **5.4  Live Q\&A (WebSocket)**

Real-time question submission and moderation during induction sessions. Used when a faculty member is presenting to a large group.

| Actor | Can Do |
| ----- | ----- |
| Student | Submit a question (optionally anonymous). Upvote any approved question. Remove their own upvotes. Delete their own question. |
| Faculty | Approve/reject submitted questions. Answer an approved question with a text response. All moderation actions broadcast in real-time. |
| All connected | See live upvote counts updating without page refresh. See approved questions in real-time. See answers as they are posted. |

The WebSocket connection uses jittered exponential backoff on reconnect (1s base, 60s maximum cap, ±50% random jitter). This prevents the thundering herd crash loop that would occur if all 500 connected students reconnected simultaneously after a server restart.

Upvote counts are maintained in Valkey and synced to the database every 10 seconds. Rate limit: 15 upvotes per 10s per user (Valkey key: qna:ratelimit:upvote:{user\_id}). Tags: optional TEXT[] array on questions for sub-topic filtering within large event boards. Questions are moderated (approved/rejected) before appearing publicly. Anonymous questions show "Anonymous" as the display name in all broadcasts.

## **5.5  Announcements**

Official announcements from faculty and admin. Permission model (API-layer): Staff (admin/developer) = any audience, any club, any dept. HOD = dept-scoped. Faculty Incharge = club-scoped. Faculty Advisor = advisory-group scoped — audience must be 'advisory\_group' with faculty\_advisor\_group\_id set to a group where they are faculty\_advisor\_id (v4.3 — was faculty\_advisor\_id directly on announcements; retargeted since one teacher can lead more than one group across years, see §Schema v4.3). Volunteers = volunteer audience only.

* Priority levels: low, normal, high, urgent.

* Audience targeting: all, students, faculty, volunteers, admin, advisory\_group (v1.4 — faculty advisor broadcasts to their own group; announcements.faculty\_advisor\_group\_id set (v4.3 — was faculty\_advisor\_id), recipients resolved from students.faculty\_advisor\_group\_id at send time).

* Delivery channels: in-app (always), FCM push notification. Email delivery via college SMTP is planned but not yet active — the notif\_channel ENUM includes email for future use.

* Delivery is asynchronous: POST /announcements returns 201 immediately. Fan-out happens in a background worker in 200-user batches. notification\_log records per-recipient delivery status.

* Expiry: announcements can have an optional expires\_at timestamp. Expired announcements are hidden from the feed.

* Categories: general, lost\_found, emergency, event, club, placement, academic. Lost & Found has additional fields: item\_description, found\_location, contact\_info.

* Emergency announcements (is\_emergency=TRUE): bypass notification\_preferences; FCM sent to all active users immediately. Flutter shows a persistent banner until dismissed by the user.

* Club-scoped announcements (club\_id set): visible only to active members of that club.

## **5.6  Induction Modules (CMS)**

Content is managed in Strapi v5 CE (silicon\_cms DB, separate service). Faculty author content through the Strapi editorial interface or via the Flutter hybrid form (routine content). The Bun backend proxies Strapi responses via /api/cms/* endpoints with Valkey caching.

* Content sourcing (three tiers):
  - Tier 1 (Static): Bundled Flutter JSON assets — grading rules, attendance rules, conduct. Versioned via static\_content\_versions table. App checks /content/versions on launch.
  - Tier 2 (Dynamic): silicon\_app API — student attendance %, induction marks, notifications, profile.
  - Tier 3 (CMS): Strapi — 9 content types (food-court-menu, campus-notice, ed-cell-event, placement-news, induction-schedule, startup-story, rd-news, club-event, club-page).

* CMS permission model: cms\_permissions table in silicon\_app controls which teacher can submit which content type and whether it goes through approval workflow (workflow='direct' or 'approval'). cms\_submissions table tracks approval status.

* Document download tracking: content\_access\_log records first view/download per student per Strapi document. UNIQUE(student\_id, content\_ref\_id, access\_type) — only first access recorded. INSERT ON CONFLICT DO NOTHING for subsequent opens. Used by admin to verify "did student X download the material?"

* Progress tracking: content\_progress table covers both Strapi modules (content\_type='strapi\_module') and quiz sessions (content\_type='quiz'). content\_ref\_id TEXT stores Strapi document\_id or quiz session UUID — no cross-database FK, preserving silicon\_app/silicon\_cms isolation.

## 

## **5.7  Student Clubs**

Directory of all university clubs, managed by faculty in-charge. Students discover and request to join clubs through the app.

* Club list shows: name, category (technical/cultural/sports/social/academic/professional/other), logo, description, faculty in-charge, member count, meeting location (tappable → Campus Navigator). (Corrected 2026-07-24 — previously also listed "department," but clubs.program\_id was dropped in v4.3/ADR-038; all clubs are now dept-agnostic, so there's no department field left to show.)

* Rich club page: clubs with a Strapi club-page linked (clubs.strapi\_page\_id) show full editorial content: history, achievements, photo gallery, faculty message, upcoming focus, social links. Fetched from Strapi /api/cms/club-pages endpoint.

* Join request: student submits request, status is "pending" until faculty approves.

* Club detail tabs: About (rich content from Strapi), Members (active members list), Events (club-linked events), Announcements (club-scoped announcements).

* Club management (Faculty Incharge): update club info including logo/banner via Firebase Storage upload. Admin can create new clubs and assign faculty incharge.

* Event creation for club: faculty incharge can create events scoped to their club (events.club\_id set). HOD can create dept-scoped events.

## 

## **5.8  Admin Panel**

Administrative functions for managing the system during and after induction.

* User management: view all users (paginated, max 100 per request), deactivate accounts, change roles (excluding admin — that requires a database operation).

* Event approval: move events from pending\_review to published. Only admin can publish — faculty cannot self-publish.

* Content moderation: Q\&A moderation already handled in the Q\&A screen. Admin can delete any question or announcement.

* Role change audit: every role change is logged with who made the change, what was changed, and from which IP.


## **5.9  AttendX — QR-Based Attendance System**

AttendX is the secure QR attendance system for induction sessions. It replaces manual sign-in sheets with cryptographically verified, device-bound QR scanning.

| Capability | Behaviour |
| ----- | ----- |
| Session Start | Faculty or Admin/Staff taps Start Session. Backend creates an attendx\_sessions row. For advisor group sessions: session\_slot ('morning'/'evening') and faculty\_advisor\_group\_id (v4.3 — was faculty\_advisor\_id) are set. QR generation begins immediately. |
| QR Rotation | QR code rotates every 10 seconds (configurable). Each QR embeds a time-limited HMAC-signed nonce. |
| Student Scan | Student opens the scan screen. Mandatory feedback card appears first (see §5.10). After feedback submission, QR scanner activates. |
| Five-Check Pipeline | All checks run in Valkey before any Postgres write: ① HMAC signature verification ② Timestamp freshness (server clock only) ③ Atomic nonce GETDEL (consumed once) ④ Session window check ⑤ One-device-per-session check (device\_hash). Postgres write is async via worker queue — students see result in \<300ms. |
| Device Hash | SHA-256 of \{android\_id or identifierForVendor\}:\{app\_install\_uuid\}. WIRE value (in transit) is HMAC-SHA256(JWT, device\_string) — prevents forgery. Backend verifies HMAC, extracts and stores only the raw SHA-256. |
| Dispute | Student can raise a dispute within the configurable dispute window (dispute\_deadline GENERATED from dispute\_window\_secs, default 300s). Faculty or staff reviews. teacher\_note field records resolution justification for both approval and denial outcomes. |
| Override | Faculty or Admin/Staff can manually mark a student present (reason required). Generates an immutable attendx\_overrides audit record (faculty\_id stores the actor's user\_id regardless of user\_type). |
| Fallback | If QR scanner fails (pwa\_fallback), faculty reviews and approves attendance (fallback\_approved). Both methods recorded in attendance.method. |
| Undo | Faculty has a 30-second undo window after ending a session (undo\_deadline GENERATED). |
| Flush | Attendance data is retained for 14 days post-session. After day 7, a report snapshot is generated. After day 14 with no open disputes, attendance rows are hard-deleted. attendx\_overrides are never flushed — permanent audit record. |

## **5.10  Session Feedback Gate**

Before the QR scanner activates, a mandatory feedback card is shown to the student. This is a deliberate UX decision — feedback is collected at the moment of highest engagement (physically present at the session).

* Rating: 1–5 stars (required). Student cannot skip this.
* Comment: optional free text (max 1000 chars).
* Flow: student submits feedback → backend inserts session\_feedback row and returns ID → frontend passes ID with scan request → attendance.session\_feedback\_id set on scan write.
* If session\_feedback\_id is missing at scan time (non-legacy, non-override): HTTP 422 rejected.
* Manual overrides are exempt — they bypass the feedback gate.
* UNIQUE: (session\_id, user\_id) — one feedback per student per session.

## **5.18  Student Mentor System & Advisor Group Attendance** (updated 2026-07-24 for schema v4.3 — Faculty Advisor Group restructuring, pending institute confirmation, see decisions.md)

Each Faculty Advisor Group (institute's real 4-level hierarchy: Advisor Head → Faculty Advisor Group → Faculty Advisor + Student Mentor → ~15 Students) is assigned ONE Student Mentor per academic year. The mentor assists the advisor by taking morning and evening attendance for the ~15 students in the group during induction days. This uses the standalone AttendX feature (no event required) — and, as of v4.3, a Faculty Advisor can also run their own group's attendance within a shared event (e.g. everyone in one exam hall, attendance taken group by group rather than one bulk scan).

| Role | Capability |
| ----- | ----- |
| Advisor Head | Oversees 4-5 Faculty Advisor Groups. Denormalized via teachers.is\_advisor\_head. |
| Faculty Advisor | Creates standalone AttendX sessions (session\_slot = 'morning' or 'evening'), or a group-scoped session within a shared event. Grants QR display permission to their mentor via session\_display\_grants. |
| Student Mentor | Displays the QR code for scanning via session\_display\_grants. CANNOT create sessions. Can see scan results for their group. |
| Admin/Developer (Staff) | Creates sessions for any Faculty Advisor Group. Views all existing sessions and QR codes. |

Group structure (v4.3 — one table, not three relationships):
- `faculty_advisor_groups` table: one row per group per academic year — `advisor_head_id`, `faculty_advisor_id`, `student_mentor_id`, `max_students` (default 15). Replaces the old `faculty_advisories` (teacher↔student pairs) + `student_mentors` (mentor↔advisor pairs) tables, both archived, not dropped.
- `students.faculty_advisor_group_id` links each student to their group directly.
- Attendance rows store `advisor_id` (denormalized, via the group) for reporting: show all attendance for group X on date Y.
- A mid-year advisor or mentor swap is a single update to the group's row — students don't move rows unless they change groups.

Twice-daily attendance flow:
1. Admin (or advisor) creates two attendx\_sessions in advance: one with session\_slot='morning', one with session\_slot='evening', both with faculty\_advisor\_group\_id set.
2. Advisor grants session\_display\_grants to their mentor for both sessions.
3. Mentor opens the app, displays the QR. Group students scan.
4. Dashboard report: WHERE faculty\_advisor\_group\_id = :id AND session\_slot IN ('morning','evening') AND DATE(started\_at) = :date.

Group-scoped-within-shared-event flow (v4.3, new):
1. Each Faculty Advisor (or their mentor) creates their own attendx\_sessions row for the shared event, with event\_id set AND faculty\_advisor\_group\_id set to their own group.
2. Same QR display/scan mechanics as the standalone flow, just tied to the shared event\_id.
3. Reporting rolls up the same way either path, from the same attendance table — room breakdown comes from joining faculty\_advisor\_group\_rooms.

## **5.15  Live Quiz Sessions**

Kahoot-style live quiz system. Teachers build a question library, create a live session, and push questions in real-time. Students join with a 6-character session code.

| Capability | Behaviour |
| ----- | ----- |
| Question Library | Teacher creates questions (quiz\_questions) with JSONB options. Correct answer stored server-side only — column-level privilege (REVOKE SELECT FROM app\_role). |
| Session Creation | Teacher creates a quiz\_session with title, category, optional event/attendx link, allowed program cohort, leaderboard size. App generates session\_code (VARCHAR 6, UNIQUE). |
| Student Join | Student enters session\_code. Creates quiz\_participants row. WebSocket connection established. |
| Question Flow | Host pushes questions one at a time. Status: queued→active→locked→revealed/skipped. Students answer during active window. time\_taken\_ms computed server-side. |
| Scoring | is\_correct set at submission. SESSION\_END pipeline computes final\_score and final\_rank for all participants. |
| Leaderboard | Top N revealed (configurable leaderboard\_reveal\_top\_n, default 5). |
| Standalone/Event | quiz\_sessions.event\_id NULL = standalone. Set = linked to event. Optional: link to attendx\_session for attendance+quiz in one flow. |

## **5.19  Event Documents**

Faculty can link Strapi documents to events with a configurable release time. This enables:
- Pre-event release: share reading material 1 day before the session
- Post-event release: release quiz study guide after session ends (when students are home)

| Capability | Behaviour |
| ----- | ----- |
| Link document | Faculty links a Strapi document (strapi\_doc\_id) to an event via event\_documents table. |
| Set release time | released\_at TIMESTAMPTZ — NULL = immediately visible; SET = visible only after this timestamp. |
| Student access | GET /events/:id/documents returns only documents WHERE released\_at IS NULL OR released\_at <= NOW(). Students cannot see unreleased documents. |
| Download tracking | First view/download recorded in content\_access\_log. Admin can report "who has downloaded document Y linked to event X". |
| Quiz link | A quiz session can be linked to a specific event document via quiz\_sessions.event\_document\_id. Enables "quiz based on the document we released after the session". |

## **5.16  Event Scheduling**

Events are one-off records — there is no recurrence engine. Even visually "repeating" sessions (e.g. the same orientation talk given to 3 sections) are created as independent `events` rows. (event\_schedules/event\_instances were dropped in schema v4.2 — no genuine rule-based recurrence need existed in induction week.)

| Capability | Behaviour |
| ----- | ----- |
| Series grouping | Optional events.series\_label (free text) visually groups similar one-off events in the UI. No recurrence rule, no auto-generation. |
| Auto-publish | events.auto\_publish\_at: pg\_cron job transitions draft→published at set time. |
| Reminders | events.reminder\_mins SMALLINT[]: e.g. {30,10} = FCM 30min + 10min before. |
| Rescheduling | starts\_at/ends\_at are ordinary mutable columns — admin/faculty can change event timing anytime via PATCH /events/:id; pg\_cron picks up the new time on its next sweep. |

## **5.17  Sub-role System**

Students and teachers can hold context-specific sub-roles alongside their base role.

| Sub-role | Who | Table | Notes |
| ----- | ----- | ----- | ----- |
| Class Representative | Student | class\_representatives | One CR per section per academic year. Assigned by teacher. Can send floor\_assistant\_alerts (future). |
| Event Volunteer | Student | event\_volunteers | One per event. Role label free-text. |
| Club Member/Lead/Core | Student | club\_members.role | member/core\_member/lead/co-lead |
| Faculty Advisor | Teacher | faculty\_advisor\_groups.faculty\_advisor\_id (v4.3 — was faculty\_advisories) | Up to max\_students (default 15) per group per year. Reassignable mid-year via a single UPDATE. Used in attendance threshold alerts. |
| Advisor Head | Teacher | faculty\_advisor\_groups.advisor\_head\_id + teachers.is\_advisor\_head (v4.3, new) | Oversees 4-5 Faculty Advisor Groups. |
| Student Mentor | Student | faculty\_advisor\_groups.student\_mentor\_id (v4.3 — was student\_mentors table) | One active mentor per Faculty Advisor Group per year. Assigned by advisor. Displays QR for group AttendX sessions. One row per group enforces one mentor at a time — no separate UNIQUE partial index needed now that it's a single nullable FK, not a revocable relationship row. |
| Faculty Incharge | Teacher | teachers.is\_faculty\_incharge + clubs.faculty\_incharge | Drives Faculty Incharge Dashboard access. |
| HOD | Teacher | teachers.is\_hod | Head of department. |

## **5.11  Admin Dashboard (React Vite Web) — Staff Access Only**

Separate React (Vite) web application deployed on the same Oracle VM. Accessible via Cloudflare Tunnel subdomain. Role-gated: Admin only.

| Section | Features |
| ----- | ----- |
| User Management | View all users (paginated) including staff accounts. Deactivate accounts. Admin-initiated password reset. Role change audit log. Staff account creation (admin/developer/it\_support) — creates users row + staff row. |
| Event Approval | Move events from pending\_review to published. Admin can also cancel or archive events. |
| Announcements | Post to any audience. Edit or delete any announcement. View delivery status per recipient. |
| AttendX Oversight | View all sessions including advisor-group morning/evening sessions. Filter by faculty\_advisor\_group\_id (v4.3 — was faculty\_advisor\_id) and session\_slot. Override rates, fallback rates, dispute queue. Session anomaly flags. Scan summary analytics from attendx\_scan\_summary. |
| Content Moderation | Delete any question. Manage CMS content submissions (reworded 2026-07-24 — "module resources" read as the dropped v3.x `module_resources` table; this refers to moderating Strapi-owned content generally, via cms\_submissions). |
| AttendX Management | Session list, scan summary analytics (attendx\_scan\_summary), QR display grants (session\_display\_grants), fallback/override anomaly flags. |
| Import/Export | Bulk data import (append/overwrite/update) and export via data\_import\_jobs. File upload policies via file\_upload\_policies. |
| Induction Marks | Enter and finalize per-student induction marks (attendance\_pts + report\_pts + mcq\_pts). |
| AI Analytics (FUTURE) | Natural language statistical queries via Gemini 3.5 Flash Text-to-SQL (corrected 2026-07-19, was 1.5 Flash — shut down). Every generated SQL logged in ai\_query\_log before execution. Validation layer: SELECT-only, no auth table access. |

## **5.12  Faculty Incharge & Advisor Dashboard (React Vite Web)**

Separate React (Vite) web application. Same codebase as Admin Dashboard, different role-filtered view. Accessible via Cloudflare Tunnel. Role-gated: Faculty.

All data filtered to the faculty member's own club/cell (WHERE faculty\_incharge = :requesting\_user\_id). Content is the same structure as admin but scope is limited to what they own.

| Section | Features |
| ----- | ----- |
| Club Management | Edit club info, description, meeting location, member count. |
| Member Requests | Approve or reject pending join requests. View active member list. |
| Club Announcements | Post announcements targeted to club members or all students. |
| AttendX (Club Sessions) | Start, manage, and review attendance for club-specific sessions. |
| Feedback Overview | View aggregated session feedback ratings for their sessions. |
| Advisor Group | (Faculty Advisor view) View their 15 assigned students, current mentor, morning/evening attendance records per induction day. |
| Document Release | (Faculty view) Link Strapi documents to events, set released\_at timestamp for pre/post-event release. View document download stats from content\_access\_log. |
| Direct Messages | Send targeted 1:1 messages to any user (v1.4 — direct\_messages.recipient\_id now targets users(id), not just students; a teacher or staff member can message another teacher, a guest, or a student). |
| App Feedback | View and respond to student bug reports and suggestions (app\_feedback). |

## **5.13  Guest User Access**

Guest users (parents, industry visitors, media, alumni) can access public content without creating a student account. Separate guests table (renamed from guest\_users in v4.0) — guests are NOT in the user\_type ENUM and have no RBAC role.

* Registration: name, mobile number, location, organisation, purpose, password.
* Mandatory profile update on first login (name, location, purpose required).
* CAN access: published events, audience=all announcements, campus navigation (read-only), public module listings.
* CANNOT: submit questions, join clubs, mark attendance, post announcements.
* Separate auth middleware — guest token never touches the users table.

## **5.14  AI Features (FUTURE — Phase 8)**

Both AI features use Gemini 3.5 Flash API, free tier (corrected 2026-07-19 — was Gemini 1.5 Flash, fully shut down; see context.md §20). (Corrected 2026-07-24 — this section previously said "Phase 7" and described both schema tables as deferred; §10's own Development Phases table has always had AI Features at Phase 8, not 7 — Phase 7 is Hardening & Handover. Also, `ai_query_log` was promoted from deferred to active in v4.3, ADR-037 — only `ai_conversations` remains deferred, not yet active, in DB schema v4.3.)

**Admin/Faculty Statistical Assistant:** Natural language queries like "show me students who attended less than 60% of sessions" or "which module has the lowest completion rate." Backend sends schema context (table and column names only — no data) plus query to Gemini → Gemini returns SQL → validation layer (SELECT-only, no auth table access, parameterized) → executed → result displayed as chart or table. Every query logged in ai\_query\_log with execution status.

**Student Chat Assistant (RAG):** Student types a question in natural language. Backend fetches relevant data from PostgreSQL (event schedules, locations, modules, faculty info) → sends context + question + conversation history to Gemini → response displayed. Conversation history stored in ai\_conversations for follow-up context within a session.

**6\. System Architecture**

## **6.1  Technology Choices & Rationale**

| Layer | Technology | Version | Reason |
| ----- | ----- | ----- | ----- |
| Mobile | Flutter \+ Dart | 3.10+ / 3.0+ | Single codebase, Material 3, good offline support |
| State | setState \+ Services | Built-in | Sufficient for this scale; BLoC added in v2 if needed |
| HTTP | Dio | ^5.4 | Interceptors for JWT auto-refresh; App-Version header |
| Offline | Hive (encrypted) | ^1.1 | Fast binary cache; AES-256; stale-while-revalidate |
| Navigation | GoRouter | ^13.0 | Auth guards, role-based redirect, deep links |
| WebSocket | web\_socket\_channel | ^2.4 | Q\&A real-time; jittered exponential backoff reconnect |
| API Server | Bun \+ Hono | 1.x / ^4.0 | Fast startup, built-in WS, low memory footprint |
| Database | PostgreSQL 16 | 16-alpine | ACID, full-text search, JSONB for location steps |
| ORM | Drizzle | ^0.29 | Type-safe, schema-first, expand/contract migrations |
| Conn. Pool | PgBouncer | Latest | Transaction mode; 500 app conns → 20 real PG conns |
| Cache / Nonce | Valkey 9 | valkey:9-alpine | Binary-compatible Redis replacement. Auth cache, rate limits, upvote counts, AttendX nonce store, PubSub. Linux Foundation maintained. Same client/protocol as Redis. 512MB maxmemory, allkeys-lru, password-protected. |
| Web Server | Nginx | Alpine | Reverse proxy for /api/, /ws/. No longer serves uploads — files served directly from Firebase Storage. |
| Admin/Faculty UI | React (Vite) | Latest | Web dashboards for Admin and Faculty Incharge. Same Bun backend, role-filtered responses. Deployed on Oracle VM. PWA-installable via vite-plugin-pwa. |
| File Storage | Firebase Cloud Storage | asia-south1 | Module resources (/modules/), map SVGs (/maps/), speaker avatars (/speakers/). Faculty upload → backend forwards → URL stored in DB. Students download direct from Firebase. |
| External HTTPS | Cloudflare Tunnel | cloudflared | Zero open ports. Encrypted tunnel from Oracle VM to Cloudflare edge. SSL auto-provisioned. Free. |
| App Distribution | Firebase App Distribution | — | APK distribution to testers and faculty. Free. |
| Crash Reporting | Firebase Crashlytics \+ Analytics | — | Production crash traces and usage metrics. Free. |
| AI Features | Gemini 3.5 Flash API | — | Text-to-SQL for admin analytics; RAG for student chat. Free tier — corrected 2026-07-19 from Gemini 1.5 Flash, which is fully shut down; see context.md §20. Exact current rate limits: check aistudio.google.com/rate-limit when building, not a cached figure. |
| Monitoring | Prometheus \+ Grafana \+ Loki | Latest | Metrics, dashboards, log aggregation |
| Email | Nodemailer | Latest | College SMTP — PLANNED, not yet active. Email delivery deferred. notif\_channel ENUM has email value reserved. |
| Push Notifications | Firebase FCM | HTTP v1 | Free. No practical limits at institute scale. |

## **6.2  Deployment Architecture**

Everything runs in Docker Compose on an Oracle Cloud Always Free ARM VM (4 OCPU/24GB RAM, ap-hyderabad-1). Oracle's Always Free tier is permanent — no trial expiry, no charges. External access is provided by Cloudflare Tunnel (cloudflared container in Docker Compose) — no open inbound ports are required. Firebase provides file storage, push notifications, and crash reporting on the free tier (Mumbai/asia-south1 — the closer of the two available Google Cloud India regions; Google Cloud has no Hyderabad region). Monthly cost: $0. This was a deliberate architectural decision: the college server was rejected due to IT department dependency, firewall constraints, and shared-infrastructure risk during induction day events.

| ℹ  Infrastructure: Oracle Cloud ARM VM · Docker Compose postgres          ← PostgreSQL 16, named volume /data/pg pgbouncer         ← Connection pooler (transaction mode, 500 client → 20 real) valkey            ← Valkey 9 (Redis-compatible): auth cache · rate limits · nonce store · upvote counts · PubSub · 512MB maxmemory · allkeys-lru · password-protected api               ← Bun + Hono. File uploads forwarded to Firebase Storage. dashboard         ← React Vite (Admin + Faculty Incharge dashboards, PWA-installable) strapi            ← Strapi v5 CE on :1337 · silicon_cms DB (separate from silicon_app) · 9 content types (including club-page)
nginx             ← Reverse proxy for /api/, /ws/, /cms/. Static assets only — uploads served from Firebase Storage cloudflare-tunnel  ← cloudflared container. Encrypted outbound tunnel → Cloudflare edge → public HTTPS URLs Monitoring: prometheus + grafana + loki for metrics, dashboards, log aggregation Cloud (free tier): Firebase Storage (asia-south1) · Firebase FCM · Firebase Crashlytics · Firebase Analytics · Gemini 3.5 Flash API (corrected 2026-07-19, was 1.5 Flash) |
| :---- |

## **6.3  Database Schema Overview**

67 active tables + 10 DEFERRED tables (updated 2026-07-24 for schema v4.3 — was 65, pending institute confirmation, see decisions.md). See SiliconInduction\_DB\_Schema\_v4.2.md for the complete reference (content is v4.3 as of 2026-07-24, filename unchanged). All primary keys are UUIDv7 (sequential B-tree insertion). The schema uses Class Table Inheritance: a slim base `users` table (shared auth fields, kept small for the auth hot path) plus four narrow 1:1 type tables — students/teachers/staff/guests — each keyed on the same `user_id` (corrected 2026-07-24 — previously described a `user_profiles` table, which was dropped in v4.0 and split into these four type tables; see SCHEMA_DESIGN_DECISIONS.md §1). Auth uses username (not email) as the login identifier (v4.3 adds an optional users.email for contact/notification purposes only — does not change this).

| Group | Tables | Key Design Points |
| ----- | ----- | ----- |
| Identity & Auth | users (base), students, teachers, staff ◆, guests, refresh\_tokens, password\_reset\_tokens ◇, role\_change\_audit, programs | users.username = SIC (opaque), auth identifier unchanged by v4.3's users.email addition (contact/notification only). FOUR type tables: students/teachers/staff/guests. staff.staff\_role = admin/developer/it\_support. teachers.is\_admin and teachers.is\_developer REMOVED (ADR-015); teachers.is\_advisor\_head added, teachers.employee\_id dropped (v4.3). programs rebuilt around degree+branch, replacing program\_code/dept\_code/parent\_id (v4.3). password\_reset\_tokens DEFERRED. |
| Campus Structure | 13 campus\_* tables | Two-level graph (campus\_nodes + campus\_floor\_nodes). UUID PKs on all nodes. campus\_nodes.description (v4.3) for tap-to-see-info on facilities/landmarks. SVG in Firebase Storage (campus\_floor\_assets). Locked routes, accessibility routing, resume navigation. Route optimizer: POST /admin/campus/optimize-routes. |
| Induction Events | events, event\_documents ◆, faculty\_advisor\_group\_rooms ◆ (v4.3), attendance, questions, question\_votes, question\_answers ◆, question\_answer\_votes ◆, speakers, event\_speakers, session\_feedback | events.club\_id for club events. events.series\_label for cosmetic grouping (no recurrence engine, v4.2). events.mode (v4.3 — online/offline). event\_documents with released\_at for pre/post-event document release. faculty\_advisor\_group\_rooms (v4.3) for per-event room allocation. attendance.event\_id NULLABLE (standalone sessions). attendance.is\_hostelier denormalized for FCM threshold triggers. qna\_boards model. question\_answers activated v4.2 (multi-answer QnA). |
| Content & CMS | content\_progress, content\_access\_log ◆, cms\_permissions, cms\_submissions, announcements, notification\_log, notifications, notification\_preferences, static\_content\_versions | Strapi owns content (9 content types including club-page). content\_access\_log tracks first document view/download per student. Announcement categories: general/lost\_found/emergency/event/club/placement/academic. notifications = in-app inbox. |
| Community | clubs, club\_members | Faculty incharge filters their own club on faculty dashboard. |
| AttendX | attendx\_sessions, attendx\_nonce\_log, attendx\_disputes, attendx\_overrides, attendx\_scan\_summary, session\_display\_grants | dispute\_window\_secs configurable. dispute\_deadline GENERATED. session\_slot ('morning'/'evening') for advisor group sessions. faculty\_advisor\_group\_id (v4.3 — was faculty\_advisor\_id) on sessions for group reporting. chk\_session\_mode CHECK (v4.2, relaxed v4.3/ADR-051 to allow a group scope within event mode) enforces event-linked and advisor-group modes, now not always mutually exclusive. teacher\_note on disputes (replaces denial\_reason). QR display delegation via session\_display\_grants. |
| Quiz | quiz\_questions, quiz\_sessions, quiz\_session\_questions, quiz\_participants, quiz\_answers | Live Kahoot-style sessions. correct\_option\_id col-level privilege. JSONB options on questions. |
| System & Admin | app\_versions, app\_feedback, direct\_messages, data\_import\_jobs, file\_upload\_policies, induction\_marks, antiragging\_reports ◆ (v4.3), ai\_query\_log ◆ (v4.3, promoted from deferred) | Force-update, categorized feedback, admin→student messaging, bulk import/export, induction assessment marks. Anti-Ragging Cell reporting (v4.3, flagged for institute/policy review — ADR-040). ai\_query\_log promoted from deferred v4.3/ADR-037 — no schema change, already fully designed for this use case. |
| Gamification ◇ | user\_points, point\_events | Schema-ready, not wired. point\_reason includes quiz\_completed. |
| AI ◇ | ai\_conversations | Schema-ready, not wired. Phase 8. (Corrected 2026-07-24 — ai\_query\_log moved to the System & Admin row above, since it's active as of v4.3/ADR-037, not deferred; this row previously also said "Phase 7," which was wrong even before that — §10's own table has always had AI Features at Phase 8.) |

# 

# **7\. API Endpoint Summary**

All endpoints are under /api/v1. Authentication uses Bearer JWT tokens. Rate limiting: 5/min per IP for auth endpoints, 300/min per userId for authenticated endpoints.

## **7.1  Auth Endpoints**

| Method | Endpoint | Auth | Description |
| ----- | ----- | ----- | ----- |
| POST | /auth/register | None | Register with username (institute-assigned), password, display\_name. Role always student. |
| POST | /auth/login | None | Username \+ password. Returns access \+ refresh tokens. Account lockout after 5 failures. |
| POST | /auth/refresh | Refresh token | Rotates token pair. Reuse detection revokes all sessions. |
| POST | /auth/logout | Bearer | Revokes refresh token and clears Valkey auth cache |
| POST | /auth/forgot-password | None | ⚠ DEFERRED — email not provisioned. |
| POST | /auth/reset-password | Reset token | ⚠ DEFERRED — email not provisioned. |
| PATCH | /users/me/password | Bearer | Added 2026-07-24 (was missing from this table despite being fully specified in the schema doc §3.1 and BUSINESS_LOGIC.md §1.1). Logged-in password change: current\_password + new\_password, verified via Argon2id before re-hashing. Distinct from the deferred forgot-password flow above — no token involved, the JWT session itself is the identity proof. |
| PATCH | /auth/fcm-token | Bearer | Updates FCM push token — write-only, never returned |

## **7.2  User Endpoints**

| Method | Endpoint | Auth | Description |
| ----- | ----- | ----- | ----- |
| GET | /users/me | Bearer | Own profile. Never returns passwordHash or fcmToken. |
| GET | /users/me/stats | Bearer | Name, role, totalModules, completedModules |
| GET | /users/:id | Admin/Self | User profile by ID. Explicit field projection. |
| PATCH | /users/:id | Admin/Self | Per-role Zod schema prevents mass assignment |
| GET | /users | Admin | Paginated list. Max 100\. Bulk access is audit-logged. |
| PATCH | /users/:id/role | Admin | Audit log written before UPDATE. No self-demotion. Scope note added 2026-07-24: this covers non-staff role/sub-role flags only (e.g. teacher HOD/faculty-incharge/faculty-advisor flags) — it cannot touch `user_type='staff'` rows. `staff_role` changes are restricted to `developer_role` at the database level and go through the separate Developer-only endpoints in §7.9, not this one. |
| DELETE | /users/:id | Admin | Soft delete (is\_active \= false). Kicks live sessions. |

## 

## **7.3  Events, Questions, Announcements, Locations, Clubs, Modules**

| Method | Endpoint | Auth | Description |
| ----- | ----- | ----- | ----- |
| GET | /events | Bearer | 5-min Valkey cache. Joins speaker \+ location. |
| GET | /events/:id | Bearer | 5-min Valkey cache. Full event detail. |
| POST | /events | Faculty+ | Always created as a draft. Cannot self-publish. |
| PATCH | /events/:id/publish | Faculty+ | State machine: faculty→pending\_review, admin→published |
| POST | /events/:id/attend | Student | Idempotent upsert. Requires X-Idempotency-Key header. |
| GET | /events/:id/attendees | Faculty+ | Full attendee list with check-in method |
| GET | /events/:id/questions | Bearer | Approved questions, sorted by upvote\_count DESC |
| POST | /events/:id/questions | Student | Inserts as pending. Published to Valkey PubSub. |
| POST | /questions/:id/upvote | Student | Valkey-first. No DB write per vote. Returns live count. |
| DELETE | /questions/:id/upvote | Student | Valkey decrements. Publishes updated count. |
| PATCH | /questions/:id/approve | Faculty+ | Status change \+ WS broadcast |
| PATCH | /questions/:id/answer | Faculty+ | Stores answer \+ WS broadcast with content |
| PATCH | /questions/:id/reject | Faculty+ | Status change \+ WS broadcast |
| WS | /ws/events/:id/qna | Bearer (?token=) | Real-time Q\&A stream |
| GET | /announcements | Bearer | 2-min Valkey cache. Filtered by user role. |
| POST | /announcements | Faculty+ | Returns immediately. Fan-out is async. |
| PATCH | /announcements/:id | Admin/Creator | Title and content only |
| DELETE | /announcements/:id | Admin | Soft delete (is\_expired \= true) |
| GET | /campus/nodes | Bearer | Campus nodes list. 7-day Valkey cache. |
| GET | /campus/navigate | Bearer | Pathfinding: ?from={node\_id}&to={node\_id}. Unified Dijkstra across campus+floor levels. |
| GET | /campus/floor-assets/:building/:floor | Bearer | Floor plan SVG URL from campus\_floor\_assets. |
| POST | /admin/campus/optimize-routes | Admin | Route optimizer. Logged to campus\_route\_optimizations. |
| GET | /clubs | Bearer | 6-hour Valkey cache. Includes member count. |
| POST | /clubs/:id/join | Student | Creates pending membership request |
| GET | /api/cms/modules | Bearer | Proxy to Strapi silicon\_cms. 24-hour Valkey cache. |
| GET | /api/cms/modules/:id | Bearer | Full Strapi module content. |
| GET | /api/cms/:content\_type | Bearer | Proxy to any of 9 Strapi content types (including club-page). |
| POST | /content/progress | Student | Update content\_progress (Strapi module or quiz). Optimistic lock via version field. |
| GET | /events/:id/documents | Bearer | List event documents WHERE released\_at IS NULL OR released\_at <= NOW(). |
| POST | /events/:id/documents | Faculty+/Staff | Link a Strapi document to an event with optional released\_at. |
| POST | /content/access | Student | Record document view/download in content\_access\_log. INSERT ON CONFLICT DO NOTHING. |

## **7.4  AttendX & Feedback Endpoints**

| Method | Endpoint | Auth | Description |
| ----- | ----- | ----- | ----- |
| POST | /sessions | Faculty+ | Start an AttendX session. Returns session\_id and initial QR payload. |
| PATCH | /sessions/:id/end | Faculty+ | End session. Sets ended\_at. dispute\_deadline GENERATED automatically. |
| POST | /sessions/:id/feedback | Student | Submit pre-scan feedback (rating required). Returns session\_feedback.id. |
| POST | /sessions/:id/scan | Student | Submit QR scan. Requires session\_feedback\_id in body. Five-check pipeline runs in Valkey. Async Postgres write. |
| GET | /sessions/:id/attendance | Faculty+ | Attendance list for a session with method breakdown. |
| POST | /sessions/:id/disputes | Student | Raise a dispute within dispute\_deadline window. |
| PATCH | /disputes/:id/resolve | Faculty+ | Approve or deny dispute. Sets resolved\_by, resolved\_at. |
| POST | /sessions/:id/overrides | Faculty+ | Manual attendance mark. Requires reason. Creates attendx\_overrides audit row. |
| GET | /sessions/:id/feedback/summary | Faculty+ | Aggregated feedback (average rating, comment count) for a session. |

## **7.6  Quiz Endpoints**

| Method | Endpoint | Auth | Description |
| ----- | ----- | ----- | ----- |
| POST | /quiz/questions | Faculty+ | Create question in personal library. |
| GET | /quiz/questions | Faculty+ | Own question library with category filter. |
| POST | /quiz/sessions | Faculty+ | Create a live quiz session. Returns session\_code. |
| PATCH | /quiz/sessions/:id/start | Faculty+ | Activate session (waiting→active). |
| POST | /quiz/sessions/:id/questions/:qid/activate | Faculty+ | Push next question (queued→active). WebSocket broadcast. |
| POST | /quiz/sessions/:id/questions/:qid/lock | Faculty+ | Lock answers (active→locked). |
| POST | /quiz/sessions/:id/questions/:qid/reveal | Faculty+ | Reveal answer (locked→revealed). Broadcast correct\_option\_id. |
| POST | /quiz/sessions/:id/end | Faculty+ | End session. Triggers scoring pipeline. |
| POST | /quiz/sessions/join | Student | Join session by session\_code. Creates quiz\_participants row. |
| POST | /quiz/sessions/:id/answer | Student | Submit answer. is\_correct computed server-side. |
| GET | /quiz/sessions/:id/leaderboard | Bearer | Top N participants by final\_score. |

## **7.7  Event Scheduling Endpoints — REMOVED in v1.4**

event\_schedules/event\_instances were dropped in schema v4.2 (no genuine recurrence use case). Rescheduling an event is a plain `PATCH /events/:id` updating starts\_at/ends\_at. No dedicated scheduling endpoints exist.

## **7.8  System & Admin Endpoints**

| Method | Endpoint | Auth | Description |
| ----- | ----- | ----- | ----- |
| GET | /app/version | None | Returns latest version\_code and min\_supported. Force-update check on app launch. |
| POST | /feedback | Bearer | Submit app\_feedback (bug/suggestion/misleading info). |
| GET | /admin/feedback | Admin | Paginated feedback queue filtered by status/category. |
| POST | /admin/messages | Teacher/Staff | Send direct\_message to any user (v1.4 — recipient can be student, teacher, guest, or staff; not student-only). |
| POST | /admin/import | Admin | Create data\_import\_job. Upload CSV/XLSX to Firebase Storage first. |
| GET | /admin/import/:id | Admin | Poll import job status and error\_log. |
| GET | /notifications | Bearer | In-app notifications inbox (notifications table). Paginated, unread-first. |
| PATCH | /notifications/:id/read | Bearer | Mark notification as read. |
| GET | /content/versions | None | static\_content\_versions — app checks on launch. |
| POST | /admin/students/advance-semester | Admin | Bulk semester increment for a batch\_year. Logged to semester\_advance\_log. |

## **7.5  Dashboard-Specific Endpoints**

| Method | Endpoint | Auth | Description |
| ----- | ----- | ----- | ----- |
| GET | /admin/users | Admin | Paginated user list with filters. |
| PATCH | /admin/users/:id/reset-password | Admin | Admin-initiated password reset. Logs to role\_change\_audit. |
| GET | /admin/sessions/anomalies | Admin | Sessions with high override or fallback rates (uses anomaly indexes). |
| GET | /faculty/clubs/mine | Faculty | Club details filtered to requesting faculty\_incharge. |
| PATCH | /faculty/clubs/mine | Faculty | Update own club info. |
| GET | /faculty/clubs/mine/members | Faculty | Member list (active + pending) for own club. |
| PATCH | /faculty/clubs/mine/members/:id | Faculty | Approve or reject join request. |
| POST | /faculty/sessions/:id/display-grant | Faculty | Grant QR display to CR/volunteer (session\_display\_grants). |
| GET | /faculty/sessions/:id/scan-summary | Faculty | Session failure analytics from attendx\_scan\_summary. |
| GET | /admin/students | Admin | Paginated students list with batch\_year/program filters. |
| PATCH | /students/me | Student | Self-edit fields in backend STUDENT\_EDITABLE\_FIELDS allowlist (v4.2 — student\_field\_edit\_permissions table removed, policy is now static backend config, not a per-student DB grant). |
| POST | /admin/mentors | Admin/Faculty | Assign a student mentor for a faculty advisor group. |
| DELETE | /admin/mentors/:id | Admin/Faculty | Revoke a student mentor assignment (sets revoked\_at). |
| GET | /faculty/advisor/group | Faculty | View advisor's 15 students + current mentor + morning/evening attendance for induction days. |
| POST | /sessions/:id/display-grant | Faculty/Staff | Grant QR display to student mentor via session\_display\_grants. |
| POST | /admin/induction-marks | Admin | Enter/update induction\_marks for a student. |

## **7.9  Staff Management Endpoints**

| Method | Endpoint | Auth | Description |
| ----- | ----- | ----- | ----- |
| POST | /admin/staff | Developer | Create a staff account (user\_type='staff'). staff\_role: admin/developer/it\_support. |
| GET | /admin/staff | Staff (Admin) | List all staff accounts. |
| PATCH | /admin/staff/:id | Developer | Update staff\_role or deactivate a staff account. |

# **8\. Non-Functional Requirements**

## **8.1  Performance**

| Requirement | Target | Verified By |
| ----- | ----- | ----- |
| API response time (p95) | \< 300ms | k6 load test at 500 concurrent users |
| API uptime | \> 99.5% monthly | Prometheus uptime panel |
| Concurrent users (target) | \> 2000 | k6 load test at 2000 VUs for induction day. Oracle ARM VM (4 OCPU/24GB). Peak risk: simultaneous AttendX scans + Q\&A WebSocket. |
| Home screen load (cached) | \< 100ms | Hive stale-while-revalidate |
| Max file upload size | 50 MB per file | Enforced in upload handler |
| WS reconnect spread | \> 30s across 500 clients | Log analysis after server restart |

## **8.2  Security**

| ID | Severity | Requirement | Implementation |
| :---: | ----- | ----- | ----- |
| V-01 | **CRITICAL** | Role revalidated from DB on every request | Valkey auth cache (user:{id}:auth, 60s TTL) |
| V-02 | **CRITICAL** | Password reset single-use (DEFERRED) | Schema-ready. Admin-initiated reset active. Email-based reset deferred until SMTP provisioned. |
| V-03 | **CRITICAL** | Role escalation prevented \+ audited | role\_change\_audit \+ admin-only endpoint \+ no self-grant |
| V-04 | **CRITICAL** | WS sessions validated beyond handshake | Periodic 5-min revalidation \+ instant Valkey revoke channel |
| V-05 | **HIGH** | Refresh token rotation enforced | Old token revoked on each use; reuse revokes all sessions |
| V-06 | **HIGH** | No mass assignment on PATCH /users/:id | Per-role Zod schemas; role field is a separate endpoint |
| V-07 | **HIGH** | Event publish workflow enforced | draft→pending\_review→published; faculty cannot self-publish |
| V-08 | **HIGH** | Announcement audience server-enforced | Permission map; volunteer cannot post to audience=all |
| V-09 | **HIGH** | Auth endpoints rate-limited | 5/min per IP \+ account lockout \+ constant-time login |
| V-10 | **HIGH** | File upload type validated by magic bytes | file-type package reads first bytes; Content-Type header ignored |
| V-11 | **HIGH** | AttendX five-check pipeline | ① HMAC verification ② Timestamp freshness (server clock only) ③ Atomic Valkey GETDEL nonce ④ Session window check ⑤ device\_hash dedup. All in Valkey. Postgres write is async. |
| V-12 | **HIGH** | device\_hash wire-vs-store separation | WIRE: HMAC-SHA256(JWT, device\_string) — prevents forgery in transit. STORED: SHA-256(android\_id:app\_install\_uuid) — stable cross-session dedup. Backend verifies HMAC, stores only SHA-256. |
| V-13 | **HIGH** | Column-level privileges | fcm\_token: only notif\_service\_role can SELECT. questions.student\_id: only admin\_role can SELECT (prevents Q\&A deanonymization). |
| V-14 | **MEDIUM** | Argon2id params explicit | memoryCost:65536 timeCost:3 parallelism:1 — never defaults |
| V-15 | **MEDIUM** | AI SQL validation | Gemini-generated SQL: SELECT-only, no access to password\_hash/refresh\_tokens/password\_reset\_tokens/staff.staff\_role/antiragging\_reports (v4.3 additions: staff.staff\_role, antiragging\_reports), parameterized. Logged in ai\_query\_log before execution. |
| V-16 | **CRITICAL** | Staff table never writable via API | REVOKE INSERT/UPDATE ON staff FROM app\_role. Staff account creation only possible via developer\_role credentials directly. No API endpoint can create or modify staff accounts from app\_role. (ADR-015) |
| V-17 | **HIGH** | quiz correct\_option\_id server-side only | REVOKE SELECT on quiz\_questions.correct\_option\_id from app\_role. Answer never sent to Flutter app during active session. |
| V-18 | **HIGH** | Content release time enforced server-side | event\_documents.released\_at is enforced at API layer: WHERE released\_at IS NULL OR released\_at <= NOW(). Never trust client-side time for release decisions. |
| V-19 | **LOW** | Demo credentials not in release build | Wrapped in kDebugMode — invisible in APK |

## **8.3  Offline Support**

The app uses Hive (encrypted AES-256) as an offline cache with stale-while-revalidate: cached data is shown immediately while a background refresh runs. Cache TTLs per data type:

| Data Type | TTL | Behaviour When Offline |
| ----- | ----- | ----- |
| Events / Schedule | 1 hour | Shows last cached schedule. No crash. |
| Announcements | 30 minutes | Shows last cached feed. |
| Induction Modules | 24 hours | Module list available. Resources require the internet. |
| Club Directory | 6 hours | Shows last cached club list. |
| Campus Locations | 7 days | Search and directions work fully offline. |
| Map Tiles (OSM) | Browser tile cache | Requires internet. Degrades gracefully with grey tiles. |

## **8.4  Scalability Design**

The system is designed for 1,000 DAU at induction with the ability to scale horizontally if the college grows. Key decisions that enable scaling without rewrites:

* Stateless API process: all shared state (sessions, upvote counts, PubSub) in Valkey — any number of API containers can be added.

* PgBouncer in transaction mode: 500 app-level connections map to 20 real PostgreSQL connections. Adding replicas requires only a connection string change.

* Valkey-first upvote counting: DB is updated every 10 seconds by a sync job — not on every vote click.

* Async announcement fan-out: POST /announcements returns 201 immediately; email/push delivery is background-queued in 200-user batches.

* Firebase Storage for file serving: module resources and map SVGs served directly from Firebase Storage — backend not in download path, preserving Oracle VM bandwidth at 2000-student scale.

* At 2000 students: Valkey five-check pipeline handles ~7 scans/sec sustained. PgBouncer 500→20 pool sufficient. Single Oracle ARM VM may need upgrade if WebSocket connections + AttendX scans peak simultaneously — load-test before induction day.

* Jittered WebSocket reconnect: prevents thundering herd crash loops after server restarts.

# **9\. Screen Inventory**

All screens are registered in GoRouter with auth and role guards. New screens added by the frontend team must be added to app\_router.dart and the route permission map.

| Screen | Route | Min Role | Status |
| ----- | ----- | ----- | ----- |
| Splash Screen | /splash | None | Complete — auth check, navigates to login or home |
| Login / Register | /auth/login | None | Complete — real API call in Phase 1 |
| Home Dashboard | /home | Student | Complete UI — real data wired in Phase 2 |
| Campus Navigation | /map | Student | Complete UI — real data wired in Phase 3 |
| Announcements Feed | /announcements | Student | FE team building — backend ready Phase 2 |
| Announcement Detail | /announcements/:id | Student | FE team building |
| Events List | /events | Student | FE team building — backend ready Phase 2 |
| Event Detail | /events/:id/detail | Student | FE team building |
| Live Q\&A | /events/:id/qna | Student | FE team building — backend \+ WS ready Phase 4 |
| Club Directory | /clubs | Student | FE team building — backend ready Phase 3 |
| Club Detail | /clubs/:id | Student | FE team building |
| Induction Modules | /modules | Student | FE team building — backend ready Phase 3 |
| Module Detail | /modules/:id | Student | FE team building |
| User Profile | /profile | Student | FE team building |
| Admin Panel | /admin | Admin | React Vite web app (PWA-installable). Not a Flutter screen. See §5.11. |
| AttendX Scan | /sessions/:id/scan | Student | Feedback card → QR scanner. See §5.9–5.10. |
| Session Feedback | (modal within scan flow) | Student | Mandatory 1–5 star rating + optional comment before scan activates. |
| Guest Login/Register | /guest/auth | None | Separate guest auth flow. Name, mobile, purpose required. |
| Guest Home | /guest/home | Guest | Public events, announcements (audience=all), campus nav read-only. |
| Event Documents | /events/:id/documents | Bearer | List of documents linked to an event (released only). Tap to view/download. Download tracked via content\_access\_log. |
| Advisor Group | /advisor/group | Faculty Advisor | List of 15 assigned students, mentor info, morning/evening attendance grid per induction day. |
| Quiz Join | /quiz/join | Student | Enter 6-char session\_code to join a live quiz. |
| Quiz Session | /quiz/session/:id | Student | Live quiz screen: question display, answer selection, timer, leaderboard reveal. |
| Notifications Inbox | /notifications | Bearer | In-app notification history. Unread count badge on bottom nav. |
| App Feedback | /feedback | Bearer | Submit bug report, suggestion, misleading info report. |
| Club Detail | /clubs/:id | Bearer | Club profile (logo, banner, category, members, events, announcements). Join/leave flow. |

| ℹ  React (Vite) Dashboard Screens (separate web application, not Flutter) |
| :---- |
| Admin Dashboard — Users, Event Approval, Announcements, AttendX Oversight, Content Moderation, AI Analytics (FUTURE) |
| Faculty Incharge Dashboard — Club Management, Member Requests, Club Announcements, AttendX (club sessions), Feedback Overview |

# **10\. Development Phases**

**⚠ Duration and Status columns superseded 2026-07-24 — see `SEVEN_DAY_PLAN.md` for the current timeline (7 days, full scope, no feature cut).** The Deliverable column below is corrected and still the reference for *what* each phase builds; the Duration/Status columns reflect the original 9-week estimate and are kept only for historical comparison — do not schedule against them.

**Content corrections made 2026-07-24, independent of the timeline change:**
- **Guest Access** and **Content Access Tracking** were missing from every phase row despite being 2 of the 15 features in `tasks.md`'s build list — added to Phase 1 and Phase 4 respectively below (they ride along with Auth and Event Documents, sharing tables/dependencies with those features).
- Phase 4 previously listed "event scheduling" as a deliverable — **this feature was removed in schema v4.2 (ADR-017)**; `event_schedules`/`event_instances` don't exist. Removed from the deliverable list.
- Phase 9's "Extras" bucket previously marked **App Feedback** and **Induction Marks** as FUTURE — but both are 2 of the 15 features in `tasks.md`'s core build list, not deferred extras. Moved into required scope (Phase 6 below). `direct_messages` was also listed separately in Phase 9 — it's already covered under Phase 4's Announcements entry (`_TRACKER.md`'s own note confirms this), removed as a duplicate. `data_import_jobs` (bulk import/export) is an Admin Dashboard capability, folded into Phase 5 below rather than listed separately. Only genuinely deferred items remain in Phase 8/9: AI features and `user_passkeys` (WebAuthn) — both are enhancements on top of already-working core features, not distinct required capabilities for induction day.
- **Anti-Ragging Reporting** (new in v4.3, not in the original 15-feature list) added to Phase 6. Flagging clearly: `antiragging_reports`' schema and API are buildable this week, but ADR-040 itself notes this feature is "flagged for institute/policy review" given its regulatory weight — that's an external dependency on institute input, not a technical scope item, and may not resolve within 7 days regardless of how the build goes.
- Table count corrected: 65 → 67 (v4.3, see `MASTER_REFERENCE_INDEX.md`).

| \# | Phase | Duration (historical, see note above) | Deliverable |
| :---: | ----- | ----- | ----- |
| **0** | Foundation | 4 days (historical) | Oracle Cloud VM (Hyderabad — ap-hyderabad-1) setup, Docker Compose (Postgres+Valkey 9+PgBouncer+Strapi+Bun), all 67 DB tables (v4.3 migrations via Drizzle Kit), Cloudflare Tunnel, Firebase project (asia-south1/Mumbai), seed data (including staff accounts for Debansu+Sarthak), health endpoint |
| **1** | Auth End-to-End | 4 days (historical) | Login screen hits real API; JWT in Keychain; all security V-01–V-09 closed; **Guest Access** (separate auth middleware, public-content-only access, added 2026-07-24 — was missing from this table) |
| **2** | Home Screen Data | 5 days (historical) | Home widgets show real events and announcements; offline Hive cache |
| **3** | Features | 5 days (historical) | Campus Navigator (two-level Dijkstra, campus\_* tables, Firebase Storage SVG overlays, resume nav, locked routes); clubs + club enrichment (logo/banner/category); Strapi CMS integration (9 content types incl. club-page, /api/cms/* proxy); \_mockDirectionFor() deleted |
| **4** | Realtime | 7 days (historical) | Q\&A (qna\_boards model, WebSocket); AttendX (five-check pipeline, dispute/override/fallback, scan summary, display grants, mentor/colleague QR display + staff full-bypass, Faculty Advisor Group sessions incl. group-scoped-within-event); Live Quiz (WebSocket); Event Documents (released\_at); **Content Access Tracking** (content\_access\_log, added 2026-07-24 — was missing from this table); announcement fan-out (categories + emergency + club-scoped + lost\_found + advisory\_group). (Corrected 2026-07-24 — "event scheduling" removed from this list; that feature was dropped in schema v4.2, ADR-017, and doesn't exist.) |
| **5** | Dashboards | 4 days (historical) | React (Vite) Admin Dashboard (user mgmt, event approval, AttendX oversight, **bulk import/export via data\_import\_jobs** — folded in 2026-07-24, was listed separately under "Extras"); React (Vite) Faculty Incharge Dashboard (club mgmt, member requests, advisor-group views) |
| **6** | Remaining Features | 4 days (historical, was "Hardening") | **App Feedback** and **Induction Marks** (moved into required scope 2026-07-24 — both are core features per tasks.md's 15-feature list, not deferred extras as this table previously implied); **Anti-Ragging Reporting** (new v4.3 — schema/API buildable now, but see the institute/policy-review note above; treat as a real external-dependency risk, not a technical task) |
| **7** | Hardening & Handover | 4+2 days (historical, merged) | k6 load test at 2000 VUs; Grafana live; full manual regression pass across all 16 features; Oracle VM verified; Cloudflare Tunnel stable; IT staff trained on Docker Compose ops; real seed data; README tested end-to-end by someone who didn't write it; release APK via Firebase App Distribution |
| **8** | AI Features | 5 days (historical) | FUTURE, genuinely deferred (unchanged by the 7-day plan) — ai\_query\_log Text-to-SQL for admin analytics; ai\_conversations RAG student chat; Gemini 3.5 Flash integration |
| **9** | Extras | 3 days (historical) | FUTURE, genuinely deferred (unchanged by the 7-day plan) — user\_passkeys WebAuthn login only (App Feedback, Induction Marks, direct\_messages, and data\_import\_jobs removed from this row 2026-07-24 — see corrections above; none of them are actually deferred) |

Total estimated duration: **see `SEVEN_DAY_PLAN.md`** (superseded the "9 weeks from Phase 0 start" estimate this line originally gave). Flutter mobile and React Vite dashboards still run in parallel, connecting to backend endpoints as each phase completes — `SEVEN_DAY_PLAN.md`'s stream model is this same principle applied more aggressively.

# **11\. Out of Scope for v1**

The following features have been identified during planning but are explicitly deferred. They are not blocked by architecture — the database schema includes the tables and columns they require — but they will not be built before handover.

| Deferred Feature | Why Deferred / What Is Already In Place |
| ----- | ----- |
| Gamification (points, leaderboard) | user\_points and point\_events tables are in the schema. Not wired to any UI or API in v1. |
| AI / LLM Assistant (Phase 8) | Architecture now defined (ai\_query\_log + ai\_conversations in schema v4.2, deferred; Gemini 3.5 Flash API — corrected 2026-07-19, was 1.5 Flash). Deferred to Phase 8 — post-handover. Not in v1 release. |
| Mentorship Chat (peer matching) | Requires separate messaging infrastructure (WebSocket per user pair, not per session). Not within the scope of induction week. |
| ~~QR Code attendance scan~~ | AttendX is a full designed feature in Phase 4. See §5.9. |
| ERP integration (marks, hostel, canteen, timetable) | Requires institute ERP access. Deferred. Stub tables in schema (class\_enrollment\_cache etc.) ready when access confirmed. |
| iOS (app + support) | Android/APK only for v1 (merged 2026-07-24 — was two overlapping rows). iOS build is possible with the same Flutter codebase post-launch, but requires a separate App Store submission; the backend and content\_progress (renamed from module\_progress in v4.0) already work cross-platform, so this is a client/distribution deferral, not a backend one. |
| Multi-language support | English only for v1. String externalization is the Flutter team's responsibility. |
| Library integration | No API for the existing library system. Separate project. |
| BLoC state management | Current setState \+ service pattern is sufficient. BLoC is v2 if screen count grows significantly. |
| Password reset via email | password\_reset\_tokens table is schema-ready. Deferred until college SMTP is provisioned. Staff (admin) initiated reset is the current fallback via PATCH /admin/users/:id/reset-password. |
| Multi-institution (multi-tenant) | Corrected 2026-07-24 — previously claimed tenant\_id columns already exist on core tables; they do not, anywhere in schema v4.2 (verified by full-text search). Not deferred-with-groundwork-laid, simply not designed: this is a single-institution schema today. If multi-institution support becomes a real requirement, it needs a deliberate design pass (which tables need a tenant\_id, index/constraint implications, row-level-security vs. app-layer filtering) — not just adding a nullable column after the fact. |

# **12\. Constraints & Assumptions**

## **12.1  Constraints**

* The system must run at zero ongoing cost. Oracle Cloud Always Free ARM VM provides permanent free compute without requiring college-owned hardware.

* Ongoing operating cost must be zero — Oracle Cloud Always Free + Firebase free tiers + Cloudflare Tunnel free tier achieve this. One-time Google Play fee: $25.

* The system must be maintainable by IT staff who know Linux but not Flutter or TypeScript.

* The release APK must be distributable via a URL — no app store for v1.

* Only Android is supported in v1. iOS requires App Store review which is outside the timeline.

* Email delivery is deferred — college SMTP or alternative will be provisioned when password reset feature is activated.

## **12.2  Assumptions**

* Oracle Cloud Always Free ARM VM provides 4 OCPU, 24GB RAM, 200GB block storage — no college hardware required. Oracle account created and VM running in ap-hyderabad-1 before Phase 0.

* Oracle Cloud VM has full internet access for outbound calls to Firebase (FCM, Storage, Crashlytics), Cloudflare Tunnel, Gemini API, and OpenStreetMap tile loading.

* Firebase project is created with Cloud Storage bucket in asia-south1, FCM enabled, and service account credentials available before Phase 0.

* Strapi v5 CE is configured with silicon\_cms PostgreSQL database as a separate service in Docker Compose before Phase 3.

* pg\_trgm PostgreSQL extension enabled before quiz category search index is created.

* Students will have Android devices capable of installing APKs from unknown sources.

* Faculty and admin accounts will be created before Induction Day by the development team.

* Real campus GPS coordinates and room numbers will be provided to the team for the location's seed data.

* Cloudflare Tunnel token is configured and the tunnel is running before external access is required.

* The IT department will attend a 2-hour handover session before Induction Day covering Docker Compose operations, Cloudflare Tunnel management, and Oracle VM access.

# 

# **13\. Risks & Mitigations**

| \# | Risk | Likelihood | Mitigation |
| :---: | ----- | ----- | ----- |
| R1 | Oracle VM goes down during induction day | Very Low | Oracle Always Free has 99.9% SLA. Docker restart:unless-stopped. Grafana alert fires if API is unhealthy. Oracle sends maintenance notice in advance. |
| R2 | 2000 students open the app simultaneously at 9am | High | Valkey caching means events/announcements served without DB hits. k6 load test at 2000 VUs required before induction day. Oracle ARM VM (4 OCPU/24GB) may need compute upgrade if WebSocket + AttendX peak simultaneously. |
| R3 | WS thundering herd after any restart | Medium | Jittered exponential backoff ensures 500 clients reconnect over 30+ seconds, not simultaneously. |
| R4 | Faculty posts wrong information to all students | Low | Announcement edit/delete available to admin. Expires\_at field can immediately hide outdated content. |
| R5 | Student data loss (DB corruption) | Very Low | Daily pg\_dump backup to /data/backups. 30-day retention. Tested restore procedure in RESTORE.md. |
| R6 | APK not installable on student devices | Low | Firebase App Distribution handles installation cleanly. Fallback: APK download link from campus WiFi. STUDENT\_DISTRIBUTION.md documents both methods. |
| R9 | Cloudflare Tunnel goes down | Very Low | Core app on campus WiFi still routes internally. External access (dashboards from off-campus) temporarily lost. Cloudflare SLA is 99.9%. Fallback: direct VM IP access on VPN. |
| R10 | Firebase Storage unavailable | Very Low | Map SVGs + speaker avatars + club logos/banners temporarily inaccessible. Attendance scanning, auth, Q\&A, quiz all continue. Hive cache serves last-fetched content. |
| R13 | Strapi service unavailable | Very Low | CMS content (9 content types including club-page rich content) temporarily unavailable. All silicon\_app features continue. Hive cache serves last-fetched CMS data. Docker restart:unless-stopped handles transient failures. |
| R11 | Gemini API rate limit hit (corrected 2026-07-24 — removed a stale "15 RPM" figure that belonged to the now-shut-down Gemini 1.5 Flash; check aistudio.google.com/rate-limit for the current Gemini 3.5 Flash free-tier limit rather than trusting any cached number, per the Glossary entry) | Low | AI features are admin/faculty tools only, not student-facing during events. Request queue with 1-2s delay. Affects analytics queries only — core app unaffected. |
| R12 | Oracle VM maintenance during induction | Very Low | Oracle notifies in advance. Schedule critical sessions around maintenance windows. Admin dashboard shows server status banner. |
| R7 | GPS coordinates for campus map are wrong | Medium | Coordinates verified against Google Maps before seed data is finalised. Manual override available via admin API. |
| R8 | IT staff cannot operate system after handover | Low | README.md tested on a fresh machine by a non-developer. RESTORE.md tested end-to-end. 2-hour hands-on session. |

# **14\. Design System**

## **14.1  Colour Palette**

| Token | Hex | Usage |
| ----- | ----- | ----- |
| primary | **\#164296** | AppBar, buttons, active nav tab, feature card accents |
| primaryDark | **\#0D2B63** | Headings, logo text |
| primaryContainer | \#D6E4FF | Card backgrounds, selected chip background |
| secondary | **\#F59E0B** | Warning badges, pending status |
| success | **\#16A34A** | Live event indicator, correct answer chip |
| error | **\#DC2626** | Error messages, rejected status, notification dots |
| background | \#F5F7FC | Scaffold background, screen background |
| surface | \#FFFFFF | Cards, bottom navigation, modal sheets |
| onSurface | \#0F172A | Primary text colour |
| muted | \#94A3B8 | Secondary text, timestamps, helper text |

## **14.2  Typography**

Font family: Plus Jakarta Sans (loaded via google\_fonts package). Text scaling is fixed at 1.0x — the app does not respect system font size settings to maintain layout integrity.

| Style | Size | Weight | Used For |
| ----- | ----- | ----- | ----- |
| Display / App Title | 28sp | ExtraBold 800 | Splash screen logo text |
| Headline | 18–22sp | Bold 700 | Section headings, screen titles |
| Title Large | 16–17sp | SemiBold 600 | AppBar title, card titles |
| Body Large | 13–14sp | Regular 400 | Announcement content, body text |
| Label Medium | 11–12sp | SemiBold 600 | Chips, badges, status tags |
| Label Small | 10sp | SemiBold 600 | Bottom nav labels, timestamps |

## 

## **14.3  Components**

* Feature Card: white rounded card (radius 18), coloured icon container (radius 12), scale animation on tap (0.94x, 120ms), HapticFeedback.selectionClick(). Badge overlay for unread count.

* Announcement Item: expandable accordion with chevron animation. Category chip (colour-coded by type). Blue bullet dot for unread items. Attachment button inside expanded view.

* Bottom Navigation: custom snake indicator animation (300ms, easeOutCubic). Active icon switches between outlined and filled variant. Hidden on tablets (NavigationRail shown instead).

* Loading State: LoadingSkeletonWidget (pulsing grey lines). Used universally across all data-loading screens.

* Error State: CustomErrorWidget (shown by Flutter's ErrorWidget.builder override in main.dart). Recovers automatically after 5 seconds.

* Empty State: EmptyStateWidget with contextual message. Used when the API returns an empty array.

# 

# **15\. Glossary**

| Term | Definition |
| ----- | ----- |
| **Argon2id** | Password hashing algorithm. GPU-resistant. Parameters: memoryCost=64MB, timeCost=3, parallelism=1. |

| **AttendX** | The QR-based attendance system built into SiliconInduction. Five-check pipeline (HMAC, timestamp, nonce, session window, device\_hash) runs entirely in Valkey before any Postgres write. |
| **Cloudflare Tunnel** | Encrypted outbound tunnel from the Oracle VM to Cloudflare's edge. Provides public HTTPS access with no inbound ports opened. SSL auto-provisioned. Free. |
| **device\_hash** | SHA-256 of \{android\_id or identifierForVendor\}:\{app\_install\_uuid\}. Used for one-device-per-session dedup in AttendX. Wire value is HMAC-signed to prevent forgery in transit. |
| **FCM** | Firebase Cloud Messaging — Google's push notification service. Free at institute scale. |
| **Firebase Storage** | Google Firebase's file storage service. Used for module resources, map SVGs, and speaker avatars. asia-south1 bucket. 5GB free. |
| **Five-Check Pipeline** | AttendX scan validation: ① HMAC ② Timestamp ③ Nonce GETDEL ④ Session window ⑤ device\_hash dedup. All in Valkey before Postgres. |
| **Gemini 3.5 Flash** | Google's LLM used for AI features. Free tier — corrected 2026-07-19 from Gemini 1.5 Flash, which is fully shut down (a first-pass replacement, 2.5 Flash-Lite, was also rejected — retires Oct 16, 2026). Exact current rate limits: check aistudio.google.com/rate-limit directly, not a cached figure. Used for Text-to-SQL (admin analytics) and RAG (student chat). |
| **Oracle ARM VM** | Oracle Cloud Always Free ARM-based VM. 4 OCPU, 24GB RAM, 200GB storage. Permanent free tier. Hyderabad region (ap-hyderabad-1) — corrected from Mumbai in v1.5; institute is in Bhubaneswar, Odisha, and Hyderabad (~837km) is substantially closer than Mumbai (~1362km). |
| **RAG** | Retrieval-Augmented Generation. AI technique: relevant data fetched from DB, passed as context to LLM with the user's question. Used for student chat assistant. |
| **Hive** | Lightweight key-value store for Flutter. Used as offline cache with AES-256 encryption. |
| **JWT** | JSON Web Token. Access tokens expire in 15 minutes. Refresh tokens expire in 7 days (extended during induction week). |
| **PgBouncer** | PostgreSQL connection pooler. Transaction mode. Maps 500 app connections to 20 real DB connections. |
| **PRD** | Product Requirements Document. This document. |
| **Valkey** | Binary-compatible Redis replacement maintained by the Linux Foundation. Same protocol, same clients, same commands. Deployed as valkey/valkey:9-alpine. Replaces Redis in this project. |
| **Valkey PubSub** | Valkey publish/subscribe. Used to fan out WebSocket Q\&A events to all connected API instances. |
| **SRS** | Software Requirements Specification. More detailed technical spec — separate document. |
| **qna\_boards** | Board model for Q\&A. Boards can be event/club/batch/college/standalone scoped (schedule scope removed in v4.2 along with event\_schedules). All questions belong to a board. |
| **SIC** | Student Identification Code. Institute-assigned opaque username. e.g. 24BCSH86. Used as login key. Never parsed by the app. |
| **Strapi** | Headless CMS (v5 CE) running as separate Docker service with silicon\_cms DB. Manages 9 content types (including club-page for rich club editorial content). Editorial content is authored in Strapi; silicon\_app queries it via /api/cms/* proxy. |
| **content\_progress** | Replaces module\_progress (v4.0). Tracks student progress on both Strapi modules and quiz sessions via content\_ref\_id (TEXT, no FK to preserve DB isolation). |
| **Stale-while-revalidate** | Cache strategy: return stale cached data immediately, then update cache in background. |
| **Thundering Herd** | When many clients reconnect to a server simultaneously, overwhelming it. Prevented by jittered backoff. |
| **UUIDv7** | Time-ordered UUID. Sequential B-tree insertions — avoids index fragmentation vs random UUIDv4. |
| **staff** | A separate user\_type ('staff') for system operators. staff.staff\_role: 'admin', 'developer', or 'it\_support'. Not teachers. Admin and developer (Debansu, Sarthak) are staff. Introduced in ADR-015. |
| **student\_mentor** | A student sub-role, assigned via faculty\_advisor\_groups.student\_mentor\_id (v4.3 — was a standalone student\_mentors table). One per Faculty Advisor Group per year. Assists advisor by displaying QR for morning/evening AttendX sessions. Cannot create sessions. |
| **event\_documents** | Table linking Strapi documents to events with a configurable released\_at timestamp. Enables pre-event and post-event document release. |
| **content\_access\_log** | Table recording first document view/download per student (UNIQUE constraint). Used to verify student has downloaded study material before quiz. |
| **session\_slot** | Field on attendx\_sessions ('morning'/'evening'/'full\_day'/'custom'). Used for advisor group twice-daily attendance sessions. |
| **ADR-015** | Architectural Decision Record 015: Admin and Developer are separate 'staff' user type, not teachers with boolean flags. Supersedes ADR-010. |

