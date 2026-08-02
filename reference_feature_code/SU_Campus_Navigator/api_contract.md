# SU Campus Navigator — API Contract

Integration handoff document for connecting the standalone Campus Navigator
to the SiliconInduction / AttendX backend.

**Current state:** Standalone app using `localStorage` exclusively.
**Target state:** App reads from SiliconInduction API + Strapi CMS, writes admin changes back.
**Key constraint:** `state.js` is the **only file that changes** for integration.
All routing logic (`engine.js`), rendering (`render.js`), and events (`events.js`)
are backend-agnostic.

---

## Deployment Infrastructure

| Component | Technology | Relevant to Navigator |
|-----------|-----------|----------------------|
| Server | Oracle VM | Hosts the API and serves static app files via nginx |
| Tunnel | Cloudflare Tunnel → Institute domain | Provides HTTPS (required for File System Access API in floor uploads) |
| Cache / session | **Valkey** (Redis-compatible) | Admin write locking — see Section 6 |
| Push | **Firebase FCM** | Future route invalidation + admin broadcasts — see Section 7 |
| CMS | **Strapi** | Content layer — announcements, descriptions, photos — see Section 5 |
| Database | PostgreSQL | All routing data — see schema_tracker.md |

The Campus Navigator app itself is purely static files (`index.html` + `css/` + `js/` + `maps/`).
Served directly by nginx on Oracle VM. No Node/Python process needed for the app.
Only the API it calls runs as a server process.

---

## Auth Model

### Current (standalone)
```js
currentUserRole = 'admin'  // when Admin view tab is active
currentUserRole = 'guest'  // when Graph view tab is active
```

### Target (SiliconInduction)

```js
// currentUserRole resolved from SiliconInduction JWT:
//   'admin'    → staff / event organiser (full CRUD)
//   'guest'    → anonymous visitor (public floor plans only)
```

**Token storage and flow:**
```js
// SiliconInduction login → JWT stored in sessionStorage
sessionStorage.setItem('si-auth-token', jwt);

// Campus Navigator reads token on every API call:
function authHeaders() {
  const token = sessionStorage.getItem('si-auth-token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
  };
}
```

**Admin tab gate — add to `setView()` in `render.js`:**
```js
function setView(view) {
  // Gate Admin tab behind role check when auth is wired
  if (view === 'admin' && currentUserRole !== 'admin') {
    showToast('Admin access required');
    return;
  }
  currentUserRole = view === 'admin' ? 'admin' : 'guest';
  // ... rest of setView unchanged
}
```

**`canViewFloorPlan()` enhancement for future per-role access:**
```js
// Current (engine.js):
function canViewFloorPlan(building) {
  if (currentUserRole === 'admin') return true;
  return FLOOR_PERMISSIONS[building]?.public === true;
}
// Future: also check allowed_roles[] from FLOOR_PERMISSIONS
```

---

## API Base URL

```js
const API_BASE    = '/api/campus';          // set per environment
const STRAPI_BASE = 'https://cms.siliconinduction.edu';  // set per environment
```

All Navigator API endpoints return `application/json`.
Write endpoints require `Authorization: Bearer <token>` with admin role.

---

## Section 1 — Campus Navigator API Endpoints

### 0. Node Types

The node type registry. Must be fetched **before** nodes: a node whose `type`
is not in this list fails validation client-side and is demoted to
`intermediate`, so loading nodes first would corrupt every node carrying a
custom type.

#### GET /api/campus/node-types
```json
[
  {
    "id": "academic",
    "label": "Academic",
    "color": "#8e44ad",
    "preference": 1.0,
    "connector": false,
    "floor_transition": false,
    "show_in_legend": true,
    "is_builtin": true,
    "is_locked": false
  }
]
```

#### POST /api/campus/node-types
Create a type. Body: same shape as a GET item, minus `is_builtin` / `is_locked`
(server-set). `id` must match `^[a-z0-9_]{1,24}$`; `color` must be `#rrggbb` —
it reaches an SVG `fill` attribute.

#### PUT /api/campus/node-types/:id
Update a type. `id` is immutable — every node stores it. `connector` and
`floor_transition` are rejected on a type with `is_locked` (routing branches on
those ids); `label`, `color` and `preference` are still editable.

