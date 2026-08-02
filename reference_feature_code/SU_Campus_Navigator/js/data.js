// ─────────────────────────────────────────────────────────────────────────────
// data.js — Seed data and all compile-time constants
//
// Dependencies : none
// Consumed by  : engine.js, state.js, render.js, admin.js, route.js, events.js
//
// This file must load FIRST. It defines every const the rest of the app reads.
// No functions, no DOM access, no mutation of shared globals.
// ─────────────────────────────────────────────────────────────────────────────

// ── Seed node/edge data ───────────────────────────────────────────────────────
// Loaded by parseTsv() in state.js on first run (empty localStorage).
// Format: Node<TAB>X<TAB>Y<TAB>To (comma-list)<TAB>type<TAB>preference<TAB>is_accessible
// Once the admin saves any edits, localStorage takes over and this is ignored.
// Future integration point: replace with a fetch('/api/campus/nodes') call in loadState().
const DEFAULT_TSV = `Node	X	Y	To	type	preference	is_accessible
Gate No.1			EIG 1	gate	0.2	1
Gate No.2			EIG 3	gate	0.5	1
Gate No.3			FIG 2	gate	0.5	1
Staff Parking			EIG 1	parking	0.65	1
Info Cell Entrance			Basement, ECE Building Entrance 1, EIB, New Inter	academic	0.6	1
Account section			BIA	academic	1	1
Admin Building				academic	1.2	1
ECE Building Entrance 1			Basement, ECE Building Entrance 2, EIB, Info Cell Entrance, New Inter	academic	2.5	1
ECE Building Entrance 2			ECE Building Entrance 1, EIF 3, Field Entrance 3	academic	1.5	1
Book Issue			BIA	academic	1	1
CSE Building Entrance 1			Final I	academic	1	1
Library			EIL, Final I, SIL	academic	2	1
CSE Building Entrance 2			EIL 2, Veg Canteen, VIE	academic	1	1
Veg Canteen			CSE Building Entrance 2, VIE	food	0.75	1
Cafeteria			CIS 1, CIS 3, CIS 4, Girls' Hostel, SIG	food	1.5	1
Girls' Hostel			Cafeteria, CIS 3, CIS 4, SIG	hostel	1.5	1
Skylab			EIL, EIS, SIC, SIL	garden	0.95	1
Campus Store(ABD)			AIC	food	0.9	1
Creative Club			AIC, SIG, South Lawn	club	0.4	1
Boys' H1			BHIG 2	hostel	0.8	1
Basement			ECE Building Entrance 1, EIB, Info Cell Entrance, New Inter	academic	0.01	1
Guest House			BHIG 2, GIE 1, GIE 2	hostel	0.75	1
Non-Veg Canteen			GIE 1, NIF	food	2	1
Field entrance 1			DIG, FIB 2, NIF	gate	0.5	0
4th Year Dining Hall			DIG	food	0.4	1
GYM			BHIG, DIG	sports	1	1
Boys' H2			BIBH 1	hostel	0.3	1
Bus Stand			BIBH 2	gate	0.9	1
Boys' H3			BIBH 3	hostel	0.9	1
Field entrance 2			Badminton, BIF, EIF, EIF 2, FIN 3, Volleyball	gate	0.3	1
Field Entrance 3			Amphitheatre, ECE Building Entrance 2, EIF 2, EIF 3, FIN 1, FIN 3, North Lawn	gate	0.3	1
Field Entrance 4			FIF, FIF 2, FIG 1, Football Field, NIF 2	gate	0.5	0
Field Entrance 5			Basketball 2, BIF 1, BIF 3, GIB, Kabaddi	gate	0.5	0
Basketball 1			BIF, FIB, FIB 2, SUNDECK 1, Volleyball	sports	0.6	1
Basketball 2			BIF 1, FIB 2, Field Entrance 5, GIB, Kabaddi, SUNDECK 2	sports	1	1
Football Field			BIF 1, Field Entrance 4, FIG 1, NIF 2, SUNDECK 2	sports	1	1
North Lawn			Amphitheatre, Field Entrance 3, FIN 1, FIN 3, NIF 2	sports	1.5	1
South Lawn			BHIG 2, CIS 3, Creative Club, SIE, SIG	garden	1.5	1
EEE Building			EIF, EIS 2	academic	1.4	1
Badminton			BIF, Field entrance 2, FIN 3, SUNDECK 1, Volleyball	sports	1.2	1
Volleyball			Badminton, Basketball 1, BIF, Field entrance 2, FIN 3, SUNDECK 1	sports	1	1
Amphitheatre			Field Entrance 3, FIN 3, North Lawn	stage	0.4	1
Kabaddi			Basketball 2, BIF 1, Field Entrance 5, GIB	sports	1	1
EIG 1			EIG 2, Gate No.1, New Inter, Staff Parking	intermediate	2	1
EIG 2			EIG 1, EIG 3	intermediate	2	1
EIG 3			EIF 3, EIG 2, FIN 2, Gate No.2	intermediate	2.5	1
FIN 1			Field Entrance 3, NIF 2, North Lawn	intermediate	1.5	1
FIN 2			EIG 3, FIF 2	intermediate	3	1
FIF			Field Entrance 4, FIF 2, FIG 2	intermediate	2	1
FIG 1			BIF 1, Field Entrance 4, Football Field, NIF 2	intermediate	1	1
FIG 2			BIF 2, FIF, Gate No.3	intermediate	1.5	1
BIF 1			Basketball 2, Field Entrance 5, FIG 1, Football Field, GIB, Kabaddi	intermediate	1	1
BIF 2			BIF 3, FIG 2	intermediate	2	1
BIF 3			BHIG, BIF 2, Field Entrance 5	intermediate	2	1
GIB			Basketball 2, BIF 1, FIB 2, Field Entrance 5, Kabaddi	intermediate	1	1
BHIG			BIBH 1, BIF 3, DIG, GYM	intermediate	2	1
BIBH 1			BHIG, BIBH 2, Boys' H2	intermediate	2	1
BIBH 2			BIBH 1, BIBH 3, Bus Stand	intermediate	1	1
BIBH 3			BIBH 2, Boys' H3	intermediate	1	1
DIG			4th Year Dining Hall, BHIG, Field entrance 1, GYM, NIF	intermediate	2	1
SUNDECK 1			Badminton, Basketball 1, SUNDECK 2, Volleyball	sports	1.5	1
SUNDECK 2			Basketball 2, FIB 2, Football Field, SUNDECK 1	sports	1.5	1
FIB			Basketball 1, BIF, FIB 2	intermediate	2	1
BIF			Badminton, Basketball 1, FIB, Field entrance 2, FIN 3, Volleyball	intermediate	2	1
FIN 3			Amphitheatre, Badminton, BIF, Field entrance 2, Field Entrance 3, North Lawn, Volleyball	intermediate	0.6	1
EIF			EEE Building, EIF 2, Field entrance 2, GIE 1	intermediate	2.5	1
GIE 1			EIF, GIE 2, Guest House, NIF, Non-Veg Canteen	intermediate	4	1
BHIG 2			Boys' H1, GIE 2, Guest House, SIE, South Lawn	intermediate	0.6	1
GIE 2			BHIG 2, GIE 1, Guest House, SIE	intermediate	5	1
SIE			BHIG 2, CIS 3, GIE 2, South Lawn	intermediate	5	1
EIS			EIS 2, SIB, Skylab	intermediate	0.95	1
SIB			EIB, EIS, EIS 2, Final I	intermediate	3.5	1
EIB			Basement, ECE Building Entrance 1, Final I, Info Cell Entrance, New Inter, SIB	intermediate	4	1
BIA			Account section, Book Issue, Final I	intermediate	1	1
SIL			Final I, Library, Skylab	intermediate	2	1
SIC			CIS 1, CIS 2, CIS 4, Skylab	intermediate	0.7	1
CIS 1			Cafeteria, CIS 4, EIL 2, SIC, VIE	intermediate	1.51	1
CIS 2			CIS 4, EIS 2, SIC	intermediate	2	1
CIS 3			Cafeteria, CIS 4, Girls' Hostel, SIE, SIG, South Lawn	intermediate	3	1
CIS 4			Cafeteria, CIS 1, CIS 2, CIS 3, Girls' Hostel, SIC, SIG	intermediate	2.51	1
SIG			AIC, Cafeteria, CIS 3, CIS 4, Creative Club, Girls' Hostel, South Lawn	intermediate	1.5	1
AIC			Campus Store(ABD), Creative Club, SIG	intermediate	1	1
VIE			CIS 1, CSE Building Entrance 2, EIL 2, Veg Canteen	intermediate	2.5	1
EIL			EIL 2, Library, Skylab	intermediate	2	1
NIF			DIG, Field entrance 1, GIE 1, Non-Veg Canteen	intermediate	2	1
Final I			BIA, CSE Building Entrance 1, EIB, Library, SIB, SIL	intermediate	4	1
New Inter			Basement, ECE Building Entrance 1, EIB, EIG 1, Info Cell Entrance	intermediate	6	1
EIF 2			EIF, EIF 3, Field entrance 2, Field Entrance 3	intermediate	2.5	1
FIB 2			Basketball 1, Basketball 2, FIB, Field entrance 1, GIB, SUNDECK 2	intermediate	0.7	1
NIF 2			Field Entrance 4, FIG 1, FIN 1, Football Field, North Lawn	intermediate	1	1
EIS 2			CIS 2, EEE Building, EIS, SIB	intermediate	2.5	1
EIF 3			ECE Building Entrance 2, EIF 2, EIG 3, Field Entrance 3	intermediate	2.5	1
FIF 2			Field Entrance 4, FIF, FIN 2	intermediate	2	1
EIL 2			CIS 1, CSE Building Entrance 2, EIL, VIE	intermediate	2.5	1`;

