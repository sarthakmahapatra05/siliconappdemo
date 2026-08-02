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
├── schema_tracker.md        DB migration document — 13 tables, migration sequence, AttendX alignment
├── api_contract.md          API contract — 11 endpoints, auth flow, Strapi integration, migration code
├── implementation_plan.md   Open items: floor nodes in the route planner, import dedupe, id collision guard
├── css/
│   └── nav.css              All styles (1900+ lines)
├── js/
│   ├── data.js              Seed data (DEFAULT_TSV) + BUILDINGS + FLOOR_PLAN_CONTENT_BOXES + constants + STRAPI_BASE
│   ├── engine.js            Graph math, Dijkstra, MinHeap, buildUnifiedGraph
│   ├── state.js             localStorage persistence, import/export, parseTsv, seedFloorAssets, undo/redo, resume nav
│   ├── render.js            All DOM output — map, nodes, route steps, floor overlay, plan restyling, Phase C fullscreen
│   ├── admin.js             Node/edge CRUD, floor node CRUD, floor path shapes, mode management, permissions
│   ├── route.js             Route calculation, optimizer, lock/change/finalize
│   └── events.js            Event wiring, pointer handlers, pinch-to-zoom, init sequence
└── maps/
    ├── Silicon_Campus.svg   Campus base map
    └── [floor plan SVGs]    15 plans, mapped to buildings by BUILDINGS in data.js
```

**Load order is the dependency contract:**
`data → engine → state → render → admin → route → events`

---

## Running the App

### From the zip (recommended)

1. Extract `SU_Campus_Navigator.zip` — the extracted folder is self-contained.
2. Place your `Silicon_Campus.svg` campus base map inside the `maps/` folder.
3. Open `index.html` directly in **Chrome or Edge**.
4. No localhost server, no npm, no build tools.

### Folder structure after extraction

```
SU_Campus_Navigator/
├── index.html               ← open this in Chrome/Edge
├── README.md
├── api_contract.md
├── schema_tracker.md
├── implementation_plan.md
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
└── maps/
    ├── Silicon_Campus.svg   ← campus base map
    └── [floor plan SVGs]    ← mapped to buildings by BUILDINGS in data.js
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
Cloudflare Tunnel provides HTTPS.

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

**Node Editor** — place, rename, type, preference, accessibility, building link (parent_building for all types), floor transition metadata (stairwell/elevator). Nodes with no map position are marked `[unplaced]` in the dropdown.
**Node Types** — add, restyle and delete the node types every dropdown, the legend and the map colours read from
**Path Shape Editor** — add bend points to curve route lines between nodes
**Floor Plan Editor** — pick a building and floor, then **Open Floor Plan**. This is the only way into the floor overlay from Admin view: `tryOpenBuildingLink()` deliberately does nothing outside Graph view, so tapping a building on the map will not open it here.
**Floor Plan Mapping** — which SVGs make up each floor of a building, which campus nodes open it, floor order, guest visibility
**Route Locking** — lock routes so Dijkstra naturally produces the desired path; change locked routes manually

### Unplaced nodes

The `N unplaced` counter in the map header is a control. Clicking it (or Enter/Space) switches to Admin view and narrows the node list to just those nodes, selecting the first so **Place Selected On Map** works immediately.

The filter clears on any of four paths, so it can never silently hide nodes: **Show all**, typing a search, any full rebuild of the list, or placing the last unplaced node. It deliberately *survives* an individual placement, so a run of them can be worked through in one pass — the toast counts down as you go.

### Floor editor (inside the floor overlay)

Visible in the overlay's side panel whenever the view is Admin. It is the floor-plan counterpart of the campus map tools, split into the same collapsible blocks the campus sidebar uses — one per job:

| Block | Contains |
|---|---|
| **Floor Nodes** | **Add Node**, **Edit Connections**, the new-node name/type/accessibility fields, and **Allow drag reposition on plan** |
| **Selected Floor Node** | name, type (from the Node Types registry, incl. `stairwell` / `elevator`), X/Y, preference, accessibility, **Stairwell** and **Campus link**, the connection pills, **Cross-floor Link**, per-edge **Edge Travel Time**, Save, and Delete behind a danger-zone divider. Hidden until a node is selected; selecting one reopens it if collapsed |
| **Floor Path Shape** | pick a connection, then click the plan to drop bend points so the edge follows the corridor |

