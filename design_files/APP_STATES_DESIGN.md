# App States Design Document
## Smart Silicon Induction Ecosystem — Screen States, Feedback Components &amp; Utility Screens

**Document Version:** 1.4.1
**Status:** Approved for Implementation — Becoming the Live Frontend Build Reference; Known Inconsistencies Resolved (Mobile)
**Companion to:** `FRONTEND_DESIGN.md` v4.13.0 and `design.html` (screen content); `DASHBOARDS_DESIGN.md` v2.4.0 (web dashboards, not yet covered here)
**Reference implementation:** `app-states.html`

---

## 1. Why this is a separate document

`FRONTEND_DESIGN.md` specifies what each screen contains when it's working normally. It doesn't say what any screen looks like while it's loading, when a list has nothing in it, when the network is gone, when a permission is missing, when the whole app is down for maintenance, when a link points nowhere, or when the person has finished an action or deliberately chosen to keep using the app offline — nor does it cover the reusable pieces that show up *on top of* normal screens (dismissible banners, confirmation dialogs) or a couple of one-off utility screens (a filter/sort modal, a "coming soon" placeholder). None of that belongs to one screen — it can happen on top of, or instead of, almost any screen in the app — so it's documented and built as shared components rather than as one-off variants bolted onto individual screen specs.

This document now covers five related but distinct categories, added across four passes:
1. **Screen-lifecycle states** (§3–§7) — what a screen looks like loading, empty, erroring, permission-gated, down for maintenance, missing, or freshly succeeded. Eight of these.
2. **Reusable feedback components** (§8) — banners and dialogs that layer on top of a screen rather than replacing it: dismissible notification banners and a confirmation-dialog set.
3. **Utility screens** (§9) — one-off screens that aren't lifecycle states at all: a filter/sort configuration modal and a "coming soon" feature-preview placeholder.
4. **Suggested additions** (§10) — three more states proposed to fill natural gaps, not sourced from a reference image.
5. **Cross-file audit** (§11) — problems, fixes, and flagged-but-unfixed issues found across every file produced so far, not just this document.

Everything here is still built from `FRONTEND_DESIGN.md`'s existing token system and `design.html`'s existing component library. Nothing new was invented at the token or shell level unless explicitly called out (§9.1 flags the one real exception). A web/dashboard equivalent of these same states is expected as a follow-up once that reference material exists; until then, treat this document as mobile-only.

## 2. Revision history

### 2.1 v1.4.0 — Build-reference pass: every open inconsistency decided and resolved

This document (and its sibling references) is now the actual build reference for the app and dashboard frontends — only the features/pages/components that fit the app's real current scope will get implemented from it. That raises the cost of anything left ambiguous, so every open item from §11/§12 that could be resolved outright, was:

*   **Apply Filters' content is now real, not placeholder.** Category is All/Official/Academics/Clubs — copied verbatim from Announcements' existing filter chips, not a new taxonomy. Type is All/Event/Deadline/Urgent, replacing the finance-app placeholder (Equity/Derivatives/Crypto) it launched with. See §9.1.
*   **The two selected-chip styles are now one.** `.fchip-soft`/`.fchip-soft.on` is gone from `app-states.html`; Apply Filters' Category row uses the same `.fchip`/`.fchip.on` every other filter chip in the system already used. One selected-chip pattern, not two.
*   **The three suggested additions (§10) are confirmed, not tentative.** Notification Permission Required, Search — No Results, and Session Expired are common enough patterns (auth, search, notifications) to keep regardless of finer scope decisions.
*   **"Installable · Works offline" is no longer aspirational.** All three dashboards now ship with a real manifest, service worker, and icon set, verified end-to-end including an actual offline reload test. Full detail in §11.

Two items from the prior open-items list were deliberately left alone rather than force-resolved, because resolving them properly needs more than a decision — see §11 (font offline fallback, shared token source) for why.

### 2.2 v1.3.0 — Illustration fidelity rebuild, three suggested additions, cross-file audit