#### DELETE /api/campus/node-types/:id
```json
{ "reassign_to": "intermediate" }
```
> **`reassign_to` is required when the type is in use, and both halves must
> happen in one transaction.** Deleting a type while nodes still reference it
> either fails the FK (`ON DELETE RESTRICT`) or, if the constraint is missing,
> leaves rows the frontend silently demotes to `intermediate` — losing the
> distinction with no error anywhere. `is_locked` types cannot be deleted at all.

Response: `{ "deleted": "lab", "reassigned": 7 }`

---

### 1. Campus Nodes

#### GET /api/campus/nodes
```json
[
  {
    "id": "ECE Building 1",
    "type": "academic",
    "x": 420.5, "y": 310.0, "placed": true,
    "preference": 1.0, "preference_locked": false, "preference_floor": null,
    "is_accessible": true,
    "parent_building": null,
    "floor_from": null, "floor_to": null
  }
]
```

> **`parent_building` applies to ALL node types** — not just stairwell/elevator.
> Any gate, academic, parking node with `parent_building` set opens that building's
> floor overlay when tapped in Graph view.

#### POST /api/campus/nodes
Create a new node. Body: same shape as GET item.

> **Id uniqueness spans both node tables.** `campus_nodes.id` and
> `campus_floor_nodes.id` share one keyspace in the client's routing graph, and
> its resolver prefers a campus node — so a campus node created with an id equal
> to a floor node's silently makes that floor node unroutable. Reject a create
> or rename whose id exists in *either* table. The client enforces this in
> `idOwner()`.
>
> **Bulk import must deduplicate.** Keep the first row for a repeated id and
> return the skipped count rather than failing the batch; see the import hazard
> note in `schema_tracker.md`.

#### PUT /api/campus/nodes/:id
Update a node. Partial update — only send changed fields.

#### DELETE /api/campus/nodes/:id
Delete a node. Backend cascades to edges, shapes, preferences, locked_routes.

#### POST /api/campus/nodes/:oldId/rename
Rename a node — cascades FK references atomically across 6 tables.
```json
{ "new_id": "ECE Building 1 - North Wing" }
```
> This must be a dedicated endpoint. Node `id` is a PK used as FK in 6 tables.
> The JS `renameNode()` in `admin.js` does the same in-memory cascade.

---

### 2. Campus Edges

#### GET /api/campus/edges
```json
[["ECE Building 1", "EIG 1"], ["EIG 1", "Gate No.1"]]
```

#### PUT /api/campus/edges
Replace full edge list (bulk import).

#### POST /api/campus/edges
```json
{ "node_a": "ECE Building 1", "node_b": "EIG 1" }
```

#### DELETE /api/campus/edges/:node_a/:node_b
Remove a single edge.

---

### 3. Edge Shapes

#### GET /api/campus/edge-shapes
```json
{
  "ECE Building 1||EIG 1": [{"x": 420.5, "y": 250.0}]
}
```

#### PUT /api/campus/edge-shapes/:edge_key
#### DELETE /api/campus/edge-shapes/:edge_key

---

### 4. Edge Preferences

#### GET /api/campus/edge-prefs
```json
{
  "ECE Building 1||EIG 1": { "preference": 1.4, "preference_floor": 1.2 }
}
```

#### PUT /api/campus/edge-prefs/:edge_key
#### DELETE /api/campus/edge-prefs/:edge_key
Reset to default (1.0).

---

### 5. Locked Routes

#### GET /api/campus/locked-routes
```json
[
  {
    "id": "Gate No.1||ECE Building 1||all",
    "from_node": "Gate No.1",
    "to_node": "ECE Building 1",
    "accessible_only": false,
    "path": ["Gate No.1", "EIG 1", "ECE Building 1"],
    "updated_at": "2026-06-14T10:30:00Z"
  }
]
```

#### PUT /api/campus/locked-routes/:id
#### DELETE /api/campus/locked-routes/:id

---

### 6. Floor Assets

#### GET /api/campus/floor-assets

One row per **wing** (see `campus_floor_assets`). A floor may be drawn from
several SVGs laid out left to right in one coordinate space:

```json
{
  "North Block": {
    "GF": {
      "order": 0,
      "wings": [
        {
          "name": "Lab Block",
          "path": "maps/LAB-BLOCK-GF.svg",
          "storage_type": "file",
          "content_box": [10, 43, 1004, 682]
        },
        {
          "name": "Academic",
          "path": "maps/Academic-building-GF.svg",
          "storage_type": "file",
          "content_box": [10, 85, 1004, 597]
        }
      ],
      "uploaded_at": "2026-06-14T09:00:00Z"
    }
  }
}
```