**Edit Connections** works like the campus one: the first node you click becomes the source (the overlay badge names it), and every node clicked after that toggles a connection to it. Clicking an already-connected node disconnects it. Selecting a node before pressing the button makes that node the source instead. `Escape` leaves the mode and clears the source.

Connection pills under the selected node open a per-edge `travel_seconds` override.

### How a floor node connects to the rest of the graph

Four kinds of edge reach a floor node, each with its own cost:

| Link | Set from | Reaches | Default cost |
|---|---|---|---|
| Same-floor edge | **Edit Connections** on the plan | another node on this floor, including the other wing | `FLOOR_TRAVEL_SECONDS_DEFAULT` (10 s) |
| Cross-floor edge | **Cross-floor Link** picker | a node on another floor of the same building | `FLOOR_CROSS_FLOOR_SECONDS_DEFAULT` (30 s) |
| Campus link | **Campus link** select | **any** campus node — a door, gate, entrance, or a stairwell/elevator node | `FLOOR_ENTRY_SECONDS_DEFAULT` (15 s), overridable per link |

**Campus link** is the honest way to model "this entrance opens into the lobby". It applies no floor test: a door joins one campus node to one floor node, and only the campus node ceasing to exist can invalidate it. Set **Link secs** to override the 15 s default; clearing the link clears its override too.

> **The separate Stairwell field is retired.** It linked a floor node to a campus stairwell/elevator and was a special case of Campus link — same campus↔floor edge, fixed cost, plus a floor-serving test — once cross-floor edges could join two floors directly. Existing `stairwell_node` values migrate into `entry_node` at 30 s on load, including from an older XLSX or Project JSON, so routes that worked before still work. An explicit Campus link already set is never overwritten. See `migrateStairwellLinks()` in state.js.

**Cross-floor Link** is for an open staircase or ramp drawn on both plans, joining the floors directly instead of routing through a campus stairwell. It cannot be made by clicking, since only one floor is on screen — pick the far floor and node from the two selects. Such an edge is real in the graph but cannot be *drawn* on a single plan, so it does not appear in the plan's edge layer or in the Floor Path Shape picker; it shows as a connection pill tagged with the far floor. Cross-**building** links stay blocked: model those on a campus node.

Both new link types survive rename (a campus rename carries the link), reload, Project JSON and XLSX, and each is a single undo step.

Dragging a node is gated by its own checkbox, the counterpart of **Allow drag reposition on map** in the campus Node Editor. Off by default because this is the view you pan and zoom most, and an unguarded press-and-slide that started on a marker used to move it silently. With it off, a press on a marker pans the plan like anywhere else; the X/Y fields stay available either way. Bend handles are always draggable. Everything routes through `pushHistory()`, so undo/redo covers the lot.

`Escape` leaves any floor mode and clears the mode badge.

**Floor plans follow the campus map's visibility rules.** `visibleFloorEdges()` mirrors `visibleEdgeKeys()` exactly:

| View / mode | Floor edges drawn |
|---|---|
| Graph view (guest) | none — the plan, its destinations and the route line, nothing else |
| Admin · connection mode | only edges touching the source node, so what a click will toggle is unambiguous |
| Admin · edit-path mode | only the edge being reshaped |
| Admin · otherwise | all of them |

Node markers follow the same principle: `renderFloorNodeLayer()` draws intermediate corridor markers only in Admin view, exactly as the campus map hides connectors in Graph view. Stairwells and lifts are the exception — they are connectors too, but a person has to physically find them, and the step list names them.

The raw graph is authoring scaffolding. Showing it to someone following a route put a web of corridor lines in direct competition with the route line they were trying to follow.

**Every button in the floor editor reports what it did, or why it did nothing.** Save and Delete with no selection, Set Time with no connection picked or a blank value, Reset on a connection that has no override, the cross-floor button when the building has one floor or the far floor is empty, Undo/Redo on an empty stack — each says so instead of appearing dead. The drag toggle announces which mode it just entered.

