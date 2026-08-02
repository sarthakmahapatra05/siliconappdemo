// ─────────────────────────────────────────────────────────────────────────────
// state.js — Persistence, data normalisation, import/export
//
// Dependencies : data.js (constants), engine.js (graph helpers, clamp, edgeKey…)
// Consumed by  : render.js, admin.js, route.js, events.js
//
// RULES FOR THIS FILE:
//   • localStorage reads/writes live here and nowhere else
//   • May touch DOM only for: UI scale selector, storage gauge, toast/download
//   • No SVG rendering, no route calculation, no map drawing
//   • Functions that call renderAll/clearRoute/fitMap/showToast are allowed —
//     those are defined later but hoisted as function declarations
// ─────────────────────────────────────────────────────────────────────────────


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 1 — Primitive parsing helpers
// ══════════════════════════════════════════════════════════════════════════════

function parseBoolean(value) {
  if (typeof value === 'boolean') return value;
  const s = String(value ?? '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'y'].includes(s)) return true;
  if (['0', 'false', 'no', 'n'].includes(s)) return false;
  return true; // unknown → accessible by default
}

function parseStrictBoolean(value) {
  if (typeof value === 'boolean') return value;
  const s = String(value ?? '').trim().toLowerCase();
  return ['1', 'true', 'yes', 'y'].includes(s);
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 2 — UI scale
// ══════════════════════════════════════════════════════════════════════════════

function normalizeUiScale(value) {
  const presets = [1, 1.5, 2, 2.5];
  const num = Number(value);
  if (!Number.isFinite(num)) return 1;
  return presets.reduce((best, current) =>
    Math.abs(current - num) < Math.abs(best - num) ? current : best
  , presets[0]);
}

function applyUiScale(next, opts = {}) {
  const { persist = true, refit = true } = opts;
  uiScale = normalizeUiScale(next);
  document.documentElement.style.setProperty('--ui-scale', String(uiScale));
  if (el.uiScaleSelect) el.uiScaleSelect.value = String(uiScale);
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEYS.uiScale, String(uiScale));
    } catch (_) {
      // ignore storage write failures for visual preferences
    }
  }
  if (refit) fitMap();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 3 — Node type registry, type and preference normalisation
// ══════════════════════════════════════════════════════════════════════════════

// ── Node type registry ────────────────────────────────────────────────────────
// NODE_TYPES is derived state: NODE_TYPE_DEFAULTS from data.js with the admin's
// NODE_TYPE_OVERRIDES layered on top. Nothing reads a type's colour or
// behaviour directly — everything goes through the accessors below, so adding a
// type in the admin panel reaches the map, the legend, every dropdown and the
// route planner without another list to keep in sync.
//
// An override entry is a partial spec merged over the built-in one, or
// { deleted: true } to remove a built-in outright.
function effectiveNodeTypes() {
  const out = {};
  Object.keys(NODE_TYPE_DEFAULTS).forEach(id => {
    out[id] = normalizeNodeTypeSpec(id, NODE_TYPE_DEFAULTS[id]);
  });
  Object.entries(NODE_TYPE_OVERRIDES || {}).forEach(([rawId, override]) => {
    const id = String(rawId || '').trim().toLowerCase();
    if (!id || !override || typeof override !== 'object') return;
    const base = NODE_TYPE_DEFAULTS[id];
    if (override.deleted === true) {
      // Locked built-ins are structural — routing and the floor overlay branch
      // on their ids — so a tombstone against one is ignored rather than
      // leaving the app without an 'intermediate' to fall back to.
      if (!base || base.locked !== true) delete out[id];
      return;
    }
    out[id] = normalizeNodeTypeSpec(id, { ...(base || {}), ...override });
  });
  return out;
}

// Coerces a stored or hand-edited spec into a complete, safe one. Every field
// is validated: a bad colour reaching an SVG fill= would break the marker, and
// a NaN preference would poison every route cost through that node.
function normalizeNodeTypeSpec(id, spec) {
  const base   = NODE_TYPE_DEFAULTS[id];
  const source = spec || {};
  const pref   = Number(source.preference);
  const out = {
    label: String(source.label || id).trim().slice(0, NODE_TYPE_LABEL_MAX) || id,
    color: /^#[0-9a-f]{6}$/i.test(String(source.color || ''))
      ? String(source.color).toLowerCase()
      : (base?.color || NODE_TYPE_COLOR_FALLBACK),
    preference: Number.isFinite(pref)
      ? clamp(pref, PREFERENCE_MIN, PREFERENCE_MAX)
      : (base?.preference ?? NODE_TYPE_PREFERENCE_FALLBACK),
    legend:          source.legend          === true,
    connector:       source.connector       === true,
    floorTransition: source.floorTransition === true,
    builtin:         !!base,
    locked:          base?.locked === true
  };
  // A locked built-in may be restyled, not rewired.
  if (out.locked) {
    out.connector       = base.connector       === true;
    out.floorTransition = base.floorTransition === true;
  }
  // A stair or lift is wiring by definition — never offer it as a destination.
  if (out.floorTransition) out.connector = true;
  return out;
}

// Rebuilds NODE_TYPES and the VALID_TYPES set normalizeType() checks against.
// Called on load and after every type edit.
function rebuildNodeTypes() {
  NODE_TYPES  = effectiveNodeTypes();
  VALID_TYPES = new Set(Object.keys(NODE_TYPES));
}

// Falls back to NODE_TYPE_DEFAULTS so the accessors still answer sensibly if
// something renders before loadState() has run.
function nodeTypeSpec(type) {
  const id = String(type || '').trim().toLowerCase();
  if (!id) return null;
  if (NODE_TYPES[id]) return NODE_TYPES[id];
  return NODE_TYPE_DEFAULTS[id] ? normalizeNodeTypeSpec(id, NODE_TYPE_DEFAULTS[id]) : null;
}

function nodeTypeIds() {
  const ids = Object.keys(NODE_TYPES);
  return (ids.length ? ids : Object.keys(NODE_TYPE_DEFAULTS)).sort(compareNodeTypeIds);
}

// Destination types first, connectors last, alphabetical within each group —
// the order a dropdown wants, since connectors are the rarer pick.
function compareNodeTypeIds(a, b) {
  const ca = isConnectorType(a) ? 1 : 0;
  const cb = isConnectorType(b) ? 1 : 0;
  return ca !== cb ? ca - cb : a.localeCompare(b);
}