> `path` can be relative (`maps/filename.svg`) or a Strapi CDN URL.
>
> `content_box` is `[x, y, w, h]` — the wing's measured drawing extents inside
> its own sheet. The client scales each wing so this box fills a common height,
> which is what makes composite wings share top and bottom borders. Omit it (or
> send `null`) to fall back to the whole sheet. See `FLOOR_PLAN_CONTENT_BOXES`
> in `js/data.js`.
>
> **Layout fields are derived, not transported.** `dx`, `w`, `h` and the floor's
> `view_w` / `view_h` are computed by `seedFloorAssets()` from `content_box` and
> the wing order. A backend that sends them will have them overwritten.
>
> **Plans are fetched and injected as inline `<svg>`, not `<img src>`.** An
> `<img>` rasterises once at CSS size and blurs on zoom. This means the response
> must be same-origin or CORS-enabled — an `<img>` would not have needed either.
> Wing markup is sanitised client-side and every `id` is namespaced per wing,
> because all shipped plans declare `id="clipId0"` and two wings in one document
> would otherwise collide.

#### POST /api/campus/floor-assets/:building/:floor
Upload SVG. Backend sanitizes SVG server-side (strip scripts, on* handlers).
Returns stored file path.

#### DELETE /api/campus/floor-assets/:building/:floor

---

### 7. Floor Nodes

#### GET /api/campus/floor-nodes
```json
[
  {
    "id": "ECE Building 1 / 2F / Room 204",
    "building": "ECE Building 1",
    "floor": "2F",
    "label": "Room 204",
    "type": "academic",
    "svg_x": 240, "svg_y": 180,
    "placed": true,
    "is_accessible": true,
    "preference": 0.8,
    "entry_node": "ECE B1 Stairwell GF-2F",
    "entry_seconds": 30
  }
]
```

#### POST /api/campus/floor-nodes
#### PUT /api/campus/floor-nodes/:id
URL-encode the id (contains `/` and spaces).
#### DELETE /api/campus/floor-nodes/:id

---

> **Floor node link field.** `entry_node` is a direct link to **any** campus
> node — a door, gate, entrance or stairwell opening onto that floor node — with
> no floor test, and an optional `entry_seconds` walk time (default 15 s). It
> must be re-keyed when a campus node is renamed, or the edge silently
> disappears from the routing graph.
>
> The older `stairwell_node` is retired: it was the same campus↔floor edge with
> a fixed cost and a floor-serving test. Accept it on input for backward
> compatibility and fold it into `entry_node` at 30 s, preferring an explicit
> `entry_node` when both are present.

### 8. Floor Edges

> Both endpoints of an edge must be in the same building. They may be on
> **different floors** — an open staircase or ramp drawn on both plans — in
> which case the edge defaults to 30 s rather than 10 s and is deliberately not
> rendered on either plan, since it cannot be drawn in one coordinate space.

#### GET /api/campus/floor-edges
```json
[
  ["ECE Building 1 / 2F / Room 204", "ECE Building 1 / 2F / Room 206"]
]
```

#### POST /api/campus/floor-edges
#### DELETE /api/campus/floor-edges/:node_a/:node_b

---

### 9. Floor Edge Costs

#### GET /api/campus/floor-edge-costs
```json
{
  "ECE Building 1 / 2F / Room 204||ECE Building 1 / 2F / Room 206": {
    "travel_seconds": 8.0
  }
}
```

#### PUT /api/campus/floor-edge-costs/:edge_key
#### DELETE /api/campus/floor-edge-costs/:edge_key
Reset to default (10s).

---

### 10. Floor Edge Shapes

#### GET /api/campus/floor-edge-shapes
```json
{
  "ECE Building 1 / 2F / Room 204||ECE Building 1 / 2F / Room 206": [
    {"x": 120.0, "y": 85.0}
  ]
}
```

Bend points authored in the floor overlay's **Floor Path Shape** editor, so an
edge follows the corridor instead of cutting through walls.

Coordinates are in the floor plan's own SVG user space — the same space as a
floor node's `svg_x` / `svg_y`.