Other messages follow the campus editor's conventions: **Add Node** validates the name before entering placement mode rather than complaining after the click, the mode badge names the node being placed, toasts name the node and its floor (`Saved "Room 101" on GF`), connection toasts name both ends, the delete prompt says how many connections go with it, and a status line under the tools reports what is on this floor and what is selected — an empty floor and an unopened plan used to look identical.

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
- Floor ↔ Floor, same floor: `travel_seconds` override or `FLOOR_TRAVEL_SECONDS_DEFAULT` (10s)
- Floor ↔ Floor, across floors: `travel_seconds` override or `FLOOR_CROSS_FLOOR_SECONDS_DEFAULT` (30s)
- Campus ↔ Floor (stairwell/elevator): `FLOOR_TRANSITION_SECONDS_DEFAULT` (30s)
- Campus ↔ Floor (direct campus link): `entry_seconds` override or `FLOOR_ENTRY_SECONDS_DEFAULT` (15s)

Per-edge `travel_seconds` overrides are set via the floor node editor (click a connection pill → inline cost editor).

### Picking a destination

The **From** / **To** selects list campus nodes under a `Campus` group, then every placed floor node under one group per building, labelled `Room 101 (1F)`. Floors run in registry order (`floorKeysInOrder()`), not alphabetically, so a building reads `BASEMENT, GF, 1F, 2F` — and a node on a floor since dropped from the registry is still listed rather than quietly lost.

Two exclusions, matching the campus list: **connector** types are wiring rather than destinations, and **unplaced** nodes are left out because `dijkstra()` rejects an endpoint with no position, so offering one would promise a route that cannot resolve.

Floor plan *view* permission is deliberately not consulted here. `canViewFloorPlan()` gates seeing a plan, not routing to a room — a guest can be guided to a room in a building whose plans are restricted, which is also why the search list has always shown them.

Search still works as a shortcut and now sticks: because floor nodes are real options, a destination picked from search survives the next re-render. It used to be injected ad hoc and wiped by the following `renderAll()`, silently emptying the field.

### Phase C — Sequential floor view

A route that ends inside a building is presented as a timed tour in Graph view, not all at once. The campus map holds for `ROUTE_TOUR_CAMPUS_MS` (2.6 s) with the campus leg drawn — the part still to be walked outdoors — then each floor the route passes through is shown fullscreen in path order, `ROUTE_TOUR_FLOOR_MS` (3.6 s) apart, and the last one stays put. The header reads `Academic Block · 1F · 3/5 steps remaining · plan 2 of 2`.

Legs are consecutive runs of floor nodes on one building+floor, so a route that leaves a floor and returns shows it twice, in the right order. Buildings whose plans are restricted for guests are skipped rather than shown as an Access Restricted panel — routing through them is unaffected.

The tour is a preview, not a wizard: tapping any step, **← Campus**, **Close**, clearing the route, or switching view cancels it immediately and hands control back. Admin view never runs it — there the overlay is a work surface, and a timer moving the plan under an editing hand would be hostile.

Before this, the overlay opened the instant a route was found, covering the campus leg and showing only the first of possibly several floors.

Navigation is step-driven:
- Tap a **floor node step** → floor overlay enters fullscreen and focuses that node (pan + zoom + pulse highlight)
- Tap a **campus node step** → exits fullscreen, returns to campus map
- **← Campus** back button also exits fullscreen
- Phase indicator in the floor header shows: `"ECE Building 1 · 2F · 3/5 steps remaining"`
- Multi-floor routes: floor tab buttons show step counts (e.g. `2F · 3`) — switch tabs manually

### Resume navigation
After every successful route calculation, the route is saved to localStorage with a 12-hour expiry. On next load, a **Resume** banner appears offering to restore the last route. Dismiss clears it permanently.

---

## Floor Plans

`BUILDINGS` in `js/data.js` is the link between the campus graph and the plan SVGs in `maps/`. It declares, per building, which campus nodes open it and which SVG files make up each floor:

| Building | Campus nodes | Floors |
|---|---|---|
| **Academic Block** | Info Cell Entrance, Basement, Admin Building, Library, CSE Building Entrance 1 & 2 | BASEMENT, GF, 1F, 2F, 3F, 4F, 5F |
| **North Block** | ECE Building Entrance 1 & 2, EEE Building | GF, 1F, 2F, 3F |

On first load `seedFloorAssets()` expands the registry into `FLOOR_SVGS`, and `seedBuildingLinks()` stamps `parent_building` onto each building's campus nodes. Both live in `js/state.js`.

`FLOOR_SVGS` is **derived**, never authored: it is rebuilt from the registry on every load, so it is not persisted. What is persisted is `FLOOR_REGISTRY_OVERRIDES` — whatever the admin changed.

### Composite floors

A floor can be drawn from more than one SVG. Every North Block floor is two files — the Lab Block wing then the Academic wing, in that order — laid out side by side in a single coordinate space:

```text
North Block GF   viewBox 0 0 2471 768
  ├─ LAB-BLOCK-GF.svg          x    0 .. 1131   viewBox 10 43 1004 682
  └─ Academic-building-GF.svg  x 1179 .. 2471   viewBox 10 85 1004 597
```

One space per floor means a node in one wing connects **directly** to a node in the other — no bridging node needed. Each wing is a nested `<svg>`, so nothing is re-projected.

**Wings are normalised, not tiled.** The exporter centred whatever it had on each sheet, so the drawings sit at different offsets and heights inside their own `1024×768` pages — laying the raw sheets edge to edge left the two wings' borders visibly out of line. `FLOOR_PLAN_CONTENT_BOXES` in `js/data.js` records each plan's measured content box, and `seedFloorAssets()` scales every wing so that box fills `FLOOR_WING_H` (768) exactly:

- Normalising on **height** is what puts every wing's top and bottom border on the same line.
- Keeping each wing's **aspect ratio** is what stops the drawings being stretched to get there — so wings come out different widths, and `view_w` varies per floor (2471, 2618, 2651, 2576 for North Block GF–3F).
- `FLOOR_WING_GAP` (48 units) separates them so two borders never touch.

The crop and scale are expressed once as the nested `<svg>`'s `viewBox`, never pushed down into individual elements. Slot and viewBox share an aspect ratio by construction, so the default `xMidYMid meet` fits exactly.

Single-wing floors go through the same path — `Academic Block GF` is `view_w 1137`, not 1024, because its content box is cropped and normalised too.

Every plan in `maps/` declares `id="clipId0"` and references it with `url(#clipId0)` (1563 times in the largest). Two wings in one document would therefore make the second wing resolve the first wing's clip path and vanish, so `sanitizeSvg(text, idPrefix)` namespaces every id and reference per wing.

### Rendering

Plans are fetched and injected as **inline `<svg>`**, not `<img src>`. An `<img>` rasterises the SVG once at its CSS size and stretches that bitmap on zoom; inline SVG stays in the live render tree and redraws crisply at every zoom level. Same approach as `loadCampusMapSvg()` for the campus map.

Fetching is lazy and cached: a floor's SVG is loaded when its tab is first opened, kept in `floorWingCache` keyed by path, and a spinner shows while it loads. The plans run from 43 KB to 2.7 MB, so this matters.

#### Making CAD sheets legible on a dark canvas

The plans are drawn for white paper. `restyleFloorPlan()` in `js/render.js` rewrites each wing once, on load, inside the same cache:

**Ink colour.** Much of the linework is black or near-black (`rgb(0,0,0)`, `rgb(38,57,76)`, `rgb(19,33,38)`) and was invisible. Every `stroke`/`fill` is remapped to `tint × (1 − 0.45 × luminance)` with a cool-white tint — dark ink goes fully bright, already-bright layers (cyan, yellow, green) dim only to ~0.6 instead of inverting to near-black the way a plain invert would. Walls end up the brightest thing on the sheet at ~0.92 luminance against a ~0.06 canvas.