// ── Building registry ─────────────────────────────────────────────────────────
// The link between the campus graph and the floor plans in maps/. This is the
// shipped default; the admin's Floor Plan Mapping panel deep-merges its own
// overrides on top (see seedFloorAssets() in state.js).
//
//   nodes        campus node IDs that open this building's floor overlay. On
//                first run seedBuildingLinks() stamps parent_building on each.
//   floors       ORDER MATTERS — this is the tab order. Sorting keys
//                alphabetically gave "1F, 2F, BASEMENT, GF"; an explicit list
//                keeps a basement below the ground floor where it belongs.
//   defaultFloor tab to land on when the overlay opens.
//   wings        one or more plan SVGs laid out left-to-right in a single
//                coordinate space. North Block's floors are drawn as two
//                separate files, so a floor there is the Academic wing at
//                x 0..1024 and the Lab Block wing at x 1024..2048. One space
//                per floor means a corridor node in one wing can connect
//                directly to a node in the other.
const BUILDINGS = {
  'Academic Block': {
    nodes: [
      'Info Cell Entrance', 'Basement', 'Admin Building', 'Library',
      'CSE Building Entrance 1', 'CSE Building Entrance 2'
    ],
    defaultFloor: 'GF',
    floors: [
      { id: 'BASEMENT', wings: [{ name: 'Block A',   path: 'maps/SILICON ADM BLDG-A BASEMENT.svg' }] },
      { id: 'GF',       wings: [{ name: 'Block A+B', path: 'maps/SILICON ADM BLDG-A+B GF.svg' }] },
      { id: '1F',       wings: [{ name: 'Block A+B', path: 'maps/SILICON ADM BLDG-A+B 1F.svg' }] },
      { id: '2F',       wings: [{ name: 'Block A+B', path: 'maps/SILICON ADM BLDG-A+B 2F.svg' }] },
      { id: '3F',       wings: [{ name: 'Block A+B', path: 'maps/SILICON ADM BLDG-A+B 3F.svg' }] },
      { id: '4F',       wings: [{ name: 'Block A+B', path: 'maps/SILICON ADM BLDG-A+B 4F.svg' }] },
      { id: '5F',       wings: [{ name: 'Block A+B', path: 'maps/SILICON ADM BLDG-A+B 5F.svg' }] }
    ]
  },
  'North Block': {
    nodes: ['ECE Building Entrance 1', 'ECE Building Entrance 2', 'EEE Building'],
    defaultFloor: 'GF',
    floors: [
      // Lab Block sits left of the Academic wing — that is the real-world
      // arrangement, and wings are laid out in array order, left to right.
      { id: 'GF', wings: [{ name: 'Lab Block', path: 'maps/LAB-BLOCK-GF.svg' },
                          { name: 'Academic', path: 'maps/Academic-building-GF.svg' }] },
      { id: '1F', wings: [{ name: 'Lab Block', path: 'maps/LAB-BLOCK-1F.svg' },
                          { name: 'Academic', path: 'maps/Academic-building-1F.svg' }] },
      { id: '2F', wings: [{ name: 'Lab Block', path: 'maps/LAB-BLOCK-2F.svg' },
                          { name: 'Academic', path: 'maps/Academic-building-2F.svg' }] },
      { id: '3F', wings: [{ name: 'Lab Block', path: 'maps/LAB-BLOCK-3F.svg' },
                          { name: 'Academic', path: 'maps/Academic-building-3F.svg' }] }
    ]
  }
};

