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
// SECTION 3 — Node type and preference normalisation
// ══════════════════════════════════════════════════════════════════════════════

// LOGIC-04 FIX: warns on unknown type strings (e.g. XLSX import typos like "acadmic")
// instead of silently demoting them to intermediate, which hides nodes from the route planner.
// 'path' is kept as a legacy alias for 'intermediate' (same colour, same behaviour).
function normalizeType(type) {
  const clean = String(type || '').trim().toLowerCase();
  if (!clean) return 'intermediate';
  if (clean === 'path') return 'intermediate';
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
  return {
    academic:     1,
    hostel:       0.95,
    sports:       0.9,
    food:         0.88,
    gate:         0.85,
    intermediate: 0.65,
    // POT-01: stairwells slightly slower than open paths; elevators preferred only when chosen
    stairwell:    0.7,
    elevator:     0.6
  }[type] ?? 0.8;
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

  rows.forEach(row => {
    const id = String(row[idx('Node', 'Node/Intermediate')] || '').trim();
    if (!id) return;
    const x = Number(row[idx('X')]);
    const y = Number(row[idx('Y')]);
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
    if (nodeType === 'stairwell' || nodeType === 'elevator') {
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
    edges: Array.from(edgeSet).map(key => key.split('||'))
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

function loadState() {
  // Seed from DEFAULT_TSV first; localStorage overwrites below if data exists
  const parsed = parseTsv(DEFAULT_TSV);
  NODES           = parsed.nodes;
  RAW_EDGES       = parsed.edges;
  STRUCTURE_GROUPS = [];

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

    const savedFloorNodes   = JSON.parse(localStorage.getItem(STORAGE_KEYS.floorNodes)  || 'null');
    const savedFloorEdges   = JSON.parse(localStorage.getItem(STORAGE_KEYS.floorEdges)  || 'null');
    const savedFloorPerms   = JSON.parse(localStorage.getItem(STORAGE_KEYS.floorPerms)  || 'null');
    const savedFloorECosts  = JSON.parse(localStorage.getItem(STORAGE_KEYS.floorEdgeCosts)  || 'null');
    const savedFloorEShapes = JSON.parse(localStorage.getItem(STORAGE_KEYS.floorEdgeShapes) || 'null');

    if (Array.isArray(savedNodes)        && savedNodes.length)   NODES                    = savedNodes;
    if (Array.isArray(savedEdges)        && savedEdges.length)   RAW_EDGES                = savedEdges;
    if (savedShapes       && typeof savedShapes       === 'object') EDGE_SHAPES           = savedShapes;
    if (savedEdgePrefs    && typeof savedEdgePrefs    === 'object') EDGE_PREFERENCES      = savedEdgePrefs;
    if (Array.isArray(savedLockedRoutes))                           LOCKED_ROUTE_CONSTRAINTS = savedLockedRoutes;
    if (savedFloors       && typeof savedFloors       === 'object') FLOOR_SVGS            = savedFloors;
    if (Array.isArray(savedFloorNodes))  FLOOR_NODES = savedFloorNodes;
    if (Array.isArray(savedFloorEdges))  FLOOR_EDGES = savedFloorEdges;
    if (savedFloorPerms && typeof savedFloorPerms === 'object') FLOOR_PERMISSIONS = savedFloorPerms;
    if (savedFloorECosts  && typeof savedFloorECosts  === 'object') FLOOR_EDGE_COSTS        = savedFloorECosts;
    if (savedFloorEShapes && typeof savedFloorEShapes === 'object') FLOOR_EDGE_SHAPES_FLOOR = savedFloorEShapes;
    if (savedUiScale != null) uiScale = normalizeUiScale(savedUiScale);
  } catch (err) {
    showToast('Ignored invalid saved state');
  }

  // POT-04 FIX: sanitize legacy item.svg values at load time.
  // New uploads store SVGs as filesystem paths (item.path) — loaded via <img src>, safe.
  // Legacy localStorage entries may carry raw SVG text in item.svg that hits innerHTML.
  // Sanitizing here means tampered localStorage payloads are neutralised before the DOM.
  Object.values(FLOOR_SVGS).forEach(building => {
    if (typeof building !== 'object') return;
    Object.values(building).forEach(item => {
      if (item && typeof item.svg === 'string' && item.svg) {
        item.svg = sanitizeSvg(item.svg);
      }
    });
  });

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
    if (n.type === 'stairwell' || n.type === 'elevator') {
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
  // FIX RISK-01: tiered fallback — if full save hits quota, retry without floor assets
  // to avoid a partial-write that desyncs in-memory state from localStorage.
  const serialized = {
    [STORAGE_KEYS.nodes]:        JSON.stringify(NODES.map(stripNodeRuntime)),
    [STORAGE_KEYS.edges]:        JSON.stringify(RAW_EDGES),
    [STORAGE_KEYS.shapes]:       JSON.stringify(EDGE_SHAPES),
    [STORAGE_KEYS.edgePrefs]:    JSON.stringify(EDGE_PREFERENCES),
    [STORAGE_KEYS.lockedRoutes]: JSON.stringify(LOCKED_ROUTE_CONSTRAINTS),
    [STORAGE_KEYS.floors]:       JSON.stringify(FLOOR_SVGS),
    [STORAGE_KEYS.floorNodes]:      JSON.stringify(FLOOR_NODES),
    [STORAGE_KEYS.floorEdges]:      JSON.stringify(FLOOR_EDGES),
    [STORAGE_KEYS.floorPerms]:      JSON.stringify(FLOOR_PERMISSIONS),
    [STORAGE_KEYS.floorEdgeCosts]:  JSON.stringify(FLOOR_EDGE_COSTS),
    [STORAGE_KEYS.floorEdgeShapes]: JSON.stringify(FLOOR_EDGE_SHAPES_FLOOR)
  };
  try {
    Object.entries(serialized).forEach(([key, val]) => localStorage.setItem(key, val));
    localStorage.removeItem(STORAGE_KEYS.legacyFloors);
  } catch (_) {
    try {
      const { [STORAGE_KEYS.floors]: _dropped, ...rest } = serialized;
      Object.entries(rest).forEach(([key, val]) => localStorage.setItem(key, val));
      showToast('Storage full — floor file references not saved. Use Export Project JSON to preserve them.');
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
  const sheet2 = [
    ['Building', 'Floor', 'Label', 'SVG_X', 'SVG_Y', 'Type', 'Is_Accessible', 'Connected_To', 'Stairwell_Node', 'Travel_Seconds_Override'],
    ...FLOOR_NODES.map(n => {
      const connLabels = Array.from(floorConnMap[n.id] || [])
        .map(id => floorNodeMap[id]?.label || id)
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
        n.is_accessible !== false,
        connLabels,
        n.stairwell_node || '',
        ''  // travel_seconds overrides are per-edge, not per-node; leave blank for bulk export
      ];
    })
  ];
  return { sheet1, sheet2 };
}

// Phase A-coord: parse Sheet 2 TSV for floor nodes
function parseFloorNodeTsv(tsv) {
  if (!tsv || !tsv.trim()) return { nodes: [], edges: [] };
  const rows   = tsv.trim().split(/\r?\n/).map(r => r.split('\t'));
  const header = rows.shift().map(v => v.trim().toLowerCase());
  const idx    = (...names) =>
    names.map(n => header.indexOf(n.toLowerCase())).find(i => i >= 0) ?? -1;
  const outNodes = [];
  const edgeSet  = new Set();
  rows.forEach(row => {
    const building = String(row[idx('building')] || '').trim();
    const floor    = String(row[idx('floor')] || '').trim().toUpperCase();
    const label    = String(row[idx('label')] || '').trim();
    if (!building || !floor || !label) return;
    const id  = `${building} / ${floor} / ${label}`;
    const node = {
      id, building, floor, label,
      svg_x:        Number(row[idx('svg_x')])   || 0,
      svg_y:        Number(row[idx('svg_y')])   || 0,
      type:         normalizeType(row[idx('type')] || 'academic'),
      is_accessible: parseBoolean(row[idx('is_accessible')] ?? true),
      preference:   defaultPreference('academic'),
      stairwell_node: String(row[idx('stairwell_node', 'stairwell')] || '').trim(),
      placed:       true
    };
    outNodes.push(node);
    const connTo = String(row[idx('connected_to')] || '').trim();
    connTo.split(',').map(s => s.trim()).filter(Boolean).forEach(targetLabel => {
      const targetId = `${building} / ${floor} / ${targetLabel}`;
      const key = floorEdgeKey(id, targetId);
      if (key) edgeSet.add(key);
    });
  });
  return {
    nodes: outNodes,
    edges: Array.from(edgeSet).map(key => key.split('||'))
  };
}

function importXlsx() {
  el.importXlsxInput.value = '';
  el.importXlsxInput.click();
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
        showToast(shapeCount > 0
          ? `Imported ${NODES.length} campus + ${FLOOR_NODES.length} floor nodes. ${shapeCount} shape(s) cleared.`
          : `Imported ${NODES.length} campus + ${FLOOR_NODES.length} floor nodes`);
      } else {
        showToast(shapeCount > 0
          ? `Imported ${NODES.length} nodes. ${shapeCount} path shape(s) cleared.`
          : `Imported ${NODES.length} nodes`);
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
      NODES.forEach(normalizeNodePreference);
      EDGE_SHAPES              = data.edge_shapes      || {};
      EDGE_PREFERENCES         = data.edge_preferences || {};
      LOCKED_ROUTE_CONSTRAINTS = data.locked_routes    || [];
      FLOOR_SVGS               = data.floor_assets || data.floor_svgs || {};
      FLOOR_NODES              = data.floor_nodes       || [];
      FLOOR_EDGES              = data.floor_edges       || [];
      FLOOR_PERMISSIONS        = data.floor_permissions || {};
      FLOOR_EDGE_COSTS         = data.floor_edge_costs  || {};
      FLOOR_EDGE_SHAPES_FLOOR  = data.floor_edge_shapes || {};
      STRUCTURE_GROUPS         = [];
      invalidateEdgeCache();
      rebuildNodeMap();
      rebuildFloorNodeMap();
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
  if (!entry) return;
  REDO_STACK.push(entry);
  entry.undo();
  refreshHistoryButtons();
  showToast(`Undid: ${entry.label}`);
}

function historyRedo() {
  const entry = REDO_STACK.pop();
  if (!entry) return;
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