function typeColor(type) { return nodeTypeSpec(type)?.color || NODE_TYPE_COLOR_FALLBACK; }
function typeLabel(type) { return nodeTypeSpec(type)?.label || String(type || ''); }

// Connector = wiring, not a place anyone navigates to.
function isConnectorType(type) { return nodeTypeSpec(type)?.connector === true; }

// Floor transition = bridges two floors (stairwell, elevator, or a custom type
// flagged as one). Gates the floor_from / floor_to fields and diamond markers.
function isFloorTransitionType(type) { return nodeTypeSpec(type)?.floorTransition === true; }

// How many campus and floor nodes currently carry this type. The Node Types
// panel shows it before a delete, since deleting a type in use forces every one
// of those nodes onto a replacement.
function nodeTypeUsage(type) {
  const id = String(type || '').trim().toLowerCase();
  return {
    campus: NODES.filter(n => n.type === id).length,
    floor:  FLOOR_NODES.filter(n => n.type === id).length
  };
}

// LOGIC-04 FIX: warns on unknown type strings (e.g. XLSX import typos like "acadmic")
// instead of silently demoting them to intermediate, which hides nodes from the route planner.
function normalizeType(type) {
  const raw = String(type || '').trim().toLowerCase();
  if (!raw) return 'intermediate';
  // Safety net for any caller that runs before loadState() seeds the registry —
  // without it every type would fail the check below and demote to intermediate.
  if (!VALID_TYPES.size) rebuildNodeTypes();
  const clean = NODE_TYPE_ALIASES[raw] || raw;
  if (!VALID_TYPES.has(clean)) {
    console.warn(
      `[SU Nav] Unknown node type "${clean}" — defaulting to intermediate. ` +
      `Valid types: ${Array.from(VALID_TYPES).join(', ')}`
    );
    return 'intermediate';
  }
  return clean;
}

function defaultPreference(type) {
  return nodeTypeSpec(type)?.preference ?? NODE_TYPE_PREFERENCE_FALLBACK;
}