// Every plan in maps/ is authored at viewBox="0 0 1024 768", but the drawing
// inside that sheet is neither the same size nor in the same place from file to
// file — the exporter just centred whatever it had. FLOOR_WING_H is the height
// every wing is normalised to; FLOOR_WING_W is only the fallback sheet width for
// a plan with no measured content box.
const FLOOR_WING_W = 1024;
const FLOOR_WING_H = 768;

// Blank space between two wings of the same floor, in the floor's own units.
// Butted together their border rectangles would touch and read as one building.
const FLOOR_WING_GAP = 48;

// Measured content box of each plan: [x, y, w, h] of the actual linework inside
// its 1024x768 sheet, ignoring the full-sheet clip rect in <defs>.
//
// This is what makes wings line up. Composing the raw sheets side by side put
// each drawing wherever the exporter had centred it, so on North Block the two
// wings' border rectangles sat at different heights — visibly misaligned. Each
// wing is now scaled so its content box fills FLOOR_WING_H exactly, which puts
// every wing's top and bottom border on the same line. Aspect ratio is
// preserved, so wings end up different widths, which is correct: they are
// different buildings drawn at different scales.
//
// It fixes the single-wing plans too. The basement is a 252x449 drawing adrift
// in a 1024x768 sheet, so it used to render as a small island of linework
// surrounded by empty canvas; normalised, it fills the height like every other
// floor.
//
// Regenerate if a plan in maps/ is replaced — an entry that disagrees with its
// file crops or stretches that wing. Anything absent falls back to the whole
// sheet, so an unlisted plan still renders, just unnormalised.
const FLOOR_PLAN_CONTENT_BOXES = {
  'maps/Academic-building-1F.svg':          [  10,  109, 1004,  550],
  'maps/Academic-building-2F.svg':          [  10,  118, 1004,  531],
  'maps/Academic-building-3F.svg':          [  10,  108, 1004,  551],
  'maps/Academic-building-GF.svg':          [  10,   85, 1004,  597],
  'maps/LAB-BLOCK-1F.svg':                  [  10,   54, 1004,  660],
  'maps/LAB-BLOCK-2F.svg':                  [  10,   49, 1004,  670],
  'maps/LAB-BLOCK-3F.svg':                  [  10,   42, 1004,  683],
  'maps/LAB-BLOCK-GF.svg':                  [  10,   43, 1004,  682],
  'maps/SILICON ADM BLDG-A BASEMENT.svg':   [ 469,  170,  252,  449],
  'maps/SILICON ADM BLDG-A+B 1F.svg':       [ 114,   68,  735,  498],
  'maps/SILICON ADM BLDG-A+B 2F.svg':       [ 192,  184,  694,  468],
  'maps/SILICON ADM BLDG-A+B 3F.svg':       [   7,   11, 1011,  683],
  'maps/SILICON ADM BLDG-A+B 4F.svg':       [  65,   69,  892,  602],
  'maps/SILICON ADM BLDG-A+B 5F.svg':       [  19,   54,  983,  664],
  'maps/SILICON ADM BLDG-A+B GF.svg':       [  31,   76,  970,  655]
};

