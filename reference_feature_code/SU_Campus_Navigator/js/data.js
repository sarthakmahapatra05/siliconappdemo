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
Info Cell Entrance			Basement, ECE Building 1, EIB, New Inter	academic	0.6	1
Account section			BIA	academic	1	1
ECE Building 1			Basement, ECE Building 2, EIB, Info Cell Entrance, New Inter	academic	2.5	1
ECE Building 2			ECE Building 1, EIF 3, Field Entrance 3	academic	1.5	1
Book Issue			BIA	academic	1	1
CSE Building 1			Final I	academic	1	1
Library			EIL, Final I, SIL	academic	2	1
CSE Building 2			EIL 2, Veg Canteen, VIE	academic	1	1
Veg Canteen			CSE Building 2, VIE	food	0.75	1
Cafeteria			CIS 1, CIS 3, CIS 4, Girls' Hostel, SIG	food	1.5	1
Girls' Hostel			Cafeteria, CIS 3, CIS 4, SIG	hostel	1.5	1
Skylab			EIL, EIS, SIC, SIL	garden	0.95	1
Campus Store(ABD)			AIC	food	0.9	1
Creative Club			AIC, SIG, South Lawn	club	0.4	1
Boys' H1			BHIG 2	hostel	0.8	1
Basement			ECE Building 1, EIB, Info Cell Entrance, New Inter	academic	0.01	1
Guest House			BHIG 2, GIE 1, GIE 2	hostel	0.75	1
Non-Veg Canteen			GIE 1, NIF	food	2	1
Field entrance 1			DIG, FIB 2, NIF	gate	0.5	0
4th Year Dining Hall			DIG	food	0.4	1
GYM			BHIG, DIG	sports	1	1
Boys' H2			BIBH 1	hostel	0.3	1
Bus Stand			BIBH 2	gate	0.9	1
Boys' H3			BIBH 3	hostel	0.9	1
Field entrance 2			Badminton, BIF, EIF, EIF 2, FIN 3, Volleyball	gate	0.3	1
Field Entrance 3			Amphitheatre, ECE Building 2, EIF 2, EIF 3, FIN 1, FIN 3, North Lawn	gate	0.3	1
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
EIB			Basement, ECE Building 1, Final I, Info Cell Entrance, New Inter, SIB	intermediate	4	1
BIA			Account section, Book Issue, Final I	intermediate	1	1
SIL			Final I, Library, Skylab	intermediate	2	1
SIC			CIS 1, CIS 2, CIS 4, Skylab	intermediate	0.7	1
CIS 1			Cafeteria, CIS 4, EIL 2, SIC, VIE	intermediate	1.51	1
CIS 2			CIS 4, EIS 2, SIC	intermediate	2	1
CIS 3			Cafeteria, CIS 4, Girls' Hostel, SIE, SIG, South Lawn	intermediate	3	1
CIS 4			Cafeteria, CIS 1, CIS 2, CIS 3, Girls' Hostel, SIC, SIG	intermediate	2.51	1
SIG			AIC, Cafeteria, CIS 3, CIS 4, Creative Club, Girls' Hostel, South Lawn	intermediate	1.5	1
AIC			Campus Store(ABD), Creative Club, SIG	intermediate	1	1
VIE			CIS 1, CSE Building 2, EIL 2, Veg Canteen	intermediate	2.5	1
EIL			EIL 2, Library, Skylab	intermediate	2	1
NIF			DIG, Field entrance 1, GIE 1, Non-Veg Canteen	intermediate	2	1
Final I			BIA, CSE Building 1, EIB, Library, SIB, SIL	intermediate	4	1
New Inter			Basement, ECE Building 1, EIB, EIG 1, Info Cell Entrance	intermediate	6	1
EIF 2			EIF, EIF 3, Field entrance 2, Field Entrance 3	intermediate	2.5	1
FIB 2			Basketball 1, Basketball 2, FIB, Field entrance 1, GIB, SUNDECK 2	intermediate	0.7	1
NIF 2			Field Entrance 4, FIG 1, FIN 1, Football Field, North Lawn	intermediate	1	1
EIS 2			CIS 2, EEE Building, EIS, SIB	intermediate	2.5	1
EIF 3			ECE Building 2, EIF 2, EIG 3, Field Entrance 3	intermediate	2.5	1
FIF 2			Field Entrance 4, FIF, FIN 2	intermediate	2	1
EIL 2			CIS 1, CSE Building 2, EIL, VIE	intermediate	2.5	1`;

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
  resumeNav:       'su-camp-nav-resume-nav-v1'
};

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

// ── Walk-time calibration ─────────────────────────────────────────────────────
// To calibrate: walk a known path on campus, record both real meters and map
// units (read from X/Y coords), then set METERS_PER_MAP_UNIT = real_m / map_units.
// Example: 120 real meters = 85 map units → 120/85 ≈ 1.41
const METERS_PER_MAP_UNIT = 1.41;   // UPDATE after on-site measurement
const WALK_SPEED_MPS      = 1.4;    // average walking speed ~5 km/h

// ── Phase B: floor routing cost constants (Option B — fixed costs, no calibration) ──
const FLOOR_TRAVEL_SECONDS_DEFAULT     = 10;   // ~10 s per floor corridor segment
const FLOOR_TRANSITION_SECONDS_DEFAULT = 30;   // ~30 s per stairwell/elevator entry

// ── Phase A-coord: floor edge cost constants (Option C — per-edge override) ──
// FLOOR_EDGE_COST_MIN/MAX: valid range for manual travel_seconds overrides.
// FLOOR_NODE_HIT_RADIUS: px radius for selecting a floor node in the overlay.
const FLOOR_EDGE_COST_MIN    = 1;     // minimum travel seconds per floor edge
const FLOOR_EDGE_COST_MAX    = 999;   // maximum travel seconds per floor edge
const FLOOR_NODE_HIT_RADIUS  = 12;    // px — used for drag detection and click hit-test

// ── Node type → display colour ────────────────────────────────────────────────
// VALID_TYPES (below) is derived from this object's keys — add a type here first,
// then it automatically becomes valid everywhere normalizeType() is called.
const TYPE_COLORS = {
  academic:     '#8e44ad',
  hostel:       '#f39c12',
  sports:       '#27ae60',
  food:         '#ff7a3d',
  gate:         '#4fc3f7',
  parking:      '#9aa6ad',
  garden:       '#16a085',
  club:         '#d96dff',
  stage:        '#e74c3c',
  intermediate: '#607d8b',
  path:         '#607d8b',  // legacy alias — maps to intermediate in normalizeType()
  // POT-01: Floor-transition node types for RE-map style floor-wise navigation.
  // stairwell — foot-traffic staircase between floors (slower, always accessible).
  // elevator  — lift between floors (faster, may be inaccessible when out of service).
  stairwell:    '#e0c040',
  elevator:     '#40c8e0'
};

// ── Canonical set of valid node types ────────────────────────────────────────
// Derived from TYPE_COLORS so it never drifts out of sync.
// normalizeType() in state.js warns on any string not in this set.
const VALID_TYPES = new Set(Object.keys(TYPE_COLORS));

// ── Search result cap ─────────────────────────────────────────────────────────
// BUG-02 FIX: single source of truth — was previously two inconsistent slice caps.
const MAX_SEARCH_RESULTS = 80;

// ── Render / interaction timing ───────────────────────────────────────────────
const LABEL_NEAR_RADIUS = 40;   // px — labels within this radius of cursor are hidden
const ZOOM_IDLE_MS      = 140;  // ms — coords-bar hide delay after zoom stops
const HOVER_IDLE_MS     = 25;   // ms — hover-reveal debounce

// DEFAULT_GROUPS: replaced by building-entry nodes (parent_building field).
const DEFAULT_GROUPS = [];