> **The key is canonical and order-sensitive.** `edge_key` is
> `floorEdgeKey(a, b)` — the two node ids sorted, joined by `||` — so both
> directions of an edge share one entry. A client walking the edge in the other
> direction must reverse the array (`floorEdgePoints()` in render.js does this).
> Sending the same shape under both orderings will produce duplicate, conflicting
> rows.
>
> **Renaming a floor node invalidates these keys.** The client rewrites them in
> the same operation as the rename and drops shapes whose edge or endpoint is
> gone (`rekeyFloorEdgeMaps()` / `pruneFloorEdgeMaps()`). A backend must do the
> equivalent, transactionally, or bends silently detach from their edge.

#### PUT /api/campus/floor-edge-shapes/:edge_key
#### DELETE /api/campus/floor-edge-shapes/:edge_key

---

### 11. Floor Permissions

#### GET /api/campus/floor-permissions
```json
{
  "ECE Building 1": { "public": true },
  "Hostel Block A": { "public": false }
}
```

#### PUT /api/campus/floor-permissions/:building
```json
{ "public": true }
```

---

### 12. Resume Navigation (user-scoped)

#### GET /api/campus/resume/:user_id
```json
{
  "from": "Gate No.1",
  "to": "ECE Building 1 / 2F / Room 204",
  "accessible_only": false,
  "last_step_id": "ECE Building 1 / 2F / Room 204",
  "last_floor": "2F",
  "last_building": "ECE Building 1",
  "saved_at": "2026-06-14T10:45:00Z"
}
```

> Standalone app stores this in localStorage (no user_id).
> With SiliconInduction auth, it becomes user-scoped and persists across devices.

#### PUT /api/campus/resume/:user_id
Called from `saveResumeState()` in `state.js` after every successful route calculation.

#### DELETE /api/campus/resume/:user_id
Called from `clearResumeState()` when user dismisses the banner or clears route.

---

## Section 2 — Strapi CMS Endpoints

### Strapi decisions (confirmed)

- **Option B:** Strapi is a content-only layer. All routing data stays in the custom PostgreSQL DB.
- **Scope:** Start with `Announcement` content type only (Phase 1). `CampusLocationMeta` added later.
- **Auth:** Static read-only API token for all Navigator→Strapi calls. SiliconInduction JWT is the user auth provider — Strapi is never used for auth.

### strapiFetch helper

```js
// In state.js — alongside apiFetch()
const STRAPI_TOKEN = 'your-read-only-strapi-api-token';  // from data.js constant

function strapiHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${STRAPI_TOKEN}`
  };
}

async function strapiFetch(path) {
  try {
    const res = await fetch(`${STRAPI_BASE}/api${path}`, { headers: strapiHeaders() });
    if (!res.ok) return null;
    return res.json();
  } catch (_) {
    return null;  // Strapi down → graceful degradation, routing unaffected
  }
}
```

### Announcement content type (Phase 1)

**Configure in Strapi Content-Type Builder** with these fields:

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `title` | Short text | ✅ | e.g. "Stairwell B closed" |
| `body` | Long text | ✅ | Full announcement text |
| `building` | Short text | ✅ | Must match `campus_nodes.id` exactly |
| `floor` | Short text | ❌ | null = whole building |
| `active` | Boolean | ✅ | Default: false |
| `expires_at` | Datetime | ❌ | null = never expires |

**API call the Navigator makes:**
```js
// In state.js
async function fetchAnnouncements(building, floor = null) {
  const filters =
    `filters[active][$eq]=true` +
    `&filters[building][$eq]=${encodeURIComponent(building)}` +
    (floor ? `&filters[floor][$eq]=${encodeURIComponent(floor)}` : '');
  const data = await strapiFetch(`/announcements?${filters}&populate=*`);
  if (!data?.data) return [];
  return data.data
    .map(a => ({
      title:      a.attributes.title,
      body:       a.attributes.body,
      floor:      a.attributes.floor || null,
      expires_at: a.attributes.expires_at
    }))
    .filter(a => !a.expires_at || new Date(a.expires_at) > new Date());
}
```

**Called from** `render.js` `renderBuildingAnnouncements(building, floor)`,
which is called from `renderFloorSvg()` and `openFloorOverlay()`.

### CampusLocationMeta content type (Phase 2 — future)

Add after first induction event. Does NOT replace `campus_nodes`.

| Field | Type | Notes |
|-------|------|-------|
| `node_id` | Short text (unique) | Matches `campus_nodes.id` |
| `display_name` | Short text | Full human-readable name |
| `description` | Rich text | Room/building description |
| `photo` | Media (single) | Building exterior |
| `department` | Short text | Owning department |
| `contact_email` | Email | |
| `announcements` | Relation (→ Announcement, many) | Linked announcements |

---

## Section 3 — state.js Migration Plan

Only `loadState()`, `saveAll()`, and the resume functions change.
Everything else in the app is identical.

### apiFetch + strapiFetch helpers

```js
const API_BASE    = '/api/campus';
const STRAPI_BASE = 'https://cms.siliconinduction.edu';
const STRAPI_TOKEN = 'your-read-only-api-token';