// Every plan SVG selectable in the Floor Plan Mapping panel's wing picker.
// Kept explicit — the browser cannot list a directory.
const FLOOR_PLAN_FILES = [
  'maps/SILICON ADM BLDG-A BASEMENT.svg',
  'maps/SILICON ADM BLDG-A+B GF.svg',
  'maps/SILICON ADM BLDG-A+B 1F.svg',
  'maps/SILICON ADM BLDG-A+B 2F.svg',
  'maps/SILICON ADM BLDG-A+B 3F.svg',
  'maps/SILICON ADM BLDG-A+B 4F.svg',
  'maps/SILICON ADM BLDG-A+B 5F.svg',
  'maps/Academic-building-GF.svg',
  'maps/Academic-building-1F.svg',
  'maps/Academic-building-2F.svg',
  'maps/Academic-building-3F.svg',
  'maps/LAB-BLOCK-GF.svg',
  'maps/LAB-BLOCK-1F.svg',
  'maps/LAB-BLOCK-2F.svg',
  'maps/LAB-BLOCK-3F.svg'
];

// ── localStorage key registry ─────────────────────────────────────────────────
// Versioned keys — bump the version suffix when the stored schema changes to
// avoid loading stale data from a previous format.
const STORAGE_KEYS = {
  nodes:        'su-camp-nav-nodes-v2',
  edges:        'su-camp-nav-edges-v2',
  shapes:       'su-camp-nav-edge-shapes-v2',
  edgePrefs:    'su-camp-nav-edge-preferences-v1',
  lockedRoutes: 'su-camp-nav-locked-route-constraints-v1',
  floors:       'su-camp-nav-floor-assets-v3',
  legacyFloors: 'su-camp-nav-floor-svgs-v2',
  uiScale:      'su-camp-nav-ui-scale-v1',
  // Phase A: floor-wise nodes and edges (separate from campus graph)
  floorNodes:   'su-camp-nav-floor-nodes-v1',
  floorEdges:   'su-camp-nav-floor-edges-v1',
  // Phase B: per-building floor plan access permissions
  floorPerms:   'su-camp-nav-floor-permissions-v1',
  // Phase A-coord: per-floor-edge travel cost overrides and bend shapes
  floorEdgeCosts:  'su-camp-nav-floor-edge-costs-v1',
  floorEdgeShapes: 'su-camp-nav-floor-edge-shapes-v1',
  // Option B: resume navigation state — persists last active route between sessions
  resumeNav:       'su-camp-nav-resume-nav-v1',
  // Building registry: admin edits layered over the BUILDINGS default above
  floorRegistry:   'su-camp-nav-floor-registry-v1',
  // Admin edits to the shipped NODE_TYPE_DEFAULTS registry (see below)
  nodeTypes:       'su-camp-nav-node-types-v1',
  // Records which buildings have had parent_building stamped onto their campus
  // nodes, so seedBuildingLinks() runs once per building and a deliberate
  // unlink by the admin is not undone on the next load.
  buildingSeed:    'su-camp-nav-building-seed-v1'
};

