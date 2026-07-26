# SU Campus Navigator

Interactive campus map and navigation system for Silicon University.
Built as a standalone browser app — no server, no install, no build step.
Doubles as the feature testbed for the navigation module of **SiliconInduction**.

---

## Project Structure

```
SU_Campus_Navigator/
├── index.html               Main entry point — open in Chrome/Edge
├── README.md                This file
├── schema_tracker.md        DB migration document — 12 tables, migration sequence, AttendX alignment
├── api_contract.md          API contract — 11 endpoints, auth flow, Strapi integration, migration code
├── css/
│   └── nav.css              All styles (1600+ lines)
├── js/
│   ├── data.js              Seed data (DEFAULT_TSV) + all constants + STRAPI_BASE
│   ├── engine.js            Graph math, Dijkstra, MinHeap, buildUnifiedGraph
│   ├── state.js             localStorage persistence, import/export, parseTsv, undo/redo, resume nav
│   ├── render.js            All DOM output — map, nodes, route steps, floor overlay, Phase C fullscreen
│   ├── admin.js             Node/edge CRUD, floor node CRUD, mode management, permissions
│   ├── route.js             Route calculation, optimizer, lock/change/finalize
│   └── events.js            Event wiring, pointer handlers, pinch-to-zoom, init sequence
└── map/
    ├── PLACE_SVG_HERE.txt   Replace with Silicon_Campus.svg
    └── [floor SVG files]    Written here when floor plans are uploaded
```

**Load order is the dependency contract:**
`data → engine → state → render → admin → route → events`

---

## Running the App

### From the zip (recommended)

1. Extract `SU_Campus_Navigator.zip` — the extracted folder is self-contained.
2. Place your `Silicon_Campus.svg` campus base map inside the `map/` folder.
3. Open `index.html` directly in **Chrome or Edge**.
   - Chrome/Edge required for the File System Access API (floor SVG uploads to `map/` folder).
   - Firefox works for everything except writing floor SVGs directly to disk.
4. No localhost server, no npm, no build tools.

### Folder structure after extraction

```
SU_Campus_Navigator/
├── index.html               ← open this in Chrome/Edge
├── README.md
├── api_contract.md
├── schema_tracker.md
├── css/
│   └── nav.css
├── js/
│   ├── data.js
│   ├── engine.js
│   ├── state.js
│   ├── render.js
│   ├── admin.js
│   ├── route.js
│   └── events.js
└── map/
    ├── PLACE_SVG_HERE.txt   ← replace with Silicon_Campus.svg
    └── [floor SVG files]    ← written here when floor plans are uploaded in Admin
```

### On Oracle VM (production)

Serve the entire extracted folder as a static site via nginx:
```nginx
server {
    listen 443 ssl;
    server_name nav.yourdomain.edu.in;
    root /var/www/SU_Campus_Navigator;
    index index.html;
    location / { try_files $uri $uri/ /index.html; }
    # SVG MIME type for floor plans
    location ~* \.svg$ { add_header Content-Type image/svg+xml; }
}
```
Cloudflare Tunnel provides HTTPS — required for the File System Access API.

> **Mobile:** Full pinch-to-zoom on both the campus map and floor overlay. All interactions use Pointer Events — works on Chrome Android and Safari iOS.

---

## Views

### Graph View (default — Guest access)
The end-user / student view.
- **Guest View** badge in the map chrome confirms restricted access level
- Select start and destination → **Calculate Route**
- Search bar finds both campus buildings and floor-level rooms (e.g. "Room 204")
- Tapping a **building-entry node** (any node with `parent_building` set) auto-opens that building's floor overlay
- When a route includes floor nodes, the floor overlay **auto-enters fullscreen** (Phase C)
- Tapping a floor step focuses that node in the floor overlay; tapping a campus step returns to campus map
- Progress bar + step check buttons for step-by-step navigation
- Floor plans marked as restricted show "Access Restricted" — route guidance still works
- **Resume banner** on load if a previous route was saved (expires after 12 hours)
- Arrow keys ← → cycle floor tabs when overlay is open
- Pinch to zoom on map and floor overlay

### Admin View (full access)
The map-editing and configuration view.

**Node Editor** — place, rename, type, preference, accessibility, building link (parent_building for all types), floor transition metadata (stairwell/elevator)
**Path Shape Editor** — add bend points to curve route lines between nodes
**Floor SVG Uploads** — upload floor plans per building/floor; Grant/Revoke Public Access per building
**Floor Node Editor** — place room nodes on floor plans, connect them, set stairwell link, set per-edge travel time
**Route Locking** — lock routes so Dijkstra naturally produces the desired path; change locked routes manually

---

## Routing System

### Campus routing
Dijkstra on a weighted undirected graph. Edge weights from Euclidean distance × node/edge preference factors. `buildUnifiedGraph()` is the single graph builder — it includes both campus and floor nodes.

### Floor-wise routing
`buildUnifiedGraph()` merges campus nodes + floor nodes + stairwell transition edges into one graph. Dijkstra finds cross-floor routes in a single pass:

```
Gate → campus nodes → ECE Stairwell GF→2F → floor nodes → Room 204
```

**Cost model (fixed costs, no calibration required):**
- Campus ↔ Campus: Euclidean distance × preference factors
- Floor ↔ Floor: `travel_seconds` override or `FLOOR_TRAVEL_SECONDS_DEFAULT` (10s)
- Campus ↔ Floor (stairwell/elevator): `FLOOR_TRANSITION_SECONDS_DEFAULT` (30s)

Per-edge `travel_seconds` overrides are set via the floor node editor (click a connection pill → inline cost editor).

### Phase C — Sequential floor view
When a route has floor segments, the floor overlay **automatically enters fullscreen** in Graph view. Navigation is step-driven:
- Tap a **floor node step** → floor overlay enters fullscreen and focuses that node (pan + zoom + pulse highlight)
- Tap a **campus node step** → exits fullscreen, returns to campus map
- **← Campus** back button also exits fullscreen
- Phase indicator in the floor header shows: `"ECE Building 1 · 2F · 3/5 steps remaining"`
- Multi-floor routes: floor tab buttons show step counts (e.g. `2F · 3`) — switch tabs manually

### Resume navigation
After every successful route calculation, the route is saved to localStorage with a 12-hour expiry. On next load, a **Resume** banner appears offering to restore the last route. Dismiss clears it permanently.

---

## Floor Plan Permissions

In Admin → Floor SVG Uploads, each building has a **Grant/Revoke Public Access** button.

| Role | Floor plan visibility |
|------|----------------------|
| Admin (Admin view) | All buildings, always |
| Guest (Graph view) | Only buildings marked public |

Floor nodes still appear in search results and route steps regardless of permission — route guidance works even when the floor plan image is restricted.

---

## Building Link (Structure Groups)

Any campus node of **any type** can be linked to a building's floor plan via the **Building Link** panel in the Node Editor. Set `parent_building` to any building that has floor SVGs uploaded.

In Graph view, tapping that node automatically opens the building's floor overlay. This means gates, academic buildings, parking nodes — any campus node can serve as a building entry point. No separate Structure Groups collection is needed.

---

## Universal Undo / Redo

The **↩** / **↪** buttons in the map controls (Admin view only) cover all mutations:
- Add/delete/save campus node (including rename cascade across 6 data structures)
- Add/remove campus edge
- Add/clear path bend points
- Add/delete/save floor node
- Add/remove floor edge
- Set/reset floor edge travel time

**Keyboard:** `Ctrl+Z` / `Ctrl+Shift+Z` (Mac: `Cmd+Z` / `Cmd+Shift+Z`). Depth: 50 actions.

---

## Node Types Reference

| Type | Shape | Route dropdown | Notes |
|------|-------|---------------|-------|
| `academic` | ● Purple | ✅ | |
| `hostel` | ● Amber | ✅ | |
| `sports` | ● Green | ✅ | |
| `food` | ● Orange | ✅ | |
| `gate` | ● Cyan | ✅ | |
| `parking` | ● Grey | ✅ | |
| `garden` | ● Teal | ✅ | |
| `club` | ● Violet | ✅ | |
| `stage` | ● Red | ✅ | |
| `intermediate` | ● Slate (small) | ❌ | Path connector only |
| `stairwell` | ◆ Gold | ❌ | Set floor_from, floor_to, parent_building |
| `elevator` | ◆ Aqua | ❌ | Set is_accessible=false when out of service |

Any type can also have `parent_building` set to become a building-entry node.