function authHeaders() {
  const token = sessionStorage.getItem('si-auth-token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
  };
}

function strapiHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${STRAPI_TOKEN}`
  };
}

async function apiFetch(path, options = {}) {
  const { method = 'GET', body } = options;
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: authHeaders(),
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) throw new Error(`API ${method} ${path} → ${res.status}`);
  return res.json();
}

async function strapiFetch(path) {
  try {
    const res = await fetch(`${STRAPI_BASE}/api${path}`, { headers: strapiHeaders() });
    if (!res.ok) return null;
    return res.json();
  } catch (_) { return null; }
}
```

### loadState() — after (API)

```js
async function loadState() {
  try {
    // Node types first and on their own: normalizeType() below rejects any type
    // the registry does not know, so the registry has to be in place before a
    // single node is normalised.
    NODE_TYPE_OVERRIDES = await apiFetch('/node-types');
    rebuildNodeTypes();
    const [
      nodes, edges, shapes, prefs, locked,
      floors, floorNodes, floorEdges, floorPerms,
      floorEdgeCosts, floorEdgeShapes
    ] = await Promise.all([
      apiFetch('/nodes'),
      apiFetch('/edges'),
      apiFetch('/edge-shapes'),
      apiFetch('/edge-prefs'),
      apiFetch('/locked-routes'),
      apiFetch('/floor-assets'),
      apiFetch('/floor-nodes'),
      apiFetch('/floor-edges'),
      apiFetch('/floor-permissions'),
      apiFetch('/floor-edge-costs'),
      apiFetch('/floor-edge-shapes'),
    ]);
    NODES                    = nodes;
    RAW_EDGES                = edges;
    EDGE_SHAPES              = shapes;
    EDGE_PREFERENCES         = prefs;
    LOCKED_ROUTE_CONSTRAINTS = locked;
    FLOOR_SVGS               = floors;
    FLOOR_NODES              = floorNodes;
    FLOOR_EDGES              = floorEdges;
    FLOOR_PERMISSIONS        = floorPerms;
    FLOOR_EDGE_COSTS         = floorEdgeCosts;
    FLOOR_EDGE_SHAPES_FLOOR  = floorEdgeShapes;
  } catch (err) {
    // Offline fallback — load DEFAULT_TSV seed data
    showToast('API unavailable — loading seed data');
    const parsed = parseTsv(DEFAULT_TSV);
    NODES     = parsed.nodes;
    RAW_EDGES = parsed.edges;
  }
  // Normalisation runs identically whether data came from API or localStorage
  NODES.forEach(n => {
    n.type = normalizeType(n.type);
    normalizeNodePreference(n);
    n.is_accessible = n.is_accessible !== false;
    n.placed = Number.isFinite(Number(n.x)) && Number.isFinite(Number(n.y));
  });
  invalidateEdgeCache();
  rebuildNodeMap();
  rebuildFloorNodeMap();
  normalizeEdgePreferences();
  normalizeLockedRouteConstraints();
  syncEdgePreferenceFloorsFromConstraints(false);
  buildUnifiedGraph();  // ← must be buildUnifiedGraph(), not rebuildGraph()
}
```

### saveAll() — after (API)