// ── Floor plan drawing size ───────────────────────────────────────────────────
// Floor node coordinates are stored in the floor plan SVG's own user space so
// they stay correct on any screen size. Used when a plan does not record its own
// viewBox dimensions; every plan currently in maps/ is 1024 x 768.
const FLOOR_VIEW_W_DEFAULT = 1024;
const FLOOR_VIEW_H_DEFAULT = 768;

// ── Node preference bounds ────────────────────────────────────────────────────
const PREFERENCE_MIN = 0.1;
const PREFERENCE_MAX = 6;

// ── Edge preference bounds and tuning steps ───────────────────────────────────
const EDGE_PREFERENCE_MIN     = 0.1;
const EDGE_PREFERENCE_MAX     = 9;
const EDGE_PREFERENCE_DEFAULT = 1;
const EDGE_PREFERENCE_STEP    = 0.08;   // step used by the locked-route optimizer
const EDGE_ALTERNATE_STEP     = 0.05;   // step used when nudging competing edges

// ── Route optimizer limits ────────────────────────────────────────────────────
const ROUTE_TUNE_MAX_STEPS    = 2200;   // hard iteration cap for optimizeLockedRouteConstraints
const ROUTE_SCORE_EPSILON     = 0.0001; // floating-point tolerance for score comparisons
// POT-03 FIX: wall-clock budget so the optimizer can't freeze the UI as node
// count grows with floor-wise expansion. 300 ms exits early and reports timedOut.
const ROUTE_TUNE_TIME_BUDGET_MS = 300;

