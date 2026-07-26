# Dashboards Design Document
## Smart Silicon Induction Ecosystem — Admin / Developer / Teacher

**Document Version:** 2.8.0
**Status:** Approved for Implementation — Mobile Navigation Fixed (Sidebar Is Now a Real Drawer Below 840px)
**Companion to:** `FRONTEND_DESIGN.md` v4.13.0 (the student-facing mobile app spec)

---

## 1. Overview

Three role-specific dashboards, each a standalone, installable Progressive Web App:

| Role | File | Purpose |
|---|---|---|
| Admin | `admin-dashboard.html` | Program-wide oversight: overview stats, today's schedule, announcement reach, quick actions, content approvals, squad progress |
| Developer | `developer-dashboard.html` | Internal engineering view: system uptime/latency/error stats, response-time chart, resource usage, service health, recent deployments |
| Teacher | `teacher-dashboard.html` | Session-level tool: live QR check-in, roster, attendance progress, session broadcast |

Each is a separate app with its own manifest, service worker, and icon set — installing one does not install the others, and each works fully offline once cached. All three, plus the student mobile app, now share one design language built directly from the reference Figma file (`smart-induction-app`) rather than an original exploration.

## 2. Revision history

### 2.1 v2.8.0 — Sidebar becomes a real drawer below 840px, instead of just disappearing

§3's own "Sidebar nav" bullet had said since v2.4.0 that "a true responsive sidebar-to-drawer pattern is a follow-up, not in this revision" — flagged as future work, not a bug, because at the time every dashboard was a single page and losing sidebar access below 840px lost nothing (there was nowhere else to go anyway). That stopped being true the moment §2.2/§2.3 gave each dashboard more than one page: below 840px, the sidebar still just vanished (`display:none`), and with it went the *only* way to reach Users, Announcements, Logs, or API & Services — a real, load-bearing gap once there were multiple pages to lose access to, not a cosmetic one.