```js
function saveAll() {
  // Fire-and-forget per-entity — don't await, don't block UI
  apiFetch('/node-types',       { method: 'PUT', body: NODE_TYPE_OVERRIDES });
  apiFetch('/nodes',            { method: 'PUT', body: NODES.map(stripNodeRuntime) });
  apiFetch('/edges',            { method: 'PUT', body: RAW_EDGES });
  apiFetch('/edge-shapes',      { method: 'PUT', body: EDGE_SHAPES });
  apiFetch('/edge-prefs',       { method: 'PUT', body: EDGE_PREFERENCES });
  apiFetch('/locked-routes',    { method: 'PUT', body: LOCKED_ROUTE_CONSTRAINTS });
  apiFetch('/floor-nodes',      { method: 'PUT', body: FLOOR_NODES });
  apiFetch('/floor-edges',      { method: 'PUT', body: FLOOR_EDGES });
  apiFetch('/floor-permissions',{ method: 'PUT', body: FLOOR_PERMISSIONS });
  apiFetch('/floor-edge-costs', { method: 'PUT', body: FLOOR_EDGE_COSTS });
  apiFetch('/floor-edge-shapes',{ method: 'PUT', body: FLOOR_EDGE_SHAPES_FLOOR });
  updateStorageUsage();
}
```

### Resume functions — after (API)

```js
async function saveResumeState() {
  if (!routeResolved || !activeRoute?.path?.length) return;
  const userId = sessionStorage.getItem('si-user-id');
  if (!userId) return;  // anonymous — keep localStorage fallback
  const state = {
    from: routeResolved.from, to: routeResolved.to,
    accessible_only: routeResolved.accessibleOnly === true,
    last_step_id: activeStepId || activeRoute.path[0] || '',
    last_floor: floorOverlayFloor || '',
    last_building: floorOverlayBuilding || '',
    saved_at: new Date().toISOString()
  };
  apiFetch(`/resume/${encodeURIComponent(userId)}`, { method: 'PUT', body: state });
}

async function loadResumeState() {
  const userId = sessionStorage.getItem('si-user-id');
  if (!userId) {
    // Fall back to localStorage for anonymous / offline
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.resumeNav);
      if (!raw) return null;
      const state = JSON.parse(raw);
      if (Date.now() - (state.savedAt || 0) > 12 * 60 * 60 * 1000) {
        clearResumeState(); return null;
      }
      return state;
    } catch (_) { return null; }
  }
  const data = await apiFetch(`/resume/${encodeURIComponent(userId)}`).catch(() => null);
  if (!data) return null;
  if (!nodeMap[data.from] && !floorNodeMap[data.from]) return null;
  if (!nodeMap[data.to]   && !floorNodeMap[data.to])   return null;
  return data;
}

async function clearResumeState() {
  try { localStorage.removeItem(STORAGE_KEYS.resumeNav); } catch (_) {}
  const userId = sessionStorage.getItem('si-user-id');
  if (userId) apiFetch(`/resume/${encodeURIComponent(userId)}`, { method: 'DELETE' });
}
```

---

## Section 4 — AttendX v3.7 Schema Alignment

| Campus Navigator table | AttendX equivalent | Action |
|---|---|---|
| `campus_nodes` | `venue_locations` / `rooms` (if exists) | Check first — campus nodes that are buildings may already exist as venues. Routing columns (x, y, preference) are always new. |
| `campus_edges` | None | New table |
| `campus_edge_shapes` | None | New table |
| `campus_edge_preferences` | None | New table |
| `campus_locked_routes` | None | New table |
| `campus_floor_assets` | `venue_floors` (if exists) | Add file_path, storage_type, uploaded_at if floor table exists |
| `campus_floor_permissions` | `venue_permissions` (if exists) | Add `public` flag to existing permission table if one exists |
| `campus_floor_nodes` | `rooms` (if exists) | Add svg_x, svg_y, entry_node, entry_seconds, placed if room table exists |
| `campus_floor_edges` | None | New table |
| `campus_floor_edge_costs` | None | New table |
| `campus_floor_edge_shapes` | None | New table |
| `campus_resume_nav` | None | New table — add FK to SiliconInduction users table |
| `campus_node_types` | None | New table — node type registry, replaces the `campus_node_type` ENUM so the admin can add types at runtime |

Full `CREATE TABLE` statements for all 13 tables are in `schema_tracker.md`.

---

## Section 5 — Offline / Fallback Strategy

Critical for induction day — hundreds of devices on the same institute WiFi.