// A failed route explains what to fix, which takes longer to read than the
// 2.6 s a normal popup gets.
const ROUTE_FAILURE_POPUP_MS = 6000;

// ── Walk-time calibration ─────────────────────────────────────────────────────
// To calibrate: walk a known path on campus, record both real meters and map
// units (read from X/Y coords), then set METERS_PER_MAP_UNIT = real_m / map_units.
// Example: 120 real meters = 85 map units → 120/85 ≈ 1.41
const METERS_PER_MAP_UNIT = 1.41;   // UPDATE after on-site measurement
const WALK_SPEED_MPS      = 1.4;    // average walking speed ~5 km/h

// ── Phase B: floor routing cost constants (Option B — fixed costs, no calibration) ──
const FLOOR_TRAVEL_SECONDS_DEFAULT     = 10;   // ~10 s per floor corridor segment
const FLOOR_TRANSITION_SECONDS_DEFAULT = 30;   // ~30 s per stairwell/elevator entry

// ── Campus entry links ────────────────────────────────────────────────────────
// A floor node may connect straight to ANY campus node — a door, a gate, a
// lobby entrance — instead of only to a stairwell/elevator via stairwell_node.
// Modelling a doorway as a "stairwell serving GF" was the previous workaround
// and put a lie in the data.
//
// Kept separate from FLOOR_TRANSITION_SECONDS_DEFAULT because the two are
// different acts: 30 s is a flight of stairs, ~15 s is walking through a door.
const FLOOR_ENTRY_SECONDS_DEFAULT = 15;

// ── Cross-floor edges ─────────────────────────────────────────────────────────
// Two floor nodes in the same building may connect directly across floors — an
// open staircase or ramp drawn on both plans. Costs more than a corridor step
// (FLOOR_TRAVEL_SECONDS_DEFAULT) because it is a floor change; the per-edge
// travel_seconds override applies here exactly as it does to a flat edge.
// Cross-building floor edges stay blocked: nothing renders them, and a skybridge
// is better modelled as two entries off one campus node.
const FLOOR_CROSS_FLOOR_SECONDS_DEFAULT = 30;

// ── Phase A-coord: floor edge cost constants (Option C — per-edge override) ──
// FLOOR_EDGE_COST_MIN/MAX: valid range for manual travel_seconds overrides.
// FLOOR_NODE_HIT_RADIUS: px radius for selecting a floor node in the overlay.
const FLOOR_EDGE_COST_MIN    = 1;     // minimum travel seconds per floor edge
const FLOOR_EDGE_COST_MAX    = 999;   // maximum travel seconds per floor edge
const FLOOR_NODE_HIT_RADIUS  = 12;    // px — used for drag detection and click hit-test