function normalizeNodePreference(node) {
  if (!node) return;
  if (!Number.isFinite(Number(node.preference))) {
    node.preference = defaultPreference(node.type);
  }
  node.preference = clamp(Number(node.preference), PREFERENCE_MIN, PREFERENCE_MAX);
  if (node.preference_locked === true) {
    const floor = Number(node.preference_floor);
    node.preference_floor = Number.isFinite(floor)
      ? clamp(floor, PREFERENCE_MIN, PREFERENCE_MAX)
      : node.preference;
    node.preference = Math.max(node.preference, node.preference_floor);
  } else {
    delete node.preference_floor;
  }
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 4 — TSV parser (seed data and XLSX import)
// ══════════════════════════════════════════════════════════════════════════════

function parseTsv(tsv) {
  const rows = tsv.trim().split(/\r?\n/).map(row => row.split('\t'));
  const header = rows.shift().map(v => v.trim().toLowerCase());
  if (!header.some(h => /node/.test(h))) {
    console.warn('TSV appears to be missing a Node header');
    return { nodes: [], edges: [] };
  }
  const idx = (...names) =>
    names.map(name => header.indexOf(name.toLowerCase())).find(i => i >= 0) ?? -1;
  const outNodes = [];
  const edgeSet  = new Set();

  // A repeated name is not two nodes: rebuildNodeMap() keys by id, so the last
  // row would win the map and every earlier one would linger in NODES as a
  // ghost — counted in the stats bar, never routable, with its edges silently
  // attached to whichever object won. Keep the first, same convention as the
  // RAW_EDGES dedupe in loadState(), which also makes re-importing a sheet that
  // was accidentally concatenated with itself a no-op.
  const seenIds    = new Set();
  const duplicates = [];

  rows.forEach(row => {
    const id = String(row[idx('Node', 'Node/Intermediate')] || '').trim();
    if (!id) return;
    if (seenIds.has(id)) {
      duplicates.push(id);
      console.warn(`[SU Nav] Duplicate node "${id}" — keeping the first row, ignoring this one.`);
      return;
    }
    seenIds.add(id);
    // An empty cell means "not placed yet", but Number('') is 0 — finite — so
    // reading it straight through marked every coordinate-less row as placed at
    // the origin. DEFAULT_TSV ships no coordinates at all, so a fresh install
    // stacked all 94 nodes in the top-left corner and reported 0 unplaced.
    // Blank is normalised to NaN so the `placed` test below fails, as intended.
    const rawX = String(row[idx('X')] ?? '').trim();
    const rawY = String(row[idx('Y')] ?? '').trim();
    const x = rawX === '' ? NaN : Number(rawX);
    const y = rawY === '' ? NaN : Number(rawY);
    // FIX BUG-04: parse preference defensively — guard NaN before assignment
    const rawPref         = Number(row[idx('preference')]);
    const nodeType        = normalizeType(row[idx('type')]);
    const prefLockedIdx   = idx('preference_locked', 'locked');
    const prefFloorIdx    = idx('preference_floor', 'preference_min');
    const preferenceLocked = prefLockedIdx >= 0 ? parseStrictBoolean(row[prefLockedIdx]) : false;
    const rawPrefFloor    = prefFloorIdx >= 0 ? Number(row[prefFloorIdx]) : NaN;

    const node = {
      id,
      type:             nodeType,
      preference:       Number.isFinite(rawPref) ? rawPref : defaultPreference(nodeType),
      preference_locked: preferenceLocked,
      is_accessible:    parseBoolean(row[idx('is_accessible')]),
      placed:           Number.isFinite(x) && Number.isFinite(y)
    };

    if (preferenceLocked) {
      node.preference_floor = Number.isFinite(rawPrefFloor) ? rawPrefFloor : node.preference;
      node.preference = Math.max(node.preference, node.preference_floor);
    }
    if (node.placed) {
      node.x = clamp(x, 0, 800);
      node.y = clamp(y, 0, 600);
    }
    // POT-01: import floor-transition metadata columns for stairwell/elevator types
    if (isFloorTransitionType(nodeType)) {
      const floorFromIdx = idx('floor_from', 'from_floor');
      const floorToIdx   = idx('floor_to',   'to_floor');
      const buildingIdx  = idx('parent_building', 'building');
      if (floorFromIdx >= 0) node.floor_from      = String(row[floorFromIdx] || '').trim().toUpperCase();
      if (floorToIdx   >= 0) node.floor_to        = String(row[floorToIdx]   || '').trim().toUpperCase();
      if (buildingIdx  >= 0) node.parent_building = String(row[buildingIdx]  || '').trim();
    }
    outNodes.push(node);

    const to = String(row[idx('To')] || '').trim();
    to.split(',').map(s => s.trim()).filter(Boolean).forEach(target => {
      const key = edgeKey(id, target);
      if (key) edgeSet.add(key);
    });
  });

  return {
    nodes: outNodes,
    edges: Array.from(edgeSet).map(key => key.split('||')),
    duplicates
  };
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 5 — Node serialisation helpers
// ══════════════════════════════════════════════════════════════════════════════

// Strips runtime-only properties before writing to localStorage / JSON export.
// Only persists fields that need to survive a reload.
function stripNodeRuntime(n) {
  const out = {
    id:           n.id,
    type:         n.type,
    preference:   n.preference,
    is_accessible: n.is_accessible !== false
  };
  if (n.preference_locked === true) {
    out.preference_locked = true;
    out.preference_floor  = Number(Number(n.preference_floor || n.preference).toFixed(2));
  }
  if (hasPosition(n)) {
    out.x      = Number(n.x);
    out.y      = Number(n.y);
    out.placed = true;
  } else {
    out.placed = false;
  }
  // Structure Groups (Option B): parent_building persisted for all node types
  if (n.parent_building)  out.parent_building  = String(n.parent_building).trim();
  // floor_from / floor_to only for stairwell / elevator
  if (n.floor_from)       out.floor_from       = String(n.floor_from).trim().toUpperCase();
  if (n.floor_to)         out.floor_to         = String(n.floor_to).trim().toUpperCase();
  return out;
}

// Mutates node.x/y/placed — used by both admin saveNode and map drag-drop
function placeNodeAt(node, x, y) {
  node.x      = Math.max(0, Math.min(800, x));
  node.y      = Math.max(0, Math.min(600, y));
  node.placed = true;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 6 — Load state (localStorage + DEFAULT_TSV fallback)
// ══════════════════════════════════════════════════════════════════════════════

// ── Building registry → floor assets ──────────────────────────────────────────
// The effective registry: shipped BUILDINGS with the admin's saved overrides
// layered on top. A building present in the overrides replaces its default
// entry wholesale, so removing a floor there actually removes it.
function effectiveBuildingRegistry() {
  return { ...BUILDINGS, ...FLOOR_REGISTRY_OVERRIDES };
}

// Rebuilds FLOOR_SVGS from the effective registry. FLOOR_SVGS is derived state
// — every load and every registry edit regenerates it, so it is never the
// authority for anything and is safe to overwrite.
//
// Recording view_w / view_h per floor is what lets a two-wing North Block floor
// work at all: floorViewSize() reads them instead of assuming 1024 x 768, and
// the whole floor coordinate chain (floorFitMetrics, floorClientToSvg,
// floorMarkerScale) follows from that one pair of numbers.
function seedFloorAssets() {
  const registry = effectiveBuildingRegistry();
  const next     = {};

  Object.entries(registry).forEach(([building, spec]) => {
    if (!spec || !Array.isArray(spec.floors)) return;
    const floors = {};
    spec.floors.forEach((floor, order) => {
      if (!floor || !floor.id) return;
      // Each wing is scaled so its measured content box fills FLOOR_WING_H, then
      // laid left to right. Normalising on height is what puts every wing's top
      // and bottom border on the same line; keeping each wing's aspect ratio is
      // what stops the drawings being stretched to get there, so wings come out
      // different widths. See FLOOR_PLAN_CONTENT_BOXES in data.js.
      let cursor = 0;
      const wings = (Array.isArray(floor.wings) ? floor.wings : [])
        .filter(w => w && w.path)
        .map((w, i) => {
          const path = String(w.path);
          const box  = FLOOR_PLAN_CONTENT_BOXES[path] || [0, 0, FLOOR_WING_W, FLOOR_WING_H];
          const [bx, by, bw, bh] = box;
          // Guard a malformed entry rather than emitting Infinity into a viewBox.
          const scale = bh > 0 ? FLOOR_WING_H / bh : 1;
          const width = Math.max(1, Math.round(bw * scale));
          const wing  = {
            name: String(w.name || `Wing ${i + 1}`),
            path,
            dx: cursor,
            w: width,
            h: FLOOR_WING_H,
            // The slice of the wing's own sheet that gets mapped onto that slot.
            box: [bx, by, bw, bh]
          };
          cursor += width + FLOOR_WING_GAP;
          return wing;
        });
      if (!wings.length) return;
      floors[String(floor.id)] = {
        order,
        wings,
        // Kept for the single-wing consumers that predate wings[]
        path:     wings[0].path,
        fileName: wings[0].path.split('/').pop(),
        // cursor overshoots by one trailing gap once the last wing is placed.
        view_w:   Math.max(1, cursor - FLOOR_WING_GAP),
        view_h:   FLOOR_WING_H
      };
    });
    if (Object.keys(floors).length) next[building] = floors;
  });

  FLOOR_SVGS = next;
}

// Stamps parent_building onto each building's campus nodes so tapping one opens
// the floor overlay. Runs once per building, tracked in localStorage: without
// that guard an admin who deliberately unlinks a node would find it re-linked
// on the next load. Seeding here rather than in DEFAULT_TSV means it also
// reaches installs whose nodes already came from localStorage.
function seedBuildingLinks() {
  let seeded;
  try {
    seeded = JSON.parse(localStorage.getItem(STORAGE_KEYS.buildingSeed) || '[]');
  } catch (_) {
    seeded = [];
  }
  if (!Array.isArray(seeded)) seeded = [];

  const done     = new Set(seeded);
  const registry = effectiveBuildingRegistry();
  let changed    = false;

  Object.entries(registry).forEach(([building, spec]) => {
    if (done.has(building) || !spec || !Array.isArray(spec.nodes)) return;
    spec.nodes.forEach(id => {
      const node = nodeMap[id];
      if (node && !node.parent_building) {
        node.parent_building = building;
        changed = true;
      }
    });
    done.add(building);
    changed = true;
  });

  if (!changed) return;
  try {
    localStorage.setItem(STORAGE_KEYS.buildingSeed, JSON.stringify([...done]));
  } catch (_) { /* storage unavailable — links still applied in memory */ }
}

// One-way migration of the retired stairwell link.
//
// stairwell_node pointed a floor node at a campus stairwell/elevator. That is
// now two better-scoped features: Campus link (entry_node) reaches ANY campus
// node, and a cross-floor edge joins two floors directly — so the old field was
// a special case of the first with a fixed cost and an extra floor test.
//
// Values are carried into entry_node at the transition cost they used to imply,
// so a route that worked before still works. Runs on every load, including
// after an XLSX or JSON import that still carries the old column.
function migrateStairwellLinks() {
  let moved = 0;
  FLOOR_NODES.forEach(n => {
    const old = n.stairwell_node;
    delete n.stairwell_node;
    if (!old) return;
    // An explicit campus link already set wins — it is the newer intent.
    if (!n.entry_node) {
      n.entry_node    = old;
      n.entry_seconds = FLOOR_TRANSITION_SECONDS_DEFAULT;
      moved++;
    }
  });
  if (moved) {
    console.warn(`[SU Nav] Migrated ${moved} stairwell link(s) to campus links at ` +
                 `${FLOOR_TRANSITION_SECONDS_DEFAULT}s. The Stairwell field has been retired.`);
  }
  return moved;
}

function loadState() {
  // Node types load first and on their own: parseTsv() below calls
  // normalizeType(), which would demote every node to intermediate if the
  // registry were still empty — and a custom type would be lost on first load.
  try {
    const savedTypes = JSON.parse(localStorage.getItem(STORAGE_KEYS.nodeTypes) || 'null');
    if (savedTypes && typeof savedTypes === 'object') NODE_TYPE_OVERRIDES = savedTypes;
  } catch (_) {
    NODE_TYPE_OVERRIDES = {};
  }
  rebuildNodeTypes();

  // Seed from DEFAULT_TSV first; localStorage overwrites below if data exists
  const parsed = parseTsv(DEFAULT_TSV);
  NODES           = parsed.nodes;
  RAW_EDGES       = parsed.edges;
  STRUCTURE_GROUPS = [];

  // Floor graphs ship empty — they are authored in the Floor Plan Editor, not
  // seeded. Anything saved there is loaded below.
  FLOOR_NODES = [];
  FLOOR_EDGES = [];

  try {
    const savedNodes        = JSON.parse(localStorage.getItem(STORAGE_KEYS.nodes)        || 'null');
    const savedEdges        = JSON.parse(localStorage.getItem(STORAGE_KEYS.edges)        || 'null');
    const savedShapes       = JSON.parse(localStorage.getItem(STORAGE_KEYS.shapes)       || 'null');
    const savedEdgePrefs    = JSON.parse(localStorage.getItem(STORAGE_KEYS.edgePrefs)    || 'null');
    const savedLockedRoutes = JSON.parse(localStorage.getItem(STORAGE_KEYS.lockedRoutes) || 'null');
    const savedFloors       = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.floors) ||
      localStorage.getItem(STORAGE_KEYS.legacyFloors) ||
      'null'
    );
    const savedUiScale = localStorage.getItem(STORAGE_KEYS.uiScale);
    const savedFloorNodes   = JSON.parse(localStorage.getItem(STORAGE_KEYS.floorNodes)  || 'null');
    const savedFloorEdges   = JSON.parse(localStorage.getItem(STORAGE_KEYS.floorEdges)  || 'null');
    const savedFloorPerms   = JSON.parse(localStorage.getItem(STORAGE_KEYS.floorPerms)  || 'null');
    const savedFloorECosts  = JSON.parse(localStorage.getItem(STORAGE_KEYS.floorEdgeCosts)  || 'null');
    const savedFloorEShapes = JSON.parse(localStorage.getItem(STORAGE_KEYS.floorEdgeShapes) || 'null');
    const savedFloorReg     = JSON.parse(localStorage.getItem(STORAGE_KEYS.floorRegistry)   || 'null');

    if (Array.isArray(savedNodes)        && savedNodes.length)   NODES                    = savedNodes;
    if (Array.isArray(savedEdges)        && savedEdges.length)   RAW_EDGES                = savedEdges;
    if (savedShapes       && typeof savedShapes       === 'object') EDGE_SHAPES           = savedShapes;
    if (savedEdgePrefs    && typeof savedEdgePrefs    === 'object') EDGE_PREFERENCES      = savedEdgePrefs;
    if (Array.isArray(savedLockedRoutes))                           LOCKED_ROUTE_CONSTRAINTS = savedLockedRoutes;
    // savedFloors is legacy only. FLOOR_SVGS is now derived from the registry
    // by seedFloorAssets() below, so the stored copy is deliberately ignored.
    void savedFloors;
    if (savedFloorReg && typeof savedFloorReg === 'object') FLOOR_REGISTRY_OVERRIDES = savedFloorReg;
    if (Array.isArray(savedFloorNodes))  FLOOR_NODES = savedFloorNodes;
    if (Array.isArray(savedFloorEdges))  FLOOR_EDGES = savedFloorEdges;
    if (savedFloorPerms && typeof savedFloorPerms === 'object') FLOOR_PERMISSIONS = savedFloorPerms;
    if (savedFloorECosts  && typeof savedFloorECosts  === 'object') FLOOR_EDGE_COSTS        = savedFloorECosts;
    if (savedFloorEShapes && typeof savedFloorEShapes === 'object') FLOOR_EDGE_SHAPES_FLOOR = savedFloorEShapes;
    if (savedUiScale != null) uiScale = normalizeUiScale(savedUiScale);
  } catch (err) {
    showToast('Ignored invalid saved state');
  }

  // Floor assets are rebuilt from the registry, never read back from storage.
  // This also closes POT-04: nothing can smuggle raw SVG text through
  // localStorage into innerHTML any more, because every wing is a path under
  // maps/ that render.js fetches and runs through sanitizeSvg() itself.
  seedFloorAssets();

  // Normalise every loaded node
  NODES.forEach(n => {
    n.type             = normalizeType(n.type);
    n.preference_locked = n.preference_locked === true;
    // FIX BUG-04: explicit NaN guard covers nodes loaded from localStorage (bypasses parseTsv)
    normalizeNodePreference(n);
    n.is_accessible = n.is_accessible !== false;
    n.placed = Number.isFinite(Number(n.x)) && Number.isFinite(Number(n.y)) && n.placed !== false;
    if (n.placed) {
      n.x = clamp(Number(n.x), 0, 800);
      n.y = clamp(Number(n.y), 0, 600);
    } else {
      delete n.x;
      delete n.y;
    }
    // Structure Groups (Option B): parent_building valid for ALL node types.
    // Clean up floor_from / floor_to only from non-transition types.
    if (isFloorTransitionType(n.type)) {
      n.floor_from      = n.floor_from      ? String(n.floor_from).trim().toUpperCase()      : '';
      n.floor_to        = n.floor_to        ? String(n.floor_to).trim().toUpperCase()        : '';
      n.parent_building = n.parent_building ? String(n.parent_building).trim()               : '';
    } else {
      delete n.floor_from;
      delete n.floor_to;
      // Keep parent_building if set — this is the building-entry-node link
      if (n.parent_building) {
        n.parent_building = String(n.parent_building).trim();
        if (!n.parent_building) delete n.parent_building;
      }
    }
  });

  // FIX RISK-04: deduplicate RAW_EDGES at load time to heal swapped-pair duplicates
  // that may have been written by older versions or manual edits
  const edgeSeen = new Set();
  RAW_EDGES = RAW_EDGES.filter(([a, b]) => {
    const key = edgeKey(a, b);
    if (!key || edgeSeen.has(key)) return false;
    edgeSeen.add(key);
    return true;
  });

  invalidateEdgeCache();
  rebuildNodeMap();
  rebuildFloorNodeMap();
  // Before buildUnifiedGraph(): the retired field is no longer wired, so a
  // link left in old data would silently stop routing if not carried over.
  migrateStairwellLinks();
  // Needs nodeMap, so it runs after rebuildNodeMap()
  seedBuildingLinks();
  normalizeEdgePreferences();
  normalizeLockedRouteConstraints();
  syncEdgePreferenceFloorsFromConstraints(false);
  // Phase B: buildUnifiedGraph merges campus + floor nodes into one graph
  buildUnifiedGraph();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 7 — Save state
// ══════════════════════════════════════════════════════════════════════════════

function saveAll() {
  // FIX RISK-01: tiered fallback — if full save hits quota, retry without the
  // registry overrides to avoid a partial-write that desyncs in-memory state
  // from localStorage.
  // FLOOR_SVGS is not stored: it is derived from the registry by
  // seedFloorAssets() on every load, so persisting it would only create a
  // second copy that can drift.
  const serialized = {
    [STORAGE_KEYS.nodes]:        JSON.stringify(NODES.map(stripNodeRuntime)),
    [STORAGE_KEYS.edges]:        JSON.stringify(RAW_EDGES),
    [STORAGE_KEYS.shapes]:       JSON.stringify(EDGE_SHAPES),
    [STORAGE_KEYS.edgePrefs]:    JSON.stringify(EDGE_PREFERENCES),
    [STORAGE_KEYS.lockedRoutes]: JSON.stringify(LOCKED_ROUTE_CONSTRAINTS),
    [STORAGE_KEYS.nodeTypes]:       JSON.stringify(NODE_TYPE_OVERRIDES),
    [STORAGE_KEYS.floorRegistry]:   JSON.stringify(FLOOR_REGISTRY_OVERRIDES),
    [STORAGE_KEYS.floorNodes]:      JSON.stringify(FLOOR_NODES),
    [STORAGE_KEYS.floorEdges]:      JSON.stringify(FLOOR_EDGES),
    [STORAGE_KEYS.floorPerms]:      JSON.stringify(FLOOR_PERMISSIONS),
    [STORAGE_KEYS.floorEdgeCosts]:  JSON.stringify(FLOOR_EDGE_COSTS),
    [STORAGE_KEYS.floorEdgeShapes]: JSON.stringify(FLOOR_EDGE_SHAPES_FLOOR)
  };
  try {
    Object.entries(serialized).forEach(([key, val]) => localStorage.setItem(key, val));
    // Both predate the derived-FLOOR_SVGS model — drop the stale copies.
    localStorage.removeItem(STORAGE_KEYS.legacyFloors);
    localStorage.removeItem(STORAGE_KEYS.floors);
  } catch (_) {
    try {
      const { [STORAGE_KEYS.floorRegistry]: _dropped, ...rest } = serialized;
      Object.entries(rest).forEach(([key, val]) => localStorage.setItem(key, val));
      showToast('Storage full — floor plan mapping not saved. Use Export Project JSON to preserve it.');
    } catch (err) {
      showToast('Storage unavailable. Changes are in memory only.');
    }
  }
  updateStorageUsage();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 8 — Storage usage gauge
// ══════════════════════════════════════════════════════════════════════════════

function updateStorageUsage() {
  if (!el.storageUsageNote) return;
  try {
    let totalBytes = 0;
    Object.values(STORAGE_KEYS).forEach(key => {
      const val = localStorage.getItem(key);
      // POT-02 FIX: include key length — localStorage quota counts keys + values.
      // × 2 is a UTF-16 estimate; surfacing [approx] sets honest expectations.
      if (val !== null) totalBytes += (key.length + val.length) * 2;
    });
    const kbNum = totalBytes / 1024;
    const mbNum = totalBytes / (1024 * 1024);
    // FIX 4: numeric comparison — .toFixed() returns a string, lexicographic > is wrong
    const displaySize = kbNum >= 1024 ? mbNum.toFixed(2) + ' MB' : kbNum.toFixed(1) + ' KB';
    const pct = Math.min(100, (mbNum / 5) * 100);
    el.storageUsageNote.textContent = `Storage used: ~${displaySize} / ~5 MB (${pct.toFixed(0)}%) [approx]`;
    el.storageUsageNote.style.color = pct > 80 ? 'var(--red)' : pct > 60 ? 'var(--yellow)' : '';
  } catch (_) {
    el.storageUsageNote.textContent = 'Storage usage unavailable.';
  }
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 9 — XLSX export / import
// ══════════════════════════════════════════════════════════════════════════════

function exportToXlsx() {
  const { sheet1, sheet2 } = buildExportRows();
  const shapeCount = Object.keys(EDGE_SHAPES).length;
  if (typeof XLSX !== 'undefined') {
    const wb  = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet(sheet1);
    const ws2 = XLSX.utils.aoa_to_sheet(sheet2);
    XLSX.utils.book_append_sheet(wb, ws1, 'Campus Nodes');
    XLSX.utils.book_append_sheet(wb, ws2, 'Floor Nodes');
    XLSX.writeFile(wb, 'SU Map-3.xlsx');
    showToast(shapeCount > 0
      ? `Exported XLSX — ${shapeCount} path shape(s) not included. Use Project JSON plus map folder.`
      : 'Exported XLSX (Sheet 1: campus, Sheet 2: floor nodes)');
    return;
  }
  downloadText('SU Map-3-campus.tsv', sheet1.map(r => r.join('\t')).join('\n'), 'text/tab-separated-values');
  showToast('XLSX library unavailable. Exported campus nodes as TSV');
}

function buildExportRows() {
  const toMap = {};
  NODES.forEach(n => { toMap[n.id] = new Set(); });
  RAW_EDGES.forEach(([a, b]) => {
    if (!toMap[a]) toMap[a] = new Set();
    if (!toMap[b]) toMap[b] = new Set();
    toMap[a].add(b);
    toMap[b].add(a);
  });
  // Sheet 1: campus nodes (unchanged)
  const sheet1 = [
    ['Node/Intermediate', 'X', 'Y', 'To', 'type', 'preference',
     'preference_locked', 'preference_floor', 'is_accessible'],
    ...NODES.slice().sort(byId).map(n => [
      n.id,
      hasPosition(n) ? Number(Number(n.x).toFixed(1)) : '',
      hasPosition(n) ? Number(Number(n.y).toFixed(1)) : '',
      Array.from(toMap[n.id] || []).sort((a, b) => a.localeCompare(b)).join(', '),
      n.type,
      Number(Number(n.preference).toFixed(2)),
      n.preference_locked === true,
      n.preference_locked === true ? Number(Number(n.preference_floor || n.preference).toFixed(2)) : '',
      n.is_accessible !== false
    ])
  ];
  // Sheet 2: floor nodes (Phase A-coord)
  const floorConnMap = {};
  FLOOR_NODES.forEach(n => { floorConnMap[n.id] = new Set(); });
  FLOOR_EDGES.forEach(([a, b]) => {
    if (!floorConnMap[a]) floorConnMap[a] = new Set();
    if (!floorConnMap[b]) floorConnMap[b] = new Set();
    floorConnMap[a].add(b);
    floorConnMap[b].add(a);
  });
  // Preference is exported alongside Type, matching Sheet 1. It was missing,
  // so an export→import round-trip reset every floor node's routing weight to
  // the type default and quietly undid any tuning.
  const sheet2 = [
    ['Building', 'Floor', 'Label', 'SVG_X', 'SVG_Y', 'Type', 'Preference', 'Is_Accessible',
     'Connected_To', 'Entry_Node', 'Entry_Seconds', 'Travel_Seconds_Override'],
    ...FLOOR_NODES.map(n => {
      // A neighbour on another floor is written FLOOR/Label ("1F/Landing"), so
      // one column still carries both kinds. parseFloorNodeTsv() resolves the
      // prefix back to a floor; an unqualified name means the same floor.
      const connLabels = Array.from(floorConnMap[n.id] || [])
        .map(id => {
          const t = floorNodeMap[id];
          const label = t?.label || id;
          return t && t.floor !== n.floor ? `${t.floor}/${label}` : label;
        })
        .sort((a, b) => a.localeCompare(b))
        .join(', ');
      const key = floorEdgeKey(n.id, Array.from(floorConnMap[n.id] || [])[0] || '');
      return [
        n.building,
        n.floor,
        n.label || n.id,
        n.svg_x ?? '',
        n.svg_y ?? '',
        n.type,
        Number(Number(n.preference ?? defaultPreference(n.type)).toFixed(2)),
        n.is_accessible !== false,
        connLabels,
        n.entry_node     || '',
        Number.isFinite(Number(n.entry_seconds)) ? Number(n.entry_seconds) : '',
        ''  // travel_seconds overrides are per-edge, not per-node; leave blank for bulk export
      ];
    })
  ];
  return { sheet1, sheet2 };
}

// Phase A-coord: parse Sheet 2 TSV for floor nodes
function parseFloorNodeTsv(tsv) {
  if (!tsv || !tsv.trim()) return { nodes: [], edges: [], duplicates: [] };
  const rows   = tsv.trim().split(/\r?\n/).map(r => r.split('\t'));
  const header = rows.shift().map(v => v.trim().toLowerCase());
  const idx    = (...names) =>
    names.map(n => header.indexOf(n.toLowerCase())).find(i => i >= 0) ?? -1;
  const outNodes = [];
  const edgeSet  = new Set();
  // Same rule as parseTsv(). The id is building + floor + label, so the same
  // label on two different floors is legitimate and untouched — only an exact
  // repeat of all three is a duplicate.
  const seenIds    = new Set();
  const duplicates = [];

  rows.forEach(row => {
    const building = String(row[idx('building')] || '').trim();
    const floor    = String(row[idx('floor')] || '').trim().toUpperCase();
    const label    = String(row[idx('label')] || '').trim();
    if (!building || !floor || !label) return;
    const id       = `${building} / ${floor} / ${label}`;
    if (seenIds.has(id)) {
      duplicates.push(id);
      console.warn(`[SU Nav] Duplicate floor node "${id}" — keeping the first row, ignoring this one.`);
      return;
    }
    seenIds.add(id);
    const nodeType = normalizeType(row[idx('type')] || 'academic');
    // A sheet exported before Preference existed has no such column; fall back
    // to the node's own type default rather than academic's.
    const prefIdx  = idx('preference');
    const rawPref  = prefIdx >= 0 ? Number(row[prefIdx]) : NaN;
    const node = {
      id, building, floor, label,
      svg_x:        Number(row[idx('svg_x')])   || 0,
      svg_y:        Number(row[idx('svg_y')])   || 0,
      type:         nodeType,
      is_accessible: parseBoolean(row[idx('is_accessible')] ?? true),
      preference:   Number.isFinite(rawPref)
        ? clamp(rawPref, PREFERENCE_MIN, PREFERENCE_MAX)
        : defaultPreference(nodeType),
      placed:       true
    };
    // A sheet exported before the field was retired still carries it; keep the
    // value so migrateStairwellLinks() can fold it into the campus link.
    const stairIdx = idx('stairwell_node', 'stairwell');
    const stair    = stairIdx >= 0 ? String(row[stairIdx] || '').trim() : '';
    if (stair) node.stairwell_node = stair;
    // Direct campus link. Absent columns simply leave the fields unset, so a
    // sheet exported before this existed still imports.
    const entryIdx = idx('entry_node', 'entry');
    const entry    = entryIdx >= 0 ? String(row[entryIdx] || '').trim() : '';
    if (entry) {
      node.entry_node = entry;
      const secsIdx = idx('entry_seconds');
      const secs    = secsIdx >= 0 ? Number(row[secsIdx]) : NaN;
      if (Number.isFinite(secs)) {
        node.entry_seconds = clamp(secs, FLOOR_EDGE_COST_MIN, FLOOR_EDGE_COST_MAX);
      }
    }
    outNodes.push(node);
    const connTo = String(row[idx('connected_to')] || '').trim();
    connTo.split(',').map(s => s.trim()).filter(Boolean).forEach(entry => {
      // "1F/Landing" is a cross-floor link; a bare name is on this row's floor.
      // The prefix must look like a floor id, so a label that merely contains a
      // slash ("Lab A/B") is not mistaken for one.
      const slash = entry.indexOf('/');
      const prefix = slash > 0 ? entry.slice(0, slash).trim() : '';
      const isQualified = /^[A-Za-z0-9]{1,12}$/.test(prefix);
      const targetFloor = isQualified ? prefix.toUpperCase() : floor;
      const targetLabel = isQualified ? entry.slice(slash + 1).trim() : entry;
      if (!targetLabel) return;
      const targetId = `${building} / ${targetFloor} / ${targetLabel}`;
      const key = floorEdgeKey(id, targetId);
      if (key) edgeSet.add(key);
    });
  });
  return {
    nodes: outNodes,
    edges: Array.from(edgeSet).map(key => key.split('||')),
    duplicates
  };
}

function importXlsx() {
  el.importXlsxInput.value = '';
  el.importXlsxInput.click();
}

// Toast suffix for rows dropped as duplicates. Empty when there were none, so
// the ordinary import message stays clean.
function dupeNote(count) {
  if (!count) return '';
  return ` · ${count} duplicate row${count === 1 ? '' : 's'} ignored`;
}

function onImportXlsx(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (typeof XLSX === 'undefined') {
    showToast('XLSX library unavailable');
    return;
  }
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const data = new Uint8Array(ev.target.result);
      const wb   = XLSX.read(data, { type: 'array' });
      const ws   = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      const tsv  = rows.map(row => row.join('\t')).join('\n');
      const parsed = parseTsv(tsv.replace(/^Node\/Intermediate/i, 'Node'));
      // FIX BUG-02: warn before silently wiping custom path shapes
      const shapeCount = Object.keys(EDGE_SHAPES).length;
      if (shapeCount > 0) {
        const confirmed = confirm(
          `Importing XLSX will clear ${shapeCount} custom path shape(s).\n\n` +
          `Export Project JSON first to back them up.\n\nContinue?`
        );
        if (!confirmed) return;
      }
      NODES     = parsed.nodes;
      RAW_EDGES = parsed.edges;
      // Skipped rows are reported, not swallowed: a sheet quietly losing rows
      // is the same silent-failure trap as the demotion warnings elsewhere.
      let dupes = parsed.duplicates.length;
      NODES.forEach(normalizeNodePreference);
      EDGE_SHAPES               = {};
      EDGE_PREFERENCES          = {};
      LOCKED_ROUTE_CONSTRAINTS  = [];
      invalidateEdgeCache();
      rebuildNodeMap();

      // Phase A-coord: import Sheet 2 floor nodes if present
      if (wb.SheetNames.length > 1) {
        const ws2    = wb.Sheets[wb.SheetNames[1]];
        const rows2  = XLSX.utils.sheet_to_json(ws2, { header: 1, defval: '' });
        const tsv2   = rows2.map(r => r.join('\t')).join('\n');
        const parsed2 = parseFloorNodeTsv(tsv2);
        FLOOR_NODES       = parsed2.nodes;
        FLOOR_EDGES       = parsed2.edges;
        FLOOR_EDGE_COSTS  = {};
        rebuildFloorNodeMap();
        dupes += parsed2.duplicates.length;
        showToast(shapeCount > 0
          ? `Imported ${NODES.length} campus + ${FLOOR_NODES.length} floor nodes. ${shapeCount} shape(s) cleared.${dupeNote(dupes)}`
          : `Imported ${NODES.length} campus + ${FLOOR_NODES.length} floor nodes${dupeNote(dupes)}`);
      } else {
        showToast(shapeCount > 0
          ? `Imported ${NODES.length} nodes. ${shapeCount} path shape(s) cleared.${dupeNote(dupes)}`
          : `Imported ${NODES.length} nodes${dupeNote(dupes)}`);
      }

      buildUnifiedGraph();
      saveAll();
      renderAll();
      clearRoute();
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    }
  };
  reader.readAsArrayBuffer(file);
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 10 — Project JSON export / import
// ══════════════════════════════════════════════════════════════════════════════

function exportProjectJson() {
  const payload = {
    version:            1,
    exported_at:        new Date().toISOString(),
    nodes:              NODES.map(stripNodeRuntime),
    edges:              RAW_EDGES,
    edge_shapes:        EDGE_SHAPES,
    edge_preferences:   EDGE_PREFERENCES,
    locked_routes:      LOCKED_ROUTE_CONSTRAINTS,
    // Custom and restyled node types. Without these a project imported
    // elsewhere would demote every node carrying a custom type to intermediate.
    node_types:         NODE_TYPE_OVERRIDES,
    // The registry overrides are the authored data; floor_assets is derived
    // from them and included only so an export stays readable on its own.
    floor_registry:     FLOOR_REGISTRY_OVERRIDES,
    floor_assets:       FLOOR_SVGS,
    floor_nodes:        FLOOR_NODES,
    floor_edges:        FLOOR_EDGES,
    floor_permissions:  FLOOR_PERMISSIONS,
    floor_edge_costs:   FLOOR_EDGE_COSTS,
    floor_edge_shapes:  FLOOR_EDGE_SHAPES_FLOOR
  };
  downloadText('SU_Camp_Nav_Project.json', JSON.stringify(payload, null, 2), 'application/json');
  showToast('Project JSON exported');
}

function importProjectJson() {
  el.importJsonInput.value = '';
  el.importJsonInput.click();
}

function onImportJson(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result || '{}'));
      if (!Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
        throw new Error('Missing nodes or edges');
      }
      NODES     = data.nodes;
      RAW_EDGES = data.edges;
      // Types before nodes: normalizeType() below rejects any type the registry
      // does not know about, so a custom type has to be registered first.
      NODE_TYPE_OVERRIDES = (data.node_types && typeof data.node_types === 'object')
        ? data.node_types : {};
      rebuildNodeTypes();
      NODES.forEach(n => { n.type = normalizeType(n.type); });
      NODES.forEach(normalizeNodePreference);
      EDGE_SHAPES              = data.edge_shapes      || {};
      EDGE_PREFERENCES         = data.edge_preferences || {};
      LOCKED_ROUTE_CONSTRAINTS = data.locked_routes    || [];
      FLOOR_REGISTRY_OVERRIDES = data.floor_registry    || {};
      FLOOR_NODES              = data.floor_nodes       || [];
      FLOOR_EDGES              = data.floor_edges       || [];
      FLOOR_PERMISSIONS        = data.floor_permissions || {};
      FLOOR_EDGE_COSTS         = data.floor_edge_costs  || {};
      FLOOR_EDGE_SHAPES_FLOOR  = data.floor_edge_shapes || {};
      STRUCTURE_GROUPS         = [];
      seedFloorAssets();
      invalidateEdgeCache();
      rebuildNodeMap();
      rebuildFloorNodeMap();
      migrateStairwellLinks();
      normalizeEdgePreferences();
      normalizeLockedRouteConstraints();
      syncEdgePreferenceFloorsFromConstraints(false);
      buildUnifiedGraph();
      normalizeLockedRouteConstraints();
      syncEdgePreferenceFloorsFromConstraints(false);
      buildUnifiedGraph();
      saveAll();
      renderAll();
      clearRoute();
      showToast('Project JSON imported');
    } catch (err) {
      showToast(`JSON import failed: ${err.message}`);
    }
  };
  reader.readAsText(file);
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 11 — Reset and download helpers
// ══════════════════════════════════════════════════════════════════════════════