**Layer 1 — Service Worker cache:**
```js
// In service-worker.js (to be created)
const CACHE_NAME = 'campus-nav-v1';
const API_ROUTES = ['/api/campus/nodes', '/api/campus/edges', ...];

self.addEventListener('fetch', event => {
  if (API_ROUTES.some(r => event.request.url.includes(r))) {
    event.respondWith(
      fetch(event.request)
        .then(res => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(event.request, clone));
          return res;
        })
        .catch(() => caches.match(event.request))
    );
  }
});
```

**Layer 2 — DEFAULT_TSV fallback:**
Already implemented in `loadState()`. If API and cache are both unavailable, seed data loads. Show "Offline mode" banner.

**Background sync for writes:**
```js
// Queue failed saveAll() calls and replay when connectivity restores
self.addEventListener('sync', event => {
  if (event.tag === 'campus-nav-sync') {
    event.waitUntil(replayQueuedWrites());
  }
});
```

---

## Section 6 — Valkey (Redis-compatible) — Admin Write Locking

Prevents concurrent admin edits from two devices corrupting the routing graph.

**Backend implementation (Express example):**
```js
const valkey = new Valkey({ host: 'localhost', port: 6379 });

app.put('/api/campus/*', async (req, res, next) => {
  const lock = await valkey.set(
    'campus:admin:lock',
    req.user.id,
    'NX', 'EX', 30  // 30-second TTL, only set if not exists
  );
  if (!lock) {
    const holder = await valkey.get('campus:admin:lock');
    return res.status(409).json({ error: 'Another admin is editing', holder });
  }
  res.on('finish', () => valkey.del('campus:admin:lock'));
  next();
});
```

**Navigator app response to 409:**
```js
// In apiFetch():
if (res.status === 409) {
  const { holder } = await res.json();
  showToast(`Admin edit in progress by ${holder}. Try again in a moment.`);
  return;
}
```

The Navigator app itself has no Valkey dependency — the backend middleware handles it transparently.

---

## Section 7 — Firebase FCM — Future Push Notifications

Not implemented in the standalone app. Two planned use cases:

**Use case 1 — Admin broadcast**
Admin posts an announcement in Strapi with `active: true`. Backend sends FCM push to all connected Navigator clients. App receives it via service worker, calls `fetchAnnouncements()` to refresh the banner.

**Use case 2 — Route invalidation**
Admin changes a locked route or marks a stairwell as inaccessible. Backend sends FCM push. App receives it, calls `buildUnifiedGraph()` + `findRoute(false)` to silently recalculate the active route.

**Service worker FCM setup (future):**
```js
// In service-worker.js
importScripts('https://www.gstatic.com/firebasejs/9.x.x/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.x.x/firebase-messaging-compat.js');

firebase.initializeApp({ /* config */ });
const messaging = firebase.messaging();

messaging.onBackgroundMessage(payload => {
  if (payload.data.type === 'route-invalidated') {
    // Post message to active Navigator tab
    self.clients.matchAll().then(clients => {
      clients.forEach(c => c.postMessage({ type: 'REBUILD_ROUTE' }));
    });
  }
});
```

**Navigator app listens in `events.js`:**
```js
navigator.serviceWorker?.addEventListener('message', evt => {
  if (evt.data?.type === 'REBUILD_ROUTE') {
    buildUnifiedGraph();
    if (activeRoute) findRoute(false);
  }
});
```

---

## Section 8 — Migration Sequence

Run in this exact order:

1. Apply DB schema from `schema_tracker.md` against AttendX v3.7 PostgreSQL
2. Seed campus nodes + edges via XLSX import (Sheet 1) through Navigator Admin
3. Seed floor nodes via XLSX import (Sheet 2)
4. Configure Strapi `Announcement` content type (fields in Section 2)
5. Generate Strapi read-only API token, add to `data.js` as `STRAPI_TOKEN` constant
6. Build the 12 API endpoints (Section 1) against the new PostgreSQL tables
7. Replace `loadState()` and `saveAll()` in `state.js` with API versions (Section 3)
8. Add `strapiFetch()` helper to `state.js` (Section 3)
9. Wire SiliconInduction JWT → `sessionStorage['si-auth-token']`
10. Add admin tab gate to `setView()` in `render.js` (Section Auth Model)
11. Test offline: disconnect WiFi → verify DEFAULT_TSV fallback works
12. Deploy static files to Oracle VM nginx; confirm Cloudflare Tunnel HTTPS
13. Test floor SVG upload over HTTPS (File System Access API requires secure context)