// ── Node type registry (shipped defaults) ─────────────────────────────────────
// A node type is more than a colour. It also carries the default routing
// preference for new nodes of that type and two behaviour flags the rest of the
// app branches on, so every consumer can read one object instead of repeating
// a list of type strings.
//
// This is the shipped default and is never mutated at runtime. The admin's Node
// Types panel writes NODE_TYPE_OVERRIDES, and effectiveNodeTypes() in state.js
// layers them on top to produce NODE_TYPES — the live registry everything reads
// through nodeTypeSpec() / typeColor() / isConnectorType().
//
//   label            display name (legend, admin lists, dropdowns)
//   color            marker colour on the campus map and floor plans
//   preference       defaultPreference() for a new node of this type
//   connector        wiring, not a destination: hidden in Graph view, kept out
//                    of the From/To route selects and the graph-view search list
//   floorTransition  bridges two floors — exposes floor_from / floor_to in the
//                    Node Editor and draws as a diamond. Implies connector.
//   legend           show a swatch in the map legend
//   locked           routing and the floor overlay branch on this id, so colour,
//                    label and preference stay editable but the type cannot be
//                    deleted and its two behaviour flags are fixed
const NODE_TYPE_DEFAULTS = {
  academic:     { label: 'Academic',  color: '#8e44ad', preference: 1,    legend: true },
  hostel:       { label: 'Hostel',    color: '#f39c12', preference: 0.95, legend: true },
  sports:       { label: 'Sports',    color: '#27ae60', preference: 0.9,  legend: true },
  food:         { label: 'Food',      color: '#ff7a3d', preference: 0.88, legend: true },
  gate:         { label: 'Gate',      color: '#4fc3f7', preference: 0.85, legend: true },
  parking:      { label: 'Parking',   color: '#9aa6ad', preference: 0.8  },
  garden:       { label: 'Garden',    color: '#16a085', preference: 0.8  },
  club:         { label: 'Club',      color: '#d96dff', preference: 0.8  },
  stage:        { label: 'Stage',     color: '#e74c3c', preference: 0.8  },
  intermediate: { label: 'Path node', color: '#607d8b', preference: 0.65,
                  legend: true, connector: true, locked: true },
  // POT-01: Floor-transition node types for RE-map style floor-wise navigation.
  // stairwell — foot-traffic staircase between floors (slower, always accessible).
  // elevator  — lift between floors (faster, may be inaccessible when out of service).
  stairwell:    { label: 'Stairwell', color: '#e0c040', preference: 0.7,
                  legend: true, connector: true, floorTransition: true, locked: true },
  elevator:     { label: 'Elevator',  color: '#40c8e0', preference: 0.6,
                  legend: true, connector: true, floorTransition: true, locked: true }
};

// Retired type strings that map onto a current one. normalizeType() resolves an
// alias before the validity check, so it never reaches storage or a dropdown.
// 'path' predates the intermediate/connector split and still appears in old
// exports and hand-edited XLSX sheets.
const NODE_TYPE_ALIASES = {
  path: 'intermediate'
};

// Used when a type spec is missing a field — a custom type saved by an older
// build, or a colour string that failed validation.
const NODE_TYPE_PREFERENCE_FALLBACK = 0.8;
const NODE_TYPE_COLOR_FALLBACK      = '#607d8b';
const NODE_TYPE_ID_MAX              = 24;   // chars, custom type ids
const NODE_TYPE_LABEL_MAX           = 32;   // chars, display labels

// ── Route floor tour (Phase C sequencing) ─────────────────────────────────────
// A route that ends inside a building used to slam the floor overlay open the
// instant it was found, hiding the campus leg the person still has to walk and
// showing only the first floor of several. The tour holds on the campus map
// first, then presents each floor the route passes through, in path order.
//
// Any interaction — tapping a step, Back, Close, clearing the route — cancels
// it and hands control back; it is a preview, not a wizard.
const ROUTE_TOUR_CAMPUS_MS = 2600;   // dwell on the campus map before floor one
const ROUTE_TOUR_FLOOR_MS  = 3600;   // dwell per floor before advancing

// ── Search result cap ─────────────────────────────────────────────────────────
// BUG-02 FIX: single source of truth — was previously two inconsistent slice caps.
const MAX_SEARCH_RESULTS = 80;

// ── Render / interaction timing ───────────────────────────────────────────────
const LABEL_NEAR_RADIUS = 40;   // px — labels within this radius of cursor are hidden
const ZOOM_IDLE_MS      = 140;  // ms — coords-bar hide delay after zoom stops
const HOVER_IDLE_MS     = 25;   // ms — hover-reveal debounce

// DEFAULT_GROUPS: replaced by building-entry nodes (parent_building field).
const DEFAULT_GROUPS = [];