---

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Ctrl+Z` / `Cmd+Z` | Undo |
| `Ctrl+Shift+Z` / `Cmd+Shift+Z` | Redo |
| `Escape` | Cancel current mode / close popup |
| `← →` | Cycle floor tabs in overlay |
| Scroll wheel | Zoom campus map / floor plan |
| Pinch (touch) | Zoom campus map / floor plan |

---

## Data Persistence

All data auto-saved to `localStorage` after every mutation.

| Key | Content |
|-----|---------|
| `su-camp-nav-nodes-v2` | Campus node positions, types, preferences |
| `su-camp-nav-edges-v2` | Campus edge list |
| `su-camp-nav-edge-shapes-v2` | Campus path bend points |
| `su-camp-nav-edge-preferences-v1` | Campus edge tuning weights |
| `su-camp-nav-locked-route-constraints-v1` | Locked route constraints |
| `su-camp-nav-floor-assets-v3` | Floor SVG file references |
| `su-camp-nav-floor-nodes-v1` | Floor-level room nodes |
| `su-camp-nav-floor-edges-v1` | Floor-level edge list |
| `su-camp-nav-floor-permissions-v1` | Per-building public access flags |
| `su-camp-nav-floor-edge-costs-v1` | Per-floor-edge travel time overrides |
| `su-camp-nav-floor-edge-shapes-v1` | Floor edge bend geometry |
| `su-camp-nav-resume-nav-v1` | Last active route (12h expiry) |
| `su-camp-nav-ui-scale-v1` | UI scale preference |

---

## XLSX Import/Export Format

**Sheet 1 — Campus nodes:**

| Column | Notes |
|--------|-------|
| `Node` / `Node/Intermediate` | Node name (required) |
| `X`, `Y` | Map coordinates (0–800, 0–600) |
| `To` | Comma-separated connected node names |
| `type` | Node type |
| `preference` | Float 0.1–6.0 |
| `preference_locked`, `preference_floor` | Lock settings |
| `is_accessible` | true/false |
| `floor_from`, `floor_to` | For stairwell/elevator only |
| `parent_building` | Any type — building-entry link |

**Sheet 2 — Floor nodes:**

| Column | Notes |
|--------|-------|
| `Building` | Must match a campus node id |
| `Floor` | e.g. GF, 1F, 2F |
| `Label` | Room name (e.g. Room 204) |
| `SVG_X`, `SVG_Y` | Position within floor SVG |
| `Type` | Node type |
| `Is_Accessible` | true/false |
| `Connected_To` | Comma-separated floor node labels on same floor |
| `Stairwell_Node` | Campus stairwell/elevator node ID |

---

## Phase Roadmap

| Phase | Status | Description |
|-------|--------|-------------|
| **Phase A — Floor nodes** | ✅ Complete | Floor node placement, edges, per-floor admin panel |
| **Phase B — Unified routing** | ✅ Complete | buildUnifiedGraph, fixed-cost model, permission gate, search integration |
| **Phase A-coord — Cost overrides** | ✅ Complete | Per-edge travel_seconds, split canvas render, floor node drag, XLSX Sheet 2 |
| **Phase D — Navigation UX** | ✅ Complete | Step highlighting, visited steps, progress bar, floor indicator badge, floor tab step counts |
| **Structure Groups** | ✅ Complete | Building-entry nodes via parent_building on any node type |
| **Pinch-to-zoom** | ✅ Complete | Two-finger pinch zoom on campus map and floor overlay |
| **Phase C — Sequential view** | ✅ Complete | Fullscreen floor overlay, step-driven transitions, phase indicator, back button |
| **Resume navigation** | ✅ Complete | Last route persisted to localStorage, resume banner, 12h expiry |
| **Strapi Announcement** | 🔲 Planned | Building/floor announcements from Strapi CMS — Phase 1 Strapi integration |
| **Phase A-coord — Calibration** | 🔲 Planned | Per-floor real-world coordinate mapping via two reference points |

---

## Deployment Stack

| Component | Technology | Role |
|-----------|-----------|------|
| Server | Oracle VM | Hosts all backend services |
| Tunnel | Cloudflare Tunnel → Institute domain | HTTPS for the app (required for File System Access API) |
| Cache / session | Valkey (Redis-compatible) | Admin write locking — prevents concurrent edit conflicts |
| Push | Firebase FCM | Future: route invalidation + admin broadcast notifications |
| CMS | Strapi | Content only — announcements, descriptions, photos (not routing data) |
| Database | PostgreSQL | All routing data (see schema_tracker.md) |
| App itself | Static files (index.html + css/ + js/ + map/) | Served by nginx on Oracle VM — no server process needed |

**Important:** The Campus Navigator app itself is purely static. Only the API it calls runs as a server process. The Cloudflare tunnel provides HTTPS, which is required for the File System Access API used in floor SVG uploads.

---

## Strapi Integration

Strapi is used as a **content-only** layer — it does NOT store any routing data.

| What lives in Strapi | What stays in custom DB |
|---------------------|------------------------|
| Announcements (title, body, building, floor, active, expires_at) | All campus_nodes routing fields (x, y, preference, is_accessible) |
| Future: building descriptions, photos | All edges, edge shapes, edge preferences |
| Future: floor plan SVGs (via Media Library) | Locked routes, floor nodes, floor edges |

**Phase 1 (planned next):** `Announcement` content type. The app will call:
```
GET {STRAPI_BASE}/api/announcements?filters[active][$eq]=true&filters[building][$eq]={building}
```
And display active announcements as banners in the floor overlay.

**Auth:** Static read-only Strapi API token for all content reads. SiliconInduction JWT is the user auth provider — Strapi is never used for auth.

---

## SiliconInduction Integration

This app is a standalone testbed. When integrating with the SiliconInduction backend:

1. Replace `loadState()` in `state.js` with API fetch calls — see `api_contract.md` for exact drop-in code
2. Replace `saveAll()` with per-entity API PUT calls — `api_contract.md` has the `apiFetch` helper
3. Add `strapiFetch()` helper for Strapi content — `api_contract.md` has the helper code
4. Wire auth token from SiliconInduction session — `api_contract.md` covers the token flow and admin tab gate
5. `schema_tracker.md` has the full 12-table PostgreSQL migration with CREATE TABLE statements and migration sequence

**`state.js` is the only file that changes for backend integration.** All routing logic, rendering, and event handling is backend-agnostic.

---

*Silicon University — Batch 2024 CSE · Arunanshu · Debansu · Sarthak*