> This is **not** done with an SVG `feColorMatrix`, even though the campus map uses one. A filter forces the browser to rasterise the subtree into a buffer sized for the element's current layout box, and `.floor-stage`'s zoom transform then stretches that buffer — text and linework blurred the moment you zoomed. Rewriting the colours keeps the plan pure vector, and drops a full-canvas filter pass per frame on plans carrying 20k+ polylines.

**Stroke weight.** 79% of floor strokes are `0.25` in a 1024-wide viewBox; the campus map is a uniform `0.5` in an 800-wide viewBox — 2.6× heavier relative to the drawing. On a canvas that also shares its width with the editor panel, those hairlines landed under one device pixel and antialiased away to nothing. `FLOOR_STROKE_GAIN` (3.8) and `FLOOR_STROKE_MIN` (0.5) put the lightest plan at 1.07× campus weight and a typical stroke at 1.48×.

**Text.** The exporter both fills *and* hairline-strokes its glyphs. Scaling that outline with everything else added 9–19% of the em to each side of every stem — against stems only ~10% of the em, which closed the counters and turned room labels into blobs. `.floor-plan-svg text { stroke: none }` drops it; the glyphs are filled, so it bought nothing.

#### Zoom sharpness

Zoom is a CSS `transform: scale()` on `.floor-stage`, and a CSS transform does not re-run the vector rasteriser — the compositor scales whatever raster the layer already holds. `will-change: transform` explicitly tells the compositor not to re-raster, which is right during a gesture and wrong once it ends, so the plan stayed pinned at its 1× raster and every zoom step magnified a fixed-resolution texture. (Opening a plan straight from `maps/` looks crisp because browser zoom involves no CSS transform at all — it re-renders the vectors at the new device scale.)

The hint is now applied **only while the view is moving**, on both surfaces:

| Surface | Gate | Added / cleared by |
|---|---|---|
| Floor plan | `.floor-canvas.floor-interacting .floor-stage` | `markFloorInteracting()`, cleared after `ZOOM_IDLE_MS` |
| Campus map | `.map-area.zooming/.panning .map-stage` | `beginZoomSession()` / `beginPanSession()` |

On the campus side this also sharpens `#overlay` — node markers, labels, edges and the route line all live inside `.map-stage` and were being magnified from the same pinned raster.

Expect a brief softness *during* a drag or pinch that resolves the moment it settles. That is the trade.

> **Known limit.** Two-wing floors put ~2500 user units into the same canvas width, so they rasterise at roughly half the px-per-drawing-unit of a single-wing floor and will not look as sharp. That is inherent to drawing both wings in one coordinate space, which is what lets a corridor node in one wing connect to the other.

### Node Types panel (Admin view)

Node types are a registry, not a hardcoded list. `NODE_TYPE_DEFAULTS` in `data.js` ships twelve; the panel layers the admin's edits on top, and everything downstream — the three type dropdowns, the legend, marker colour and shape, the From/To destination lists, the graph-view search — reads the merged result through `nodeTypeSpec()` / `typeColor()` / `isConnectorType()`. Adding a type reaches all of them with no second list to update.

A type carries more than a colour:

| Field | Effect |
|-------|--------|
| `label`, `color` | Legend entry, dropdown text, marker fill on campus map and floor plans |
| `preference` | Default preference for a **new** node of this type. Existing nodes keep theirs |
| `connector` | Wiring, not a destination — hidden in Graph view, kept out of the From/To lists and the graph-view search, drawn as a smaller dot |
| `floorTransition` | Bridges two floors — gets From/To Floor fields, draws as a diamond, selectable as a floor node's stairwell. Implies `connector` |
| `legend` | Show a swatch in the map legend |

`intermediate`, `stairwell` and `elevator` are marked **fixed**: routing and the floor overlay branch on those ids, so they can be restyled but not deleted, and their two behaviour flags are locked.

A type id is what every node stores, so it cannot be renamed in place — delete and re-add. Deleting a type in use asks where its nodes go first: without that, they would carry a type `normalizeType()` rejects and get silently demoted to path nodes on the next load. The delete and the reassignment are one undo step.

Only the difference from the shipped defaults is stored, so a later edit to `data.js` still reaches anyone who never customised that type.