Not a new batch of reference-sourced states — a quality and consistency pass, prompted by feedback that the batch 1/2 illustrations weren't visually matching the reference images closely enough.

*   **Illustration rebuild.** All seven batch 1/2 illustrations (Empty Clubs, No Internet, Offline, Permission, Maintenance, 404, Coming Soon) were redrawn with real gradients, soft radial halos, ground shadows, and more careful construction in place of the flatter first-pass shapes — a proper multi-circle cloud instead of one blob path, cluster-canopy trees instead of a circle on a stick, a two-piece open lid and ribbon bow on the gift box instead of a single flat rectangle, and so on. The content and color logic in §5 and §9.2 are unchanged; only the drawing quality changed. Verified structurally (shape counts, color presence in both themes, no render errors) rather than by eye — see §11 for why, and treat this as a standing invitation to flag anything that still doesn't look right.
*   **Three suggested additions** (§10) — Notification Permission Required, Search — No Results, and Session Expired, proposed to fill natural gaps rather than sourced from a reference image. Marked explicitly as suggestions, not requirements.
*   **Cross-file audit** (§11) — a problems/issues/vulnerabilities pass across every file produced so far, not just this document's own scope. Found and fixed a real WCAG contrast failure and a systemic keyboard-accessibility gap in `design.html`, plus a missing `prefers-reduced-motion` rule in `teacher-dashboard.html`. Full detail in §11.

### 2.3 v1.2.0 — Third batch: Notification Banners, Dialog/Alerts catalog, Apply Filters modal, Coming Soon

A different kind of batch — the first three were all screen-lifecycle states with the same shape (illustration, heading, description, one or two buttons). This one adds two reusable feedback components and two utility screens instead:

*   **Notification Banners** (Home) — a dismissible inline banner in four semantic variants (Success, Info, Warning, Error), plus a fifth "Reminder" variant reusing Success green for a gentle nudge rather than a status report. New component, but built entirely from `FRONTEND_DESIGN.md`'s existing status-pair tokens (§8.1).
*   **Dialog / Alerts** — a component-catalog screen (not a real user-facing screen — see §8.2) showing six confirmation/alert dialog variants: Success, Error, Warning, Information, Confirm Deletion, Logout. Introduces two new button variants alongside the existing ones: a plain text-link button for single-acknowledgment dialogs, and a neutral-Cancel-plus-danger-outline pairing for destructive confirmations.
*   **Apply Filters** — a filter/sort configuration modal with a denser set of form controls than anything specified so far: a leading-icon select field, paired date fields, a segmented category selector, a 2×2 icon-card multi-select, and checkboxes, closed by a two-button footer. §9.1 flags that its category/type content reads as generic finance-app placeholder copy, not domain content — worth swapping before this ships.
*   **Coming Soon** (Profile) — a feature-preview placeholder screen: hero illustration, two-line heading, a list of upcoming-feature rows, and a status footnote. §9.2 has the detail.

Document version bumped 1.1.0 → 1.2.0; title and state count updated to reflect the new categories.

### 2.4 v1.1.0 — Second batch: Permission, Maintenance, 404, and Success

Four more states, same rules as the first batch — reused tokens and components throughout, nothing new invented at the shell level:

*   **Camera Permission Required** (QR Scanner) — joins the Empty/Error/Offline template (§5) as a fourth "two-button" member: primary "Open Settings" + outlined "Not Now." Its illustration is a scaled-up version of the existing circular icon badge pattern (`design.html`'s `.reset-icon-badge`, used on Forgot Password) rather than a new component — same Primary-Soft-circle-plus-Primary-icon idea, just sized to fill this template's illustration slot instead of the auth screen's smaller inline badge.
*   **We'll Be Right Back!** (maintenance, Home) — the busiest illustration in the set: a striped barrier, warning sign, and traffic cone in front of muted background silhouettes. This is the one state where the illustration isn't a single-tone semantic signal (§5 still applies to heading/description/buttons) — see §5's note on why.
*   **Page Not Found** (404, Home) — a large three-character "404" mark (outer digits solid Primary, the middle "0" Primary-Soft-filled with a Primary outline) over a light decorative background, plus a single "Go Home" button — the first single-button member of the template.
*   **Success!** (Home) — does *not* use the Empty/Error/Offline template's illustration slot at all. It reuses `design.html`'s existing confetti + success-circle component verbatim from the Attendance Marked screen (§7 explains why that's a distinct pattern, not a new illustration style).

Document version bumped 1.0.0 → 1.1.0; hero copy and state count updated from four to eight.

### 2.5 v1.0.0 — First batch: Loading, Empty State, Error, Offline

Original four states: Loading/Skeleton (Home), Empty State (My Clubs), Error/No Connectivity (Home), Offline Mode (Home). See §6 and §7 for what's still specified from this batch.

## 3. The eight states

| # | State | Screen shown on | Trigger |
|---|---|---|---|
| 1 | **Loading / Skeleton** | Home | Content is being fetched; chrome (header, section titles, nav) renders immediately, content areas render as placeholder shapes |
| 2 | **Empty State** | My Clubs | The list backing a screen has zero items |
| 3 | **Error / No Connectivity** | Home | A network request fails or no connection is available |
| 4 | **Offline Mode** | Home | The person has tapped "Go Offline" from state 2 or 3 and is now deliberately using the app without a connection |
| 5 | **Camera Permission Required** | QR Scanner | The device's camera permission hasn't been granted, so AttendX's QR check-in can't open the camera |
| 6 | **Maintenance ("We'll Be Right Back!")** | Home | The backend is intentionally down for scheduled maintenance |
| 7 | **404 / Page Not Found** | Home | Navigation resolves to a route or resource that doesn't exist |
| 8 | **Success!** | Home | A generic action (not tied to one specific flow) completed successfully |

States 2, 3, 4, 5, 6, and 7 share the Empty/Error/Offline/Permission/Maintenance/404 template (§5). State 1 (Loading) and state 8 (Success) are each their own pattern (§6, §7 respectively). All eight keep the bottom nav visible with **Home** selected — consistent with the existing rule that non-tab destinations (My Clubs, QR Scanner among them) don't change which tab reads as active.

## 4. Header variants used here

Two header shapes appear across all eight states, both extensions of headers already specified, not new inventions:

*   **Generic "Home" appbar** *(Loading, Error, Offline, Maintenance, 404, Success)* — hamburger + centered **"Home"** title + a bell/avatar cluster on the right (Loading only) or a back arrow + centered "Home" (all the others). This is deliberately generic rather than the personalized "Hi, Debansu 👋" greeting `design.html`'s working Home screen uses: a greeting requires knowing who's signed in and that the fetch succeeded, and none of these states can assume that. Falling back to a plain "Home" title is the correct behavior whenever personalized data isn't confirmed yet, not a visual regression from the real Home screen.
*   **Standard back + centered title + trailing icon** *(Empty State, Camera Permission)* — this is `design.html`'s existing `.detail-header` pattern (back, centered title, one trailing icon). My Clubs uses a "+" as the trailing icon (add/join a club); QR Scanner's title is simply "QR Scanner" with the trailing slot present but invisible, same balancing rule as below.
*   Where a state screen has no trailing action (Error, Offline, Maintenance, 404, Success, and QR Scanner's permission screen), the trailing slot is present but invisible, preserving the same centered-title balance the pattern always uses rather than left-shifting the title.

## 5. Shared template — Empty / Error / Offline / Permission / Maintenance / 404

One component, six fillings. Centered column, in order: an illustration, a bold heading, a one-to-two-line description in Secondary/Muted color, then a stacked full-width action or two.

| Element | Empty State | Error State | Offline Mode | Permission Required | Maintenance | 404 |
|---|---|---|---|---|---|---|
| Illustration | Building, Primary-blue tones + sparkles | Cloud + crossed-out wifi, Muted/gray, no color accent | Document + checkmark badge, Success-green + sparkles | Padlock in a Primary-Soft circle (scaled-up icon badge, §2.4) | Barrier, warning sign, cone — Warning-amber + Primary-blue, muted background silhouettes | "404" mark, Primary-blue + Primary-Soft, light decorative background |
| Heading | "No Clubs Yet!" | "No Internet Connection" | "You're Offline" | "Camera Permission Required" | "We'll Be Right Back!" | "Page Not Found" |
| Description | "You haven't joined any clubs yet. Explore and join clubs to get started." | "Please check your connection and try again." | "You can browse your downloaded content. Some features aren't available right now." | "Please allow camera access to scan QR codes." | "We're performing some maintenance. Please check back in a few minutes." | "Looks like this page went on a field trip." |
| Primary button | "Explore Clubs" | "Retry" | "Go to Downloads" | "Open Settings" | "Retry Later" | "Go Home" |
| Secondary button | "Go Offline" (outlined) | "Go Offline" (outlined) | *(none)* | "Not Now" (outlined) | "Go to Home" (outlined) | *(none)* |

**Illustration color is the state's signal, reused rather than invented per state:**
*   Empty State and 404 both use Primary Blue — a neutral, brand-default "nothing here" moment, whether the nothing is an empty list or a dead link. Same logic, two screens.
*   Error State deliberately uses **no** semantic color (gray/Muted only) — an unstyled, unresolved problem, not yet a Danger-level failure the person needs to be alarmed by. Danger red is intentionally withheld here; a failed fetch that the person can immediately retry doesn't warrant it.
*   Offline Mode reuses **Success green** — the same reasoning already established for Guest Login in `FRONTEND_DESIGN.md` §3.1 (a reduced-commitment, not-broken state reuses Success rather than inventing a new "offline" color). Being offline-but-functional is a fine, resolved state, not an error, and the color should say so.
*   Permission Required uses Primary Blue in the scaled-up circular icon badge (§2.4) — this is a routine, expected ask, not a problem state, so it gets the same brand-neutral treatment as Empty State rather than a Warning tone.
*   **Maintenance is the one exception to "one illustration, one semantic color."** It's a small scene, not a single icon, and it borrows Warning-amber for the sign and cone specifically because scheduled maintenance is something the person should notice but not be alarmed by — the same register Warning already carries in `FRONTEND_DESIGN.md`. The rest of the scene (barrier stripes, background silhouettes) stays in Primary-blue and neutral tones rather than tinting the whole illustration amber, so the amber reads as "the thing being pointed at" and not "everything here is a warning."

**Buttons are existing components, not new ones:** every primary action is `design.html`'s standard full-width `.btn-primary`. Every secondary action is the existing `.btn-outline-plain` (hairline border, Primary-colored text, no fill) — the same component already used for e.g. "View My Disputes" — not the bolder `.btn-outline-primary` (Primary-colored border) used for flow-committed secondary actions like "Add to Calendar." Every secondary button in this template is a deliberate step *away* from the primary ask, so the lighter-weight neutral-bordered variant is the correct one throughout, not just for "Go Offline."

**When a state gets one button vs. two:** two buttons when the primary action is asking the person for something they could reasonably decline or defer — grant a permission, retry a connection, wait out a maintenance window, explore a suggestion. One button when there's no meaningful alternative to moving forward — Offline Mode is already the deferred state (nothing left to decline into), and 404 has nowhere else sideways to go (the thing genuinely isn't there). Success (§7) follows the same one-button logic for the same reason: the action already happened, there's nothing left to decline.

**"Go Offline" is the hinge between the connectivity states.** It appears as the secondary action on both Empty State and Error State — tapping it is what produces Offline Mode. Offline Mode itself has no "Go Offline" button for the obvious reason that it's already true; its only action moves forward (to downloaded content), not sideways. Maintenance's secondary button, "Go to Home," is a related but distinct pattern — it's the same "graceful decline" impulse but retreats to safety rather than to an offline mode, since there's no offline content relevant to a maintenance window.

## 6. Loading / Skeleton state (Home)

Chrome renders immediately and normally; only content-shaped areas are placeholders:

*   Header, section title ("Announcements"), and "View all" link render as real text/icons — never skeletonized. Only content whose *value* is unknown gets a placeholder shape; labels whose text is already known (they're static chrome) render immediately.
*   A large rounded-rect placeholder stands in for the announcement banner, followed by three placeholder lines of decreasing width standing in for the greeting/subtitle block beneath it.
*   Each of the four announcement rows placeholders as a bordered card: a square thumbnail placeholder, two stacked line placeholders of different widths, and a real (non-skeleton) external-link icon — the icon is static chrome per the rule above, only the row's actual content (thumbnail image, title, description) is unknown and placeholder-shaped.
*   Placeholder shapes use a subtle shimmer sweep (a translucent gradient animating left-to-right, looping) rather than a static flat block, and respect `prefers-reduced-motion` by disabling the animation for anyone who's asked for it.
*   Placeholder fill color follows the existing elevation logic: one step lighter than the surface it sits on (`--divider` in light mode, `--surface-elevated` in dark), the same relationship every other "recessed/placeholder" element in the system already uses.

## 7. Success / celebration state (Home)

This is deliberately *not* built from the Empty/Error/Offline/Permission/Maintenance/404 template's illustration slot, even though the rest of the layout (heading, description, single button, centered column) matches it. Instead it reuses `design.html`'s existing confetti + checkmark component **verbatim** — the same `.success-badge-wrap`/`.confetti-dot`/`.success-circle` markup already built for the Attendance Marked screen, generalized to a plain "Success!" / "Your action was completed successfully." message rather than attendance-specific copy.

Two things distinguish this from every other illustration in the set:
*   **The confetti dots are multi-color on purpose and carry no semantic meaning** — amber, blue, red, green, purple, cyan, scattered decoratively around a single Success-green circle. Every other illustration in this document uses one semantic color family; this is the one place a small rainbow of accent colors is correct, because the moment being marked is unambiguous celebration, not a state that needs a single color to disambiguate its severity.
*   **It's a reused component, not a new illustration style.** Anywhere else in the app that needs a generic "you did it" moment should reuse this exact markup rather than drawing a new checkmark scene — the same discipline already applied to buttons (§5) and the permission badge (§2.4), just for a celebratory moment instead of a waiting/error one.

Single button ("Go to Home"), no secondary — same one-button logic as §5's 404 and Offline Mode: the action is already done, there's nothing to decline into.

## 8. Reusable feedback components (batch 3)

Unlike §3–§7, these two components don't replace a screen's content — they layer on top of whatever screen is already showing.

### 8.1 Notification banners

A dismissible inline banner, full-width, in five variants — four semantic plus one nudge:

| Variant | Icon | Color source | Copy example |
|---|---|---|---|
| Success | Checkmark | `--success` / `--success-bg` / `--success-tx` | "Attendance marked successfully." |
| Info | "i" in a circle | `--info-bg` / `--info-tx` | "New announcement published." |
| Warning | Triangle + "!" | `--warning` / `--warning-bg` / `--warning-tx` | "Live attendance in 2 sessions." |
| Error | "!" in a circle | `--danger` / `--danger-bg` / `--danger-tx` | "Failed to upload document." |
| Reminder | Bell | `--success` (reused, not a new "reminder" color) | "Don't forget to mark your attendance today!" |

Each is a colored icon circle + a title in the semantic text color + a body line in normal body color + a dismiss (×) control. The bg/border/text triads are exactly `FRONTEND_DESIGN.md`'s existing status pairs (§2 of that document) — this is the first place in either document those tokens are used for a literal banner rather than a smaller inline tag, but the values aren't new. The Reminder variant reuses Success rather than inventing a fifth color, matching the same "reuse Success for a positive, non-alarming nudge" logic already used for Guest Login and Offline Mode (§5) — a reminder is encouragement, not a status report.

### 8.2 Dialog / Alerts catalog

Worth being explicit about what this screen actually is: the reference is titled "Dialog / Alerts" with a bare centered header and no back navigation, and it shows six dialog variants side by side in a 2-column grid. That's a component catalog, not a real step in any user flow — nobody encounters a screen that shows all six confirmation dialogs at once. Treat it the way this document treats itself: a reference page for a pattern, not a screen a person actually lands on. The pattern each card demonstrates is real; the catalog page is documentation.

The six variants:

| Dialog | Icon color | Buttons |
|---|---|---|
| Success | Success green | Single "OK" (text-link) |
| Error | Danger red | Single "OK" (text-link) |
| Warning | Warning amber | "Cancel" (neutral outline) + "Discard" (danger outline) |
| Information | Info blue | Single "Got it" (text-link) |
| Confirm Deletion | Purple | "Cancel" (neutral outline) + "Delete" (danger outline) |
| Logout | Info blue | "Cancel" (neutral outline) + "Logout" (danger outline) |

Two new button variants, neither overlapping with anything in §5:
*   **Plain text-link button** (`.btn-text`) — no border, no fill, just Primary-colored text. Used for single-button acknowledgment dialogs (Success, Error, Information) where there's nothing to decide, only to dismiss.
*   **Neutral Cancel + danger-outline confirm pairing** — the safe option is a neutral-bordered, body-colored-text button (not Primary-colored — this Cancel isn't a "soft decline toward an alternative" the way §5's outlined-plain buttons are, it's a full stop), and the destructive option is a Danger-bordered, Danger-colored-text button. This is the app's first explicit "are you sure" pattern; anywhere else that needs a destructive confirmation (leaving a club, deleting a submission, disconnecting an account) should reuse this pairing rather than inventing new button colors for "the dangerous one."

Confirm Deletion's purple icon is notable: it's the one dialog icon that isn't a status color (success/warning/danger/info). A "delete" confirmation isn't itself a warning or an error — it's a question — so it gets the same Purple already used elsewhere in the palette for "distinct but non-semantic" accents rather than borrowing Warning or Danger just because deletion sounds serious.

## 9. Utility screens (batch 3)

### 9.1 Apply Filters (modal)

The densest single screen in this document — six form-control types in one place: a leading-icon select field (`.select-field-lead`, extending the existing label-stacked `.select-field` with a leading icon and single-line value instead), a paired date-range field, a segmented single-select chip row, a 2×2 icon-card multi-select with a checkmark badge on the active card (a scaled variant of Settings' existing `.appearance-card` theme picker), two checkboxes (`design.html`'s existing `.checkbox-row`/`.checkbox-box`, unmodified), and a two-button side-by-side footer (Cancel + Apply Filters) — the first footer in either document that isn't stacked full-width buttons.

**Resolved (v1.4.0): the selected-chip inconsistency and the placeholder content, together.** The Category row now uses `design.html`'s existing `.fchip`/`.fchip.on` (solid Primary fill, white text) instead of the one-off `.fchip-soft`/`.fchip-soft.on` it shipped with — the soft-tint variant has been removed from this file entirely rather than left dangling as a second, unused pattern. At the same time, the actual content became real: Category is now All/Official/Academics/Clubs, reusing Announcements' existing filter categories verbatim (same labels, same order) rather than inventing a parallel taxonomy. Type is now All/Event/Deadline/Urgent — a plausible real breakdown for filtering induction announcements — replacing the finance-app placeholder (Equity/Derivatives/Crypto) it launched with. This is filed as **confirmed content**, not another placeholder: treat Apply Filters as ready to reference for a real Announcements filter screen, not just its control types.

### 9.2 Coming Soon (Profile)

A feature-preview placeholder, reached from Profile: a hero illustration (a gift box with a rocket launching out of it — the one purely celebratory/anticipatory illustration in this document that isn't tied to an error or empty state), a two-line heading (neutral heading color, then "Coming Soon!" in Primary), a short description, a list of upcoming-feature rows (colored icon square + title + description + an outlined "Coming Soon" pill), and a footnote bar explaining the features are still in development.

The five feature icons each use a different existing semantic/accent color (Info blue, Success green, Purple, Warning amber, Danger red) purely for visual variety across the list — same reasoning as the Success state's confetti (§7): when nothing in the list is actually a status to report, cycling the existing palette for differentiation is fine, since there's no risk of miscommunicating severity. The "Coming Soon" pill itself is a new small component (`.pill-outline`: Primary border, Primary text, no fill) — distinct from every existing tag/chip/badge in the system, and worth folding into the main component library if more "upcoming feature" lists get added elsewhere.

## 10. Suggested additions

Not sourced from a reference image — proposed to fill gaps the app's own scope implies, reusing §5's template exactly rather than introducing anything new. **Decision (v1.4.0): confirmed for the build reference.** All three are common, low-risk patterns that most apps with auth, search, and notifications end up needing regardless of specific product scope; keep them unless the current app scope genuinely has none of push notifications, in-app search, or session-based auth.

| State | Screen | Why it's a natural gap | Buttons |
|---|---|---|---|
| **Notification Permission Required** | Notifications | The Home header (§4) already has a bell with an unread dot — that implies push notifications exist, which implies a permission prompt for them, exactly parallel to Camera Permission (§2.4) | "Enable Notifications" + "Not Now" (two-button: a routine ask, reasonably declined) |
| **Search — No Results** | Search | Club Directory, Resources, and similar list screens in `FRONTEND_DESIGN.md` imply search exists somewhere; every search has an empty-results case | "Clear Search" only (one-button: same logic as 404 — nowhere else to go but back to a working state) |
| **Session Expired** | *(no header at all)* | Any app with authentication needs to handle an expired session; this is the one state in the whole document that intentionally has no header and no bottom nav, since there's nothing to navigate to or from without re-authenticating first | "Log In Again" only (one-button: no alternative, you must re-auth) |

All three reuse the Primary-Soft-circle-plus-icon illustration treatment already established for Permission Required (§2.4) — a bell, a magnifying glass, and a clock respectively — rather than inventing new illustration styles for what are, at heart, the same "routine ask" or "nothing to see, one way forward" situations already covered by §5's logic.

## 11. Cross-file audit and fixes

A problems/issues/vulnerabilities pass across every file produced so far, not just this document's own scope — prompted by a direct request to check, not found incidentally. Two real bugs were found and fixed; several more were found and deliberately left as flagged, open issues rather than fixed unprompted, given their size or the judgment calls involved. This section is the record of both.

**Fixed:**
*   **Placeholder-text contrast failure (`design.html`).** Six components — `.input-field .ph`, `.select-field .sf-value`, `.input-field-label .ifl-value`, `.textarea-box .ph`, `.answer-input`, and the message-search placeholder — used `--disabled` (~2.5:1 contrast against white) for placeholder-style text in otherwise fully active, usable fields. WCAG's low-contrast exemption covers genuinely disabled controls, not placeholder text in enabled ones, so this was a real AA failure, not a style preference. Swapped to `--muted` (~4.6:1, passes AA) in all six places; `--disabled` itself is untouched and still available for actually-disabled states.
*   **Systemic keyboard-inaccessibility (`design.html`, `teacher-dashboard.html`).** A dozen-plus interactive patterns — filter chips, the Settings theme/appearance picker, category chips, thumbnail strips, quiz options, the Terms-and-Conditions checkbox, event bookmarks, like/save icons, the password-visibility toggle, the star rating control, and `teacher-dashboard.html`'s session chips — were all built as `<span>`/`<div>`/`<svg>` elements with mouse-only click handlers: not focusable, not announced to screen readers, not operable from a keyboard at all. Fixed with a single added script block per file that makes each one focusable, gives it a button role and a synced `aria-pressed` state (or a descriptive `aria-label` for the star rating, since each star is a distinct value rather than a toggle), and wires Enter/Space to re-dispatch the same click event the existing logic already handles — none of the original click behavior was touched or duplicated. Added a matching `:focus-visible` outline so the new focusability is also visible. Verified by simulating actual keyboard input (Tab to focus, Enter/Space to activate) against several of these controls in both files and confirming the underlying state actually changes both ways, not just that the attributes were added.
*   **Missing `prefers-reduced-motion` handling (`teacher-dashboard.html`).** The `.pulse-dot` "live" indicator animates on an infinite loop with no reduced-motion accommodation anywhere in that file (unlike `design.html`, which has a global rule, and `app-states.html`, which scopes one to its own shimmer). Added the same accommodation here.
*   **"Installable · Works offline" is now actually true (v1.4.0).** Built the manifest (`{role}-manifest.json`), service worker (`{role}-sw.js`), and icon set (`icons/{role}-favicon-32.png`, `-192.png`, `-512.png`, `-apple-touch-180.png`) each dashboard was already referencing but that didn't exist. The service worker is network-first with cache fallback — always tries live data first (appropriate for a dashboard), only serves the cached shell when the network request genuinely fails. Verified end-to-end, not just that the files exist: served all three dashboards over local HTTP, confirmed the manifest resolves and every icon loads (200), confirmed the service worker registers and reaches `active` state, then loaded a page once, went offline, and confirmed the page still renders from cache on reload. This is genuinely working now, not aspirational copy.

**Found, deliberately not fixed — flagged instead:**
*   **No offline fallback for the custom fonts.** Inter and JetBrains Mono load from Google's CDN with no local vendoring. If the device is genuinely offline, the fonts silently fail and the UI falls back to the system sans-serif — worth noting specifically because it means the "You're Offline" screen (§2.5) can't reliably render in its own intended font while actually offline. Not fixed here since vendoring real font files wasn't practical in this environment; a real build should self-host these rather than depend on the CDN.
*   **The root cause behind several bugs already found this project:** tokens, version strings, and now this same keyboard-accessibility pattern are duplicated verbatim across 6+ separate HTML files with no shared source of truth. Every fix in this section had to be located and applied by hand, file by file — which is exactly how the earlier grid-column bug and stale version numbers happened in the first place, and how more of both classes of bug are likely still sitting undetected in a codebase this size. Worth a shared token/component source (even a simple included CSS file, if a full build step is out of scope) before this scales further.
*   **Two selected-chip styles and the Apply Filters placeholder content — both resolved this pass, not just filed anymore.** See §9.1 and §12 for what changed.

## 12. Open items for the next pass

*   **Reuse beyond these eight screens.** The shared template (§5) is written generically enough to reuse anywhere else in the app that can be empty, broken, permission-gated, or down for maintenance (an empty roster, an empty Q&A feed, a microphone-permission prompt for a future feature, etc.) — it just hasn't been pointed at those screens yet. When it is, new illustrations should follow §5's color logic rather than inventing a new color per screen.
*   **Skeleton coverage elsewhere.** Only Home's loading state is specified so far. Any other screen with a network fetch on entry (Announcements, Live Q&amp;A, Club Directory, etc.) needs its own skeleton layout eventually, following §6's chrome-stays-real / content-becomes-placeholder rule.
*   **Success state's copy is intentionally generic.** "Your action was completed successfully" is a placeholder for whatever specific action triggered it — screens that adopt this component should swap in action-specific copy (the way Attendance Marked already does) rather than leaving the generic line in a production flow.
*   ~~Two selected-chip styles now exist and need reconciling~~ — **resolved v1.4.0.** Standardized on `.fchip`/`.fchip.on` (solid Primary fill); `.fchip-soft`/`.fchip-soft.on` has been removed from `app-states.html` entirely rather than left as unused dead code.
*   ~~Apply Filters' category/type copy is placeholder~~ — **resolved v1.4.0.** Category is now All/Official/Academics/Clubs (matching Announcements exactly); Type is now All/Event/Deadline/Urgent. See §9.1.
*   ~~Web/dashboard states~~ — **resolved.** See `DASHBOARD_STATES_DESIGN.md` and `dashboard-states.html`: twelve states rebuilt from the dashboards' own sidebar/topbar/panel components, mirroring this document's full set. One thing that doc's own open items carries forward: only Admin's Overview got a skeleton-loading treatment — Developer and Teacher's own panels still need theirs.

---
*End of Document*
