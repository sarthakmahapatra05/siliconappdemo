# Dashboard States Design Document
## Smart Silicon Induction Ecosystem — Web Dashboard Loading, Empty, Error &amp; Feedback States

**Document Version:** 1.1.0
**Status:** Approved for Implementation — Illustrations Now Genuinely Verbatim (Web)
**Companion to:** `DASHBOARDS_DESIGN.md` v2.5.0 (dashboard screen content); `APP_STATES_DESIGN.md` v1.4.0 (the mobile equivalent this mirrors)
**Reference implementation:** `dashboard-states.html`

---

## 1. Why this exists, and why it isn't just a copy of the mobile version

`APP_STATES_DESIGN.md` §11 flagged this explicitly as unaddressed: `DASHBOARDS_DESIGN.md`'s three dashboards had no loading, empty, error, or feedback states of their own — only the mobile app did. This document closes that gap, covering the same conceptual ground (twelve states, matching the full set `app-states.html` covers for mobile) but rebuilt from the dashboard's own shell and components rather than reusing the phone-screen ones. A sidebar-and-topbar desktop layout and a 390px phone screen don't share much at the markup level, even when they share every token and color underneath.

One shell serves all twelve states — the Admin dashboard's sidebar/topbar, since it's the most complete of the three and the one whose sidebar nav already lists several unbuilt sections (see §4). Content the same way `app-states.html` did: real chrome, swapped content underneath, one tab bar to switch between states rather than twelve separate files.

## 2. Revision history

### 2.1 v1.1.0 — Illustrations actually made verbatim, correcting a false claim in v1.0.0

§5 (then §4) claimed from the start that every illustration here was "the same SVG/markup as `app-states.html`, not redrawn." That was wrong when it was written — comparing shape counts against the mobile file showed the dashboard versions were simplified drafts: the maintenance scene had 12 shapes against mobile's 28 (missing the wrench, the background hills, the building windows), and 404 had no trees at all where mobile has a full cluster-canopy pair. Reported directly rather than left to be found later: all six illustrations (empty inbox is the one with no mobile equivalent and was left as-is) are now the literal same markup as `app-states.html`, copied over rather than approximated, and the illustration display size grew from 150px to 170px to give the restored detail room. Verified by re-comparing shape counts (now identical to the mobile source) and a full render pass in both themes across all twelve states.

## 3. The twelve states

| # | State | Mirrors (mobile) | Notes |
|---|---|---|---|
| 1 | Loading / Skeleton | §6 | Skeleton stat cards, skeleton timeline rows, skeleton donut — chrome (topbar, panel headers) stays real, same chrome-stays-real rule as mobile |
| 2 | Empty State | §5 (Empty State) | Content Approval Queue with nothing pending, not My Clubs — different screen, same template |
| 3 | Error / Unable to Load | §5 (Error State) | No color accent on the illustration, same reasoning as mobile: an unresolved problem isn't yet a Danger-level failure |
| 4 | Offline / Viewing Cached Data | §5 (Offline Mode) — but structurally different, see §3 | A banner, not a full-page takeover |
| 5 | Notification Permission Required | §2.3/§10 (mobile's Permission Required + Notification Permission) | Browser notifications, not camera — the dashboard's own equivalent ask |
| 6 | Maintenance | §5 (Maintenance) | Same barrier/warning-sign illustration |
| 7 | 404 Not Found | §5 (404) | Same "404" mark treatment |
| 8 | Success | §7 | Same confetti + checkmark component, reused verbatim (see §4) |
| 9 | Session Expired | §10 | No sidebar, no topbar — same reasoning as mobile: nothing to navigate to without re-authenticating first |
| 10 | Search — No Results | §10 | Users search, not a mobile search screen |
| 11 | Notification Banners | §8.1 | Same four semantic variants, dashboard-width |
| 12 | Confirmation Dialogs | §8.2 | Reject/Delete/Logout + Success/Error/Info acknowledgments, in a 3-column grid instead of 2 |

## 4. Where this genuinely departs from the mobile version, and why

*   **Offline is a banner, not a full-page state.** Mobile's Offline Mode replaces the whole screen because a phone can plausibly have no connectivity at all for the rest of the session. A dashboard's service worker (`DASHBOARDS_DESIGN.md` §5) caches only the shell and serves it when a request fails — the person can still see and interact with whatever was already loaded. A banner ("You're viewing cached data… some information may be out of date," with a Reconnect action) reflects that accurately; a full takeover would overstate how broken things actually are.
*   **The illustrations are smaller (150px vs. 170–200px) and the state card is capped at 420px wide.** A desktop viewport has far more horizontal room than a phone screen, and letting an empty-state message stretch edge-to-edge across a 1400px content area would look sparse rather than calm. Centering a capped-width card in the available space is the standard desktop-dashboard treatment for this, not a mobile pattern awkwardly ported over.
*   **Confirmation Dialogs is a 3-column grid, not 2.** Same reasoning as mobile's version being a component catalog rather than a real screen (§8.2 there) — more horizontal room means more columns fit without cramping, nothing deeper than that.
*   **Search — No Results is anchored to "Users," not a generic search screen.** The dashboards don't have a dedicated search screen the way the mobile app might; Admin's Users section (§4) is the first place a real search-with-empty-results case would show up, so that's what's depicted.

## 5. Components reused verbatim, and the one still missing

Every illustration (empty inbox, error cloud, bell, clock, magnifying glass, 404 mark, maintenance scene) and the Success confetti-badge are now genuinely the same SVG/markup as `app-states.html`, not redrawn — see §2.1 for the correction this required. The four notification-banner variants and the confirmation-dialog pairing (neutral Cancel + danger-outlined destructive action) are the same components `app-states.html` §8 established, restyled for the wider canvas but not redesigned.

**Still missing:** a skeleton pass for Developer and Teacher's own panels (only Admin's Overview layout is skeletonized here, per §6's own "only Home's loading state is specified so far" caveat carrying over from mobile) — Developer's resource-usage bars and Teacher's live-session cards would each need their own skeleton shapes, not just Admin's stat-card/timeline ones.

---
*End of Document*