### Floor Plan Mapping panel (Admin view)

Overrides the shipped registry: pick which SVGs make up a floor, reorder or add floors, link campus nodes, add buildings, and toggle guest visibility. Edits go to a draft and only reach `FLOOR_SVGS` on **Save Mapping**; **Reset To Default** drops all overrides. Undo/redo covers both.

Only buildings that actually differ from `BUILDINGS` are stored, so a later edit to `data.js` still reaches anyone who never customised that building.

### Permissions

`canViewFloorPlan()` gates guests per building. **Unset means visible** — restricting is the deliberate act, via the panel's *Floor plans visible to guests* toggle. Admin view always bypasses. A restricted building shows "Access Restricted"; routing through it still works.

---

## Building Link (Structure Groups)

Any campus node of **any type** can be linked to a building via the **Building Link** panel in the Node Editor, by setting `parent_building`. In Graph view, tapping that node opens the building's floor overlay — so gates, academic buildings, parking nodes, anything can serve as a building entry point. No separate Structure Groups collection is needed.

The panel shows how many nodes and floors the chosen building has. For `stairwell` / `elevator` nodes it also shows **From Floor** / **To Floor**, as dropdowns built from that building's real floor list — `buildUnifiedGraph()` matches these against a floor node's `floor` by exact string, so free text let a typo silently drop the transition edge.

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

**Floor nodes use this same list.** The floor editor's type pickers previously offered only six types, omitting `stairwell` and `elevator` — which are exactly what `buildUnifiedGraph()` matches a campus transition node against, so cross-floor links could not be authored from that panel.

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

`Escape` covers the floor modes too (`floor-add-node`, `floor-connection`, `floor-edit-path`) — it clears the mode and hides the overlay's mode badge.

---

## Data Persistence

All data auto-saved to `localStorage` after every mutation.

**Floor graphs ship empty.** `FLOOR_NODES` and `FLOOR_EDGES` start as `[]` — room nodes and their connections are authored in the floor editor, not seeded from a file. Only what an admin draws is persisted. The campus graph is different: `DEFAULT_TSV` seeds 94 nodes and their edges.

Those seeded campus nodes ship with **no coordinates**, so on a genuinely fresh install every one is unplaced and must be positioned. (A blank `X`/`Y` cell is normalised to `NaN` in `parseTsv` — reading it straight through would make `Number('')` → `0`, marking every coordinate-less row as placed at the origin.)

| Key | Content |
|-----|---------|
| `su-camp-nav-nodes-v2` | Campus node positions, types, preferences |
| `su-camp-nav-node-types-v1` | Node type registry — admin edits over the shipped defaults |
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
| `type` | Node type id — must exist in the registry (Admin → Node Types) |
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
| `Preference` | Float 0.1–6.0. A sheet exported before this column existed still imports — those rows fall back to the type's default |
| `Type` | Node type id — must exist in the registry (Admin → Node Types) |
| `Is_Accessible` | true/false |
| `Connected_To` | Comma-separated floor node labels. A neighbour on another floor is written `FLOOR/Label` (e.g. `1F/Landing`); a bare name means the same floor. The prefix is only read as a floor when it looks like a floor id, so a label such as `Lab A/B` is safe |
| `Stairwell_Node` | Campus stairwell/elevator node ID |
| `Entry_Node` | Any campus node ID for a direct campus link. Blank for none |
| `Entry_Seconds` | Walk time for that link. Blank uses the 15 s default |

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
| **Floor path shapes** | ✅ Complete | Bend points on floor edges, draggable handles, undo/redo, route follows the bends |
| **Floor editor parity** | ✅ Complete | Admin-view entry point, full type list, X/Y + preference fields, edge-map re-keying on rename/delete |
| **Plan legibility** | ✅ Complete | Markup recolor, stroke gain, text stroke removal, gesture-gated compositor hint |
| **Wing alignment** | ✅ Complete | Content-box normalisation so composite wings share top and bottom borders |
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
| App itself | Static files (index.html + css/ + js/ + maps/) | Served by nginx on Oracle VM — no server process needed |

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