// ══════════════════════════════════════════════════════════════════════════════
// SECTION 13 — Option B: Resume navigation
// Persists last active route (from, to, accessibleOnly, lastStepId, lastFloor)
// to localStorage. On next load, offers "Resume navigation to [destination]?"
// Runtime only — visitedSteps and activeStepId are NOT persisted (intentional:
// the user starts fresh on a new device or session, but the route is remembered).
// ══════════════════════════════════════════════════════════════════════════════

function saveResumeState() {
  if (!routeResolved || !activeRoute?.path?.length) return;
  try {
    const state = {
      from:           routeResolved.from,
      to:             routeResolved.to,
      accessibleOnly: routeResolved.accessibleOnly === true,
      lastStepId:     activeStepId || activeRoute.path[0] || '',
      lastFloor:      floorOverlayFloor || '',
      lastBuilding:   floorOverlayBuilding || '',
      savedAt:        Date.now()
    };
    localStorage.setItem(STORAGE_KEYS.resumeNav, JSON.stringify(state));
  } catch (_) { /* ignore quota errors for resume state */ }
}

function loadResumeState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.resumeNav);
    if (!raw) return null;
    const state = JSON.parse(raw);
    // Expire after 12 hours — stale routes are confusing on a new day
    if (!state || Date.now() - (state.savedAt || 0) > 12 * 60 * 60 * 1000) {
      clearResumeState();
      return null;
    }
    // Validate that from/to nodes still exist in the current graph
    if (!nodeMap[state.from] && !floorNodeMap[state.from]) return null;
    if (!nodeMap[state.to]   && !floorNodeMap[state.to])   return null;
    return state;
  } catch (_) { return null; }
}