Fixed in all three dashboards with the same pattern: a hamburger button appears in the topbar only below 840px; tapping it turns the sidebar from `display:none` into a `position:fixed` panel that slides in via `transform`, with a semi-transparent backdrop behind it; tapping any nav link, or the backdrop itself, closes it again. Verified at 390px (the same width the device showcase's own Mobile View renders at) for all three dashboards: sidebar starts off-screen, hamburger opens it, clicking a nav link both navigates and closes the drawer, clicking the backdrop area alone closes it without navigating — plus a full desktop-viewport regression pass (hamburger stays hidden, existing nav/theme-toggle/approve-reject/toggle-switch behavior all unaffected). The device showcase's own caption text, which had described the old collapse-and-disappear behavior, is corrected to describe the drawer instead.

### 2.2 v2.7.0 — A second new section for Admin and Developer

Continuing §2.3's pattern (each new page comes from a sidebar item the dashboard already listed but never built), rather than a fixed target count:

*   **Admin → Announcements.** A management list for the same three categories Announcements already uses elsewhere in the ecosystem (Official/Academics/Clubs — matching the mobile app's Announcements screen and `app-states.html`'s Apply Filters exactly, not a new taxonomy), each row showing a status (Sent/Scheduled/Draft), plus a "New Announcement" primary action. The category filter chips are genuinely wired this time (not the visual-only kind §2.3 shipped for Users' segmented filter) — reuses `design.html`'s `.fchip`/`.fchip.on` component directly, keyboard-accessible from the start.
*   **Developer → API &amp; Services.** The existing Overview "Services Status" list (name + healthy/unhealthy dot) expanded into a full detail view: uptime percentage and p95 latency per service, plus a genuine Degraded state on one row (Firebase FCM) so the page demonstrates more than the all-healthy case Overview's summary always shows.
*   Teacher was left alone this pass — its sidebar's one remaining gap (Settings) was already filled in §2.3, and its other nav items (Session Check-in, Roster & Attendance, Broadcast) are sections within Today's Sessions by design, not separate pages waiting to be split out.

### 2.3 v2.6.0 — Sidebar navigation is real; one new section built per dashboard

Through v2.5.0, every `.sb-link` in all three sidebars was a static, unclickable `<div>` — visual documentation of intended navigation, not working navigation. Two things changed together:

*   **Sidebar links are now real navigation.** Each dashboard's Overview content was wrapped in a `.page-view[data-page="overview"]` container; clicking any `.sb-link[data-page]` toggles which `.page-view` is visible and which sidebar item reads active, keyboard-operable from the start (`tabindex`, `role="button"`, Enter/Space) rather than needing a later accessibility retrofit like `design.html` did. Every other sidebar item not yet listed below still has no `data-page` and remains an inert label — clicking it does nothing, same as before.
*   **One new page per dashboard, chosen from each sidebar's own already-listed-but-unbuilt items** rather than invented from scratch:
    *   **Admin → Users.** A searchable, filterable table (name, role badge, squad, attendance status, row actions), matching the "Users" sidebar entry that existed since v2.0.0 with no page behind it.
    *   **Developer → Logs.** A searchable, level-filterable request/error log table (timestamp, level badge, service, message) in `--font-mono`, matching the "Logs" sidebar entry.
    *   **Teacher → Settings.** A profile/notifications/session-defaults form using toggle switches and text inputs, matching the "Settings" sidebar entry listed in §4.3.
*   **A real structural bug, found and fixed in the process.** Wrapping Teacher's existing Overview content in the new page-view container left its closing `</div>` short by one — the new Settings page ended up nested *inside* the still-open Overview container instead of beside it, which (since a `display:none` ancestor forces every descendant's computed size to zero regardless of the descendant's own CSS) made Settings' entire content report zero width and height the moment Overview became inactive, despite Settings' own markup and CSS being completely correct in isolation. Caught by comparing `.main`'s actual child count (1, should have been 3) against what the markup implied, not by anything visual. Admin and Developer were checked against the same failure mode and don't have it — this was specific to Teacher's file having a slightly different original indentation pattern that the edit's text-matching didn't account for.

### 2.4 v2.5.0 — PWA files are now real, not just referenced

These dashboards are becoming the actual build reference for the frontend, not just illustrative mockups — that raised the cost of §5's PWA section describing files that didn't actually exist anywhere in the delivered set, referenced by all three dashboards' `<head>` since v1.0.0 but never built. Fixed outright rather than left flagged:

*   **Built all three manifests, service workers, and icon sets** — `{role}-manifest.json`, `{role}-sw.js`, and `icons/{role}-favicon-32.png` / `-192.png` / `-512.png` / `-apple-touch-180.png` for admin, developer, and teacher. Icons are a simple graduation-cap mark on Electric Blue (`#2F5BFF`) — a placeholder brand mark, not final art, but a real PNG file at every referenced size rather than a broken link.
*   **Service worker strategy is network-first with cache fallback**, not the cache-first-app-shell approach §5 previously described — a dashboard wants live data first whenever it's reachable, and should only fall back to the last-cached shell when the network request genuinely fails. §5 below now describes what's actually implemented rather than a strategy that was never built.
*   **Verified end-to-end, not just that the files exist:** served all three dashboards over local HTTP, confirmed each manifest resolves and every icon it references loads, confirmed each service worker registers and reaches `active` state, then loaded a dashboard once, went offline, and confirmed it still renders from cache on reload. "Installable · Works offline" is a true statement about these files now, not aspirational copy.

### 2.5 v2.4.0 — Teacher dashboard moves to the shared sidebar shell; device-showcase previews made self-contained

Two changes, neither touching the token system or component visuals:

*   **Teacher dashboard: sidebar shell.** Teacher now uses the exact same `.sidebar`/`.sb-brand`/`.sb-nav`/`.sb-link`/`.sb-account` shell as Admin/Developer instead of the v2.0.0-era topbar-only layout (see §2.8's original note on why Teacher was held back). Nav: Today's Sessions, Session Check-in, Roster & Attendance, Broadcast, Settings — mapped directly onto the sections already on the page, with Today's Sessions active by default. Account switcher reads "Prof. Iyer / Faculty." The topbar itself moved inside the main content column (page greeting on the left, theme toggle + install button on the right), matching Admin/Developer's topbar pattern rather than the old fixed full-width bar. Sidebar collapses at `840px`, same breakpoint as the other two. This was a deliberate implementation choice made ahead of a dedicated Teacher Figma frame, not a reference-driven change — if a Teacher-specific frame arrives later, this nav is the first thing to check against it.
*   **Device showcase made self-contained.** The Desktop Window / Mobile View preview iframes previously loaded via `src="{role}-dashboard.html"` — a same-directory relative reference that only resolves when the file is opened alongside its siblings (a real folder or web server). In several common viewing contexts — most notably a sandboxed single-file preview — that reference can't resolve, and the iframe fails silently, rendering a broken-resource icon instead of the dashboard. Fixed by populating both iframes via `srcdoc`, built from the current document's own already-loaded markup (`document.documentElement.outerHTML`) rather than issuing a fresh fetch for a sibling file. The showcase now renders correctly whether the file is opened standalone, from a folder with its siblings, or from a server. The existing `window.self !== window.top` recursion guard now also gates the `srcdoc` population itself, so an embedded copy never tries to re-populate its own nested showcase.
*   **Housekeeping.** Teacher's token set was padded out to match Admin/Developer exactly (`--danger`, `--info`, `--purple`, `--cyan`, `--icon-*`, `--on-primary`, `--border-subtle`, `--primary-disabled` — none currently used by Teacher, added so a future Teacher-only feature doesn't silently resolve an unset variable). The Approval Queue/Squad Overview row (Admin) and the Services Status/Recent Deployments row (Developer) had an inline `style="grid-template-columns:1fr 1fr;"` that silently defeated their own documented collapse-to-one-column breakpoint (`1000px`/`960px` respectively) — inline styles win over stylesheet rules regardless of media query. Both now use a `.two-col` modifier class with the breakpoint rule attached to the class instead of the element, so they actually collapse as documented. All three dashboard footers, which had been frozen at `v2.0.0` since that layout revision despite several rounds of fixes since, now read `v2.4.0`.

### 2.6 v2.3.0 — Dark mode reconciled against the actual source spec

`FRONTEND_DESIGN.md` (now at v4.13.0) and the reference implementation (`design.html`) were made available after v2.2.0 shipped. Comparing them against the dashboards revealed that **v2.2.0 fixed the right symptom for the wrong reason.**

The actual root cause was never a bad hex value — it was that the dashboard CSS applied the *wrong token* to several elements. Per `FRONTEND_DESIGN.md` §2.3 ("Cards sit on Surface... not directly on Background — this two-step separation... must be preserved") and §6.2's token block, and confirmed by `design.html`'s own working dark mode (`.topbar`/`.phone-screen` use `--bg`; cards like `.banner`/`.timeline`/`.q-card` use `--surface`; small in-card elements like `.pwa-badge`/`.step-circle`/`.segmented` use `--surface-elevated`), the original spec values were correct all along:

*   `--bg` (`#09090B`) = the app canvas — darkest layer.
*   `--surface` (`#111827`) = cards/panels — lighter, sits on the canvas.
*   `--surface-elevated` (`#1E293B`) = small elements sitting *inside* a card (chips, pills, buttons) — lighter still.

The dashboards had `body` on `--surface-elevated` (should be `--bg`) and every panel on `--bg` (should be `--surface`) — an inverted assignment, not an inverted palette. **v2.3.0 reverts every dark token to the exact `FRONTEND_DESIGN.md` v4.13.0 values** (undoing v2.2.0's custom hex scale, including its lightened status-badge fills, which are unnecessary once the palette is applied correctly — `FRONTEND_DESIGN.md` §5 already confirms every status bg/text pair clears AA on its own) and fixes the actual element→token mapping:

| Element | Was | Now |
|---|---|---|
| `body` (all three) | `--surface-elevated` | `--bg` |
| `.panel`, `.stat-card` (Admin/Developer) | `--bg` | `--surface` |
| `.pwa-badge` (all three) | `--bg` | `--surface` *(matches `design.html`'s own `.pwa-badge` rule exactly)* |
| `.session-chip` (Teacher) | `--bg` | `--surface` |
| `.mini-btn` Approve/Reject, `.status-chip.upcoming`, `.qa-row:hover` (Admin) | `--surface` | `--surface-elevated` *(bumped up one tier now that their parent panel is `--surface`)* |
| `.roster-toolbar input`, `.composer textarea` (Teacher) | `--surface` | `--surface-elevated` *(same reason)* |

`sidebar`/`.topbar` were already correct (`--bg`, matching `design.html`'s own topbar) and needed no change. `<meta name="theme-color" media="(prefers-color-scheme: dark)">` reverts to `#09090B` accordingly.

Net effect: dark mode now uses the *identical* neutral scale as `FRONTEND_DESIGN.md` and `design.html`, with zero dashboard-specific hex divergence — the documentation note at the end of §2.4 below is resolved.

### 2.7 v2.2.0 — Dark mode palette correction (superseded by v2.3.0 — see §2.6)

A design-vs-build review flagged that dark mode "looked bad," specifically the backgrounds. Root cause: **inverted elevation**. The page canvas (`--surface-elevated`, used on `body`) was set lighter than the panel/card background (`--bg`, used on the sidebar, topbar, and every panel), so cards rendered as darker holes sunk into a lighter backdrop instead of reading as raised surfaces. Light mode never showed this because its equivalent values happened to fall in the correct relative order by coincidence, not by design — dark mode needed its own deliberate pass, not a naive value inversion.

Fixed by re-deriving the whole dark neutral scale so lightness increases with elevation, matching how light mode already behaves conceptually (canvas darkest → recessed elements → panel lightest):

| Token | v2.1.0 | v2.2.0 | Role |
|---|---|---|---|
| `--surface-elevated` | `#1E293B` | `#0A0E18` | page canvas — now the darkest layer |
| `--surface` | `#111827` | `#101728` | recessed elements (inputs, chrome bars) |
| `--bg` | `#09090B` | `#151C2E` | panels/cards/topbar/sidebar — now visibly raised above the canvas |
| `--hairline` | `#1E293B` | `#26314B` | card borders — now distinguishable from the panel fill |
| `--border-strong` | `#334155` | `#3A4666` | hover-state borders |
| `--primary-soft` | `#172554` | `#1B2C63` | chip/icon-tint backgrounds, lifted slightly for presence |
| `--success-bg` / `--warning-bg` / `--danger-bg` / `--info-bg` | near-black tints (e.g. `#052E16`) | lighter tints (e.g. `#113B27`) | status badge fills — previously close enough to the old `--bg` to barely read as tinted; now distinct while keeping badge text at 5:1–7.9:1 contrast |

`<meta name="theme-color" media="(prefers-color-scheme: dark)">` in each file was updated from the old arbitrary `#111827` to `#151C2E` to match the corrected panel tone, so OS/browser chrome tints consistently with the app.

Verified with headless-browser renders (light mode untouched; only dark-mode neutrals, borders, and badge fills changed) and pixel-sampled to confirm the new luminance ordering and WCAG contrast on all badge text.

**Documentation note:** this correction is scoped to the three dashboard files only. `FRONTEND_DESIGN.md` v4.0.0's dark-mode token values (which the mobile app follows) have not been re-verified against this same elevation logic — until that companion doc is checked, treat the dashboard dark palette above as the source of truth for admin/developer/teacher, not `FRONTEND_DESIGN.md` §2.1/§6.2.

*Resolved in v2.3.0 (§2.3): `FRONTEND_DESIGN.md` (now available at v4.13.0) and `design.html` confirm the companion spec's dark tokens were correct all along — the dashboards just weren't applying them to the right elements. The custom palette above has been reverted in favor of the exact spec values.*

### 2.8 v2.1.0 — Device showcase, live QR code, and accessibility/interaction fixes

This revision does not change the visual design language — it adds one new shared component and resolves a handful of implementation gaps found in a design-vs-build review of v2.0.0.

*   **Device showcase.** Each dashboard now opens with a "Desktop & Mobile Preview" section showing the dashboard rendered inside a **Desktop Window** frame (1440×900, browser-chrome styling — traffic-light dots + address bar) and a **Mobile View** frame (390×844, phone-bezel styling — notch + rounded bezel), side by side. These are real `<iframe>` renders of the same file at true viewport widths, not scaled screenshots, so the sidebar collapse, stat-grid reflow, and grid stacking shown are the actual responsive CSS firing at those widths. An inline guard script (`window.self !== window.top`) detects when a copy of the page is running inside one of these preview frames and hides that copy's own showcase section, so the two frames render the plain dashboard rather than nesting further copies of the showcase.
*   **Live QR code (Teacher).** The Session Check-in panel's QR code is now a real, scannable inline SVG generated from the check-in code (`CHECKIN/AUD-A-ORIENTATION-D1`) rather than a reference to a placeholder image file. This keeps the file self-contained per the same no-library-dependency principle already used for the donut and line charts (§3), and removes the dashboard's dependency on `icons/session-qr.png` (see §5).
*   **Line chart consistency (Admin).** The Active Users sparkline now carries day-of-week axis labels, matching the labeled-axis treatment already used on Developer's Response Time chart — both are the same shared "line chart" component (§3), not two different ones.
*   **Touch targets (Admin).** Approve/Reject buttons in the Content Approval Queue are now ~44px tall (up from ~28px), meeting the row-action touch-target guidance in §6.
*   **Interaction completeness.** Reject (Admin's Approval Queue) now behaves symmetrically to Approve — marks the row done and shows a "Rejected" status chip in the danger color. Send (Teacher's broadcast composer) now clears the field and shows a brief "Sent ✓" confirmation instead of doing nothing on click.
*   **Count/row alignment (Admin).** The Approval Queue and Squad Overview panels show "+5 more pending" / "+15 more squads" footer links so the counts in each panel header aren't contradicted by the number of rows actually rendered.

*Device-showcase mechanism updated in v2.4.0 (§2.5): the same-file `src` reference in the first bullet above only resolved when the file was opened alongside its siblings; it's since been replaced with a `srcdoc`-based approach that needs no sibling file at all.*

### 2.9 v1.0.0 → v2.0.0

v1.0.0 was an original layout (topbar-only, no sidebar) using an indigo/ink minimalist palette invented without a reference design. v2.0.0 replaced both:

*   **Layout:** Admin and Developer now use the Figma reference's fixed-sidebar shell — brand mark + wordmark, a vertical nav list with an active-state highlight, and an account switcher pinned to the bottom — with a topbar for page title, date/range picker, notifications, and primary actions. This is a structural change, not a re-skin: components like the connected-timeline schedule, the donut chart, and the stat-tile row are new, built to match the reference screens directly.
*   **Palette:** every color in every dashboard is now Neutral Slate + Electric Blue (`FRONTEND_DESIGN.md` §2.1), replacing the earlier indigo/ink system entirely. Token names stay the same shape as before (background, surface, hairline, heading/body/secondary/muted, primary, primary-hover, primary-soft) so the rebuild only required swapping the token file, not rewriting component markup from scratch.
*   **Teacher dashboard:** no Figma reference screen exists for this role yet, so it keeps its v1.0.0 content (QR check-in, roster, broadcast) but is rebuilt on the new token set and topbar-only shell for visual consistency with Admin/Developer, pending a future Teacher-specific Figma frame. *(Superseded in v2.4.0 — see §2.5: Teacher moved onto the shared sidebar shell ahead of that Figma frame arriving.)*

## 3. Shared Design Foundation

All three dashboards use the exact token system specified in `FRONTEND_DESIGN.md` §2.1/§6.2 (Neutral Slate + Electric Blue, light and dark), with the same toggle behavior as the mobile app: respects `prefers-color-scheme` on load, manual override via a topbar toggle persists for the session. **Elevation rule (both themes), three tiers:** canvas (`--bg`, darkest — the page/app background) → cards and panels (`--surface`, lighter — sit on the canvas) → small elements inside a card, such as inputs, status chips, and secondary buttons (`--surface-elevated`, lightest — sit on the panel). Each layer reads as more raised than the one beneath it, regardless of theme. See §2.3 for the v2.3.0 fix that brought the dashboards in line with this rule — the mobile app and `FRONTEND_DESIGN.md` §2.3 followed it already.

**Shared components (component inventory as of v2.4.0):**
*   **Stat tile** — icon chip (tinted background matching the metric's semantic color) + label + large numeral + trend delta with an up/down arrow. Used identically in Admin (Total Students, Sessions Today, Live Q&A, Announcements, Today's Attendance) and Developer (API Uptime, Response Time, Requests, Error Rate, Active Users).
*   **Connected timeline** — dot-and-line schedule rows shared with the mobile app's Home screen, extended here with a status chip per row (Completed / Ongoing / Upcoming) since the dashboard view needs to show session state at a glance, not just time and place.
*   **Donut chart** — pure SVG (stroke-dasharray segments on stacked circles), center label + percentage, with a legend of bg-color-dot + label + numeric value per row. No charting library dependency — this keeps the file self-contained and matches the reference's simple 4-segment breakdown (Delivered/Opened/Pending/Failed).
*   **Line chart** — pure SVG polyline over a labeled axis, used for Active Users (Admin) and API Response Time (Developer), with a hover-style point marker on the Developer version to match the reference's tooltip callout. Both instances now render the axis consistently as of v2.1.0.
*   **Resource usage bar** — horizontal progress bar with a percentage and, where relevant, a "used / total" caption (Developer's CPU/Memory/Disk).
*   **Sidebar nav** *(all three dashboards as of v2.4.0)* — fixed-width (`220–236px`) left rail: brand block, scrollable nav list with `primary-soft` background + `primary` text/icon for the active item, and an account switcher row pinned to the bottom via flexbox. Below `840px` it becomes a slide-in drawer behind a hamburger trigger and backdrop, rather than disappearing outright — see §2.1 for why that stopped being optional. Teacher's nav (Today's Sessions, Session Check-in, Roster & Attendance, Broadcast, Settings) is an implementation-led mapping of its existing sections, not yet reference-driven — see §2.5 and §2.9.
*   **Device showcase frames** *(v2.1.0, self-contained as of v2.4.0)* — a Desktop Window (browser-chrome frame, 1440×900) and a Mobile View (phone-bezel frame, 390×844) at the top of every dashboard, so the real responsive breakpoints (sidebar collapse at `840px`, stat-grid reflow at `1100px`/`680px`, two-column stacking at `900px`/`960px`/`1000px`) are demonstrated live rather than described. Each frame is populated via `srcdoc` from the page's own already-loaded markup rather than fetching a sibling file by relative `src` — the latter only resolved when the file was opened alongside its siblings on a real filesystem or server, and failed silently (broken-resource icon, no error) in a standalone or sandboxed preview. A `window.self !== window.top` guard — checked before the `srcdoc` population runs, not only in CSS — prevents the embedded copies from rendering or populating their own nested showcase.

## 4. Role-Specific Content

### 4.1 Admin Dashboard
*   Sidebar: Overview, **Users**, Schedule, Sessions, **Announcements**, Q&A Management, Clubs & Cells, Attendance (AttendX), Documents, Feedback & Reports, System Settings. Overview, Users, and Announcements are real, clickable pages as of v2.7.0; every other item remains a static label with no page behind it yet.
*   Five stat tiles: Total Students, Sessions Today, Live Q&A, Announcements, Today's Attendance.
*   Today's Schedule (connected timeline + status chips), Announcement Reach (donut chart), Quick Actions (icon list) with an Active Users line-chart card beneath it.
*   Content Approval Queue with inline Approve/Reject (either action collapses the row, marks it done, and shows an Approved/Rejected status chip) with a "+5 more pending" footer link, and a Squad Overview table with per-squad progress bars and a "+15 more squads" footer link.
*   **Users (new in v2.6.0):** searchable/filterable table — name + avatar, role badge (Student/Volunteer/Staff), squad, attendance status dot, row actions. Segmented filter (All/Students/Volunteers/Staff) is visual-only (toggles its own selected state, doesn't yet actually filter the table rows) — the table itself is static sample data, not wired to the search field either.
*   **Announcements (new in v2.7.0):** management list using the same Official/Academics/Clubs categories as the mobile app's Announcements screen, each row showing a Sent/Scheduled/Draft status, plus a "New Announcement" action (button only — no compose flow behind it yet). Unlike Users' filter, the category chips here are genuinely wired (single-select, keyboard-operable), though they don't yet filter the (static) list beneath them.

### 4.2 Developer Dashboard
*   Sidebar: System Overview, **API & Services**, Database, Monitoring, **Logs**, Deployments, Storage, Settings. System Overview, API & Services, and Logs are real, clickable pages as of v2.7.0; every other item remains a static label with no page behind it yet.
*   Five stat tiles: API Uptime, Avg. Response Time (p95), Requests, Error Rate, Active Users.
*   API Response Time line chart with an axis and hover-marker; System Resource Usage (CPU/Memory/Disk progress bars); Services Status list (dot + name + "Healthy" label); Recent Deployments list (version tag, timestamp, environment chip: Production/Staging).
*   **Logs (new in v2.6.0):** searchable, level-filterable request/error log table — timestamp, level badge (Info/Warning/Error), service name, message, set in `--font-mono` to read like an actual log stream. Same caveat as Admin's Users page: the level filter and search field are visual-only, not wired to the (static, sample) table rows.
*   **API & Services (new in v2.7.0):** Overview's "Services Status" list (name + healthy/unhealthy dot) expanded into a full detail view — uptime percentage and p95 latency per service. Includes one deliberately Degraded row (Firebase FCM) so the page shows more than the all-healthy state Overview's own summary always depicts.

### 4.3 Teacher Dashboard (sidebar shell as of v2.4.0; content otherwise unchanged since v1.0.0, QR real as of v2.1.0)
*   Sidebar: Today's Sessions, Session Check-in, Roster & Attendance, Broadcast, **Settings** — an implementation-led mapping of the dashboard's own sections rather than a reference-driven nav (see §2.5, §2.9); account switcher reads "Prof. Iyer / Faculty." Today's Sessions and Settings are real, clickable pages as of v2.6.0; Session Check-in, Roster & Attendance, and Broadcast are sections within the Today's Sessions page, not separate pages of their own yet.
*   Today's assigned sessions as a horizontal chip row; a live QR check-in panel with a real, scannable inline-SVG QR code (generated from the check-in code, no external image dependency) and a pulsing live counter against expected headcount; a searchable roster table; a session-scoped broadcast composer whose Send button clears the field and confirms delivery.
*   **Settings (new in v2.6.0):** Profile (name, email, department as text fields), Notifications (three toggle switches — check-in alerts, broadcast delivery reports, roster changes), and Session Defaults (default building, expected headcount). Toggles are the only genuinely interactive control on this page; the text fields hold static sample values and aren't wired to save anywhere.

## 5. PWA Architecture (real and verified as of v2.5.0)

Each dashboard is an independent installable PWA: its own `manifest.json`, its own `sw.js`, and its own icon set in Electric Blue (`#2F5BFF`). Through v2.4.0 this section described files that were referenced in every dashboard's `<head>` but didn't actually exist anywhere in the delivered set — see §2.4 for the fix. What's below is what's actually built and verified, not what was originally planned.

```
/dashboards
  admin-dashboard.html      admin-manifest.json      admin-sw.js
  developer-dashboard.html  developer-manifest.json  developer-sw.js
  teacher-dashboard.html    teacher-manifest.json    teacher-sw.js
  /icons
    {role}-192.png, {role}-512.png, {role}-apple-touch-180.png, {role}-favicon-32.png
```

**Service worker strategy is network-first with cache fallback**, not cache-first — a dashboard wants live data whenever the network is reachable, and should only serve the last-cached shell when a request genuinely fails. On install, the shell (the dashboard's own HTML + its manifest) is pre-cached. Every subsequent `fetch` tries the network first, updates the cache with whatever comes back, and only falls back to the cache on failure. This means "offline" here specifically means "the last successfully loaded version of the shell," not offline access to live data the dashboard would otherwise show — there's no backend in this reference to have live data from in the first place.

**Icons are a placeholder mark, not final brand art** — a simple graduation-cap glyph on Electric Blue, generated programmatically to get every referenced size (32/180/192/512) filled with something real rather than a broken link. Swap for real iconography before this ships; the manifest's icon *declarations* (sizes, purpose: any/maskable, MIME type) are the part worth keeping as-is.

`session-qr.png` is no longer part of the file structure: as of v2.1.0 the Teacher dashboard's check-in QR is generated as an inline SVG at markup time, so it carries no external image dependency.

Manifest `theme_color` is `#2F5BFF` (Electric Blue Primary) and `background_color` is `#FFFFFF`, matching the light-mode token set used before CSS loads.

## 6. Accessibility

Contrast tokens are inherited unchanged from `FRONTEND_DESIGN.md` §5 (both light and dark) — Heading on Background, Body on Surface, and so on all apply identically here. Two dashboard-specific notes carried over from v1.0.0, still true:
*   **Status color is never the only signal** — every status dot, chip, or progress bar is paired with a text label; color alone never carries meaning.
*   **Table/row density** stays at or above the point where 48×48dp touch targets remain feasible for row-level actions (e.g. Admin's Approve/Reject buttons), since dashboards get used on tablets and phones during walk-around duty, not only at a desk. As of v2.1.0 this is implemented, not just aspirational: Approve/Reject buttons are ~44px tall.

One addition specific to this revision: the reference Figma screens pair every donut segment and every stat-tile trend arrow with a numeric label, which this implementation preserves exactly — no chart in any dashboard encodes information by color alone.

As of v2.3.0, dark-mode status badge fills (success/warning/danger/info) use the exact `FRONTEND_DESIGN.md` values, which that spec's own §5 already certifies as clearing AA contrast — no dashboard-local adjustment needed or applied.

---
*End of Document*