function clearResumeState() {
  try { localStorage.removeItem(STORAGE_KEYS.resumeNav); } catch (_) {}
}

function resetLocalEdits() {
  Object.values(STORAGE_KEYS).forEach(key => localStorage.removeItem(key));
  clearResumeState();
  // Clear all mutable state so loadState starts from a clean slate
  EDGE_SHAPES               = {};
  EDGE_PREFERENCES          = {};
  LOCKED_ROUTE_CONSTRAINTS  = [];
  FLOOR_SVGS                = {};
  FLOOR_REGISTRY_OVERRIDES  = {};   // loadState re-seeds from BUILDINGS
  NODE_TYPE_OVERRIDES       = {};   // loadState re-seeds from NODE_TYPE_DEFAULTS
  FLOOR_NODES               = [];
  FLOOR_EDGES               = [];
  FLOOR_PERMISSIONS         = {};
  FLOOR_EDGE_COSTS          = {};
  FLOOR_EDGE_SHAPES_FLOOR   = {};
  activeRoute               = null;
  visitedSteps              = new Set();
  activeStepId              = '';
  loadState();
  renderAll();
  clearRoute();
  fitMap();
  showToast('Local edits reset');
}

function downloadText(filename, text, type) {
  const blob = new Blob([text], { type });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 12 — Universal undo / redo history
// ══════════════════════════════════════════════════════════════════════════════

// Push a reversible action onto the history stack.
// Both undo and redo must be zero-argument closures that fully restore state
// and call saveAll() + renderAll() internally.
// Any new action clears the redo stack (standard linear history model).
function pushHistory(label, undoFn, redoFn) {
  HISTORY.push({ label, undo: undoFn, redo: redoFn });
  if (HISTORY.length > HISTORY_MAX) HISTORY.shift();
  REDO_STACK = [];
  refreshHistoryButtons();
}

function historyUndo() {
  const entry = HISTORY.pop();
  // Undo Bend and the map's undo button both land here; saying so beats a
  // button that appears dead once the stack empties.
  if (!entry) { showToast('Nothing left to undo'); return; }
  REDO_STACK.push(entry);
  entry.undo();
  refreshHistoryButtons();
  showToast(`Undid: ${entry.label}`);
}

function historyRedo() {
  const entry = REDO_STACK.pop();
  if (!entry) { showToast('Nothing to redo'); return; }
  HISTORY.push(entry);
  entry.redo();
  refreshHistoryButtons();
  showToast(`Redid: ${entry.label}`);
}

function refreshHistoryButtons() {
  if (el.undoBtn) {
    el.undoBtn.disabled = HISTORY.length === 0;
    el.undoBtn.title    = HISTORY.length
      ? `Undo: ${HISTORY[HISTORY.length - 1].label} (Ctrl+Z)`
      : 'Nothing to undo';
  }
  if (el.redoBtn) {
    el.redoBtn.disabled = REDO_STACK.length === 0;
    el.redoBtn.title    = REDO_STACK.length
      ? `Redo: ${REDO_STACK[REDO_STACK.length - 1].label} (Ctrl+Shift+Z)`
      : 'Nothing to redo';
  }
}
