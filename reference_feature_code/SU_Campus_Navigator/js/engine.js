// ─────────────────────────────────────────────────────────────────────────────
// engine.js — Graph engine, pathfinding, edge math, pure utilities
//
// Dependencies : data.js (constants)
// Consumed by  : state.js, render.js, admin.js, route.js, events.js
//
// RULES FOR THIS FILE:
//   • No document / window / el access — zero DOM
//   • No localStorage access
//   • Reads globals: NODES, RAW_EDGES, EDGE_PREFERENCES, LOCKED_ROUTE_CONSTRAINTS,
//                    nodeMap, graph, _uniqueEdgesCache
//   • Writes globals: nodeMap, graph, _uniqueEdgesCache, EDGE_PREFERENCES,
//                     LOCKED_ROUTE_CONSTRAINTS (via normalize helpers)
// ─────────────────────────────────────────────────────────────────────────────


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 1 — Pure utilities
// (no global reads/writes — safe to call from anywhere)
// ══════════════════════════════════════════════════════════════════════════════

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Sort comparator — sorts node arrays by id alphabetically
function byId(a, b) {
  return a.id.localeCompare(b.id);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function slug(value) {
  return String(value).trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || `group-${Date.now()}`;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 2 — Edge key and preference math
// ══════════════════════════════════════════════════════════════════════════════

// Returns [a, b] in canonical (lexicographic) order, or null for invalid pairs.
// edgeKey always produces "smaller||larger" so the same physical edge has one key
// regardless of which direction it was specified.
function normalizeEdgePair(a, b) {
  const x = String(a || '').trim();
  const y = String(b || '').trim();
  if (!x || !y || x === y) return null;
  return x.localeCompare(y) <= 0 ? [x, y] : [y, x];
}

function edgeKey(a, b) {
  const pair = normalizeEdgePair(a, b);
  return pair ? `${pair[0]}||${pair[1]}` : null;
}

function normalizeEdgePreferenceRecord(record) {
  const source = typeof record === 'number' ? { preference: record } : (record || {});
  const preference = clamp(
    Number.isFinite(Number(source.preference)) ? Number(source.preference) : EDGE_PREFERENCE_DEFAULT,
    EDGE_PREFERENCE_MIN,
    EDGE_PREFERENCE_MAX
  );
  const out = { preference: Number(preference.toFixed(3)) };
  const floor = Number(source.preference_floor);
  if (Number.isFinite(floor)) {
    out.preference_floor = Number(clamp(floor, EDGE_PREFERENCE_MIN, EDGE_PREFERENCE_MAX).toFixed(3));
    out.preference = Math.max(out.preference, out.preference_floor);
  }
  return out;
}

function normalizeEdgePreferences() {
  const next = {};
  Object.entries(EDGE_PREFERENCES || {}).forEach(([key, record]) => {
    const [a, b] = key.split('||');
    const normalizedKey = edgeKey(a, b);
    if (!normalizedKey || !hasEdge(a, b)) return;
    const normalized = normalizeEdgePreferenceRecord(record);
    const hasFloor = Number.isFinite(Number(normalized.preference_floor));
    const isNeutral = Math.abs(normalized.preference - EDGE_PREFERENCE_DEFAULT) <= 0.0005;
    if (!hasFloor && isNeutral) return;
    next[normalizedKey] = normalized;
  });
  EDGE_PREFERENCES = next;
}

function edgePreferenceValue(key) {
  const record = EDGE_PREFERENCES[key];
  if (!record) return EDGE_PREFERENCE_DEFAULT;
  return normalizeEdgePreferenceRecord(record).preference;
}

function edgePreferenceFloor(key) {
  const record = EDGE_PREFERENCES[key];
  const floor = Number(record?.preference_floor);
  return Number.isFinite(floor)
    ? clamp(floor, EDGE_PREFERENCE_MIN, EDGE_PREFERENCE_MAX)
    : EDGE_PREFERENCE_MIN;
}

function setEdgePreference(key, target) {
  if (!key) return false;
  const before = edgePreferenceValue(key);
  const floor = edgePreferenceFloor(key);
  const next = Number(
    clamp(Math.max(Number(target), floor), EDGE_PREFERENCE_MIN, EDGE_PREFERENCE_MAX).toFixed(3)
  );
  if (Math.abs(before - next) <= 0.0005) return false;
  const record = normalizeEdgePreferenceRecord(EDGE_PREFERENCES[key] || {});
  record.preference = next;
  if (!Number.isFinite(Number(record.preference_floor))) delete record.preference_floor;
  EDGE_PREFERENCES[key] = record;
  normalizeEdgePreferences();
  return true;
}

function setEdgePreferenceFloor(key, floorValue) {
  if (!key) return;
  const record = normalizeEdgePreferenceRecord(EDGE_PREFERENCES[key] || {});
  const floor = Number(clamp(floorValue, EDGE_PREFERENCE_MIN, EDGE_PREFERENCE_MAX).toFixed(3));
  record.preference_floor = floor;
  record.preference = Math.max(record.preference, floor);
  EDGE_PREFERENCES[key] = record;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 3 — Path utilities
// ══════════════════════════════════════════════════════════════════════════════

// Returns all unique canonical edge keys in a path (in traversal order)
function pathEdgeKeys(path) {
  const out = [];
  for (let i = 1; i < path.length; i++) {
    const key = edgeKey(path[i - 1], path[i]);
    if (key && !out.includes(key)) out.push(key);
  }
  return out;
}

// Returns true only if every consecutive node pair in path has a real edge
function pathHasValidEdges(path) {
  if (!Array.isArray(path) || path.length < 2) return false;
  for (let i = 1; i < path.length; i++) {
    if (!hasEdge(path[i - 1], path[i])) return false;
  }
  return true;
}

// Deduplicates an array of node IDs, dropping any that aren't in nodeMap
function uniqueIds(ids) {
  return Array.from(new Set(ids.filter(id => nodeMap[id])));
}

// Canonical signature for a single edge — used for route comparison
function pathEdgeSignature(a, b) {
  const key = edgeKey(a, b);
  return key || `${a}||${b}`;
}

// Count of shared edges between two paths
function sharedRouteEdgeCount(a, b) {
  const edges = new Set();
  for (let i = 1; i < a.length; i++) edges.add(pathEdgeSignature(a[i - 1], a[i]));
  let shared = 0;
  for (let i = 1; i < b.length; i++) {
    if (edges.has(pathEdgeSignature(b[i - 1], b[i]))) shared++;
  }
  return shared;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 4 — Locked-route constraint management
// ══════════════════════════════════════════════════════════════════════════════

function routeConstraintKey(from, to, accessibleOnly) {
  return `${from}||${to}||${accessibleOnly ? 'a11y' : 'all'}`;
}

function normalizeLockedRouteConstraint(item) {
  if (!item || !Array.isArray(item.path) || item.path.length < 2) return null;
  const path = item.path.map(id => String(id || '').trim()).filter(Boolean);
  if (path.length < 2) return null;
  const from = String(item.from || path[0]).trim();
  const to   = String(item.to   || path[path.length - 1]).trim();
  const accessibleOnly = item.accessibleOnly === true;
  if (!from || !to || path[0] !== from || path[path.length - 1] !== to) return null;
  if (!path.every(id => nodeMap[id])) return null;
  if (!pathHasValidEdges(path)) return null;
  const id = routeConstraintKey(from, to, accessibleOnly);
  return {
    id,
    from,
    to,
    accessibleOnly,
    path,
    updated_at: item.updated_at || new Date().toISOString()
  };
}

function normalizeLockedRouteConstraints() {
  const byKey = {};
  (LOCKED_ROUTE_CONSTRAINTS || []).forEach(item => {
    const normalized = normalizeLockedRouteConstraint(item);
    if (normalized) byKey[normalized.id] = normalized;
  });
  LOCKED_ROUTE_CONSTRAINTS = Object.values(byKey).sort((a, b) => a.id.localeCompare(b.id));
}

function upsertLockedRouteConstraint(from, to, accessibleOnly, path) {
  const next = normalizeLockedRouteConstraint({
    from, to, accessibleOnly, path,
    updated_at: new Date().toISOString()
  });
  if (!next) return null;
  LOCKED_ROUTE_CONSTRAINTS = LOCKED_ROUTE_CONSTRAINTS.filter(item => item.id !== next.id);
  LOCKED_ROUTE_CONSTRAINTS.push(next);
  normalizeLockedRouteConstraints();
  return next;
}

function syncEdgePreferenceFloorsFromConstraints(raiseToCurrent = false) {
  const constrainedEdges = new Set();
  LOCKED_ROUTE_CONSTRAINTS.forEach(item => {
    pathEdgeKeys(item.path).forEach(key => constrainedEdges.add(key));
  });
  Object.keys(EDGE_PREFERENCES).forEach(key => {
    if (!constrainedEdges.has(key)) delete EDGE_PREFERENCES[key].preference_floor;
  });
  constrainedEdges.forEach(key => {
    const current = edgePreferenceValue(key);
    const floor = raiseToCurrent ? current : Math.min(current, edgePreferenceFloor(key));
    setEdgePreferenceFloor(key, floor);
  });
  normalizeEdgePreferences();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 5 — Graph construction
// ══════════════════════════════════════════════════════════════════════════════

function rebuildNodeMap() {
  nodeMap = {};
  NODES.forEach(n => { nodeMap[n.id] = n; });
}

// Phase A: rebuild the floor node lookup map (separate from campus nodeMap)
function rebuildFloorNodeMap() {
  floorNodeMap = {};
  FLOOR_NODES.forEach(n => { floorNodeMap[n.id] = n; });
}

// ── Floor plan drawing size ───────────────────────────────────────────────────
// The user-space dimensions a floor plan's coordinates are expressed in. Falls
// back to the default when a plan asset does not record its own viewBox.
function floorViewSize(building, floor) {
  const item = FLOOR_SVGS[building]?.[floor];
  const w = Number(item?.view_w);
  const h = Number(item?.view_h);
  return {
    w: Number.isFinite(w) && w > 0 ? w : FLOOR_VIEW_W_DEFAULT,
    h: Number.isFinite(h) && h > 0 ? h : FLOOR_VIEW_H_DEFAULT
  };
}

// ── Phase B: permission check ─────────────────────────────────────────────────
// Admin always bypasses. Guest respects FLOOR_PERMISSIONS per building.
//
// Unset means visible. Floor plans are the point of the feature, so a building
// nobody has configured has to be viewable — defaulting to restricted meant
// every building showed "Access Restricted" until an admin toggled it, which
// is indistinguishable from the feature being broken. Restricting is now the
// deliberate act, via the Floor Plan Mapping panel.
function canViewFloorPlan(building) {
  if (currentUserRole === 'admin') return true;
  return FLOOR_PERMISSIONS[building]?.public !== false;
}

// ── Phase B: fixed-cost floor routing (Option B) ──────────────────────────────
// Returns the transition cost (in seconds, used as Dijkstra edge weight) for
// entering or exiting a building via a stairwell/elevator campus node.
function floorTransitionCost(stairwellNode) {
  if (!stairwellNode) return FLOOR_TRANSITION_SECONDS_DEFAULT;
  if (stairwellNode.is_accessible === false) return FLOOR_TRANSITION_SECONDS_DEFAULT * 100;
  return FLOOR_TRANSITION_SECONDS_DEFAULT;
}

// ── Phase A-coord: per-floor-edge cost lookup (Option C) ─────────────────────
// Returns the travel_seconds for a floor edge.
// Falls back to FLOOR_TRAVEL_SECONDS_DEFAULT when no override is set.
function getFloorEdgeCost(key, a, b) {
  const override = FLOOR_EDGE_COSTS[key];
  if (override && Number.isFinite(Number(override.travel_seconds))) {
    return clamp(Number(override.travel_seconds), FLOOR_EDGE_COST_MIN, FLOOR_EDGE_COST_MAX);
  }
  // An edge between two floors is a floor change, not a corridor step, so it
  // defaults to the higher constant. Endpoints are optional: callers that only
  // have the key get the flat default, which is what a same-floor edge is.
  const na = a ? floorNodeMap[a] : null;
  const nb = b ? floorNodeMap[b] : null;
  if (na && nb && na.floor !== nb.floor) return FLOOR_CROSS_FLOOR_SECONDS_DEFAULT;
  return FLOOR_TRAVEL_SECONDS_DEFAULT;
}

// True when an edge joins two different floors — it cannot be drawn on a single
// plan, so the renderers and the path-shape editor skip it.
function isCrossFloorEdge(a, b) {
  const na = floorNodeMap[a];
  const nb = floorNodeMap[b];
  return !!na && !!nb && na.building === nb.building && na.floor !== nb.floor;
}

// ── Phase B: unified graph builder ───────────────────────────────────────────
// Extends the campus graph with floor nodes and transition edges so Dijkstra
// can find cross-floor routes (Gate → Room 204) in a single pass.
//
// Cost model (Option B — fixed costs, no coordinate calibration):
//   campus ↔ campus   : existing routeCost() Euclidean formula (unchanged)
//   floor  ↔ floor    : FLOOR_TRAVEL_SECONDS_DEFAULT per edge
//   campus ↔ floor    : FLOOR_TRANSITION_SECONDS_DEFAULT per stairwell entry/exit
//
// Called instead of rebuildGraph() after loadState and every mutation.
function buildUnifiedGraph() {
  // Step 1: build campus graph as before
  rebuildGraph();

  // Step 2: add floor nodes to the graph object
  FLOOR_NODES.forEach(n => {
    if (!graph[n.id]) graph[n.id] = {};
  });

  // Step 3: add floor ↔ floor edges
  // Phase A-coord: uses per-edge override via getFloorEdgeCost() (Option C)
  // or falls back to FLOOR_TRAVEL_SECONDS_DEFAULT when no override is set.
  FLOOR_EDGES.forEach(([a, b]) => {
    const na  = floorNodeMap[a];
    const nb  = floorNodeMap[b];
    if (!na || !nb) return;
    const key  = floorEdgeKey(a, b);
    const base = getFloorEdgeCost(key, a, b);
    const cost = base * ((na.is_accessible === false || nb.is_accessible === false) ? 100 : 1);
    graph[a][b] = cost;
    graph[b][a] = cost;
  });

  // Step 4: add campus ↔ floor entry edges.
  //
  // This was two steps. The first wired a floor node to a campus
  // stairwell/elevator via stairwell_node, gated on that stairwell serving the
  // floor; the second wired entry_node to any campus node. The first was a
  // special case of the second once cross-floor edges existed, so it is retired
  // and its data migrated (migrateStairwellLinks in state.js).
  // Unlike step 4 this accepts ANY campus node and does not check floors: an
  // entrance is a door between one campus node and one floor node, so the only
  // thing that can invalidate it is the campus node ceasing to exist.
  FLOOR_NODES.forEach(floorNode => {
    const entryId = floorNode.entry_node;
    if (!entryId || !nodeMap[entryId]) return;
    const entry = nodeMap[entryId];
    const base  = Number.isFinite(Number(floorNode.entry_seconds))
      ? clamp(Number(floorNode.entry_seconds), FLOOR_EDGE_COST_MIN, FLOOR_EDGE_COST_MAX)
      : FLOOR_ENTRY_SECONDS_DEFAULT;
    // Same ×100 penalty the rest of the model uses: an inaccessible door is
    // still passable in principle, just never the route an accessible trip takes.
    const cost = base *
      ((entry.is_accessible === false || floorNode.is_accessible === false) ? 100 : 1);
    if (!graph[entryId]) graph[entryId] = {};
    if (!graph[floorNode.id]) graph[floorNode.id] = {};
    graph[entryId][floorNode.id] = cost;
    graph[floorNode.id][entryId] = cost;
  });
}

// Canonical key for a floor edge — same lexicographic convention as campus edgeKey
function floorEdgeKey(a, b) {
  const x = String(a || '').trim();
  const y = String(b || '').trim();
  if (!x || !y || x === y) return null;
  return x.localeCompare(y) <= 0 ? `${x}||${y}` : `${y}||${x}`;
}

function hasFloorEdge(a, b) {
  const key = floorEdgeKey(a, b);
  if (!key) return false;
  return FLOOR_EDGES.some(([x, y]) => floorEdgeKey(x, y) === key);
}

function rebuildGraph() {
  graph = {};
  NODES.forEach(n => { graph[n.id] = {}; });
  // FIX RISK-04: deduplicate via canonical keys to prevent double-weight on swapped pairs
  const seen = new Set();
  RAW_EDGES.forEach(([a, b]) => {
    const key = edgeKey(a, b);
    if (!key || seen.has(key)) return;
    seen.add(key);
    const na = nodeMap[a];
    const nb = nodeMap[b];
    if (!na || !nb) return;
    graph[a][b] = routeCost(na, nb);
    graph[b][a] = routeCost(nb, na);
  });
}

// LOGIC-01 FIX: Incremental single-edge re-weight.
// Used inside evaluateEdgeTuneCandidate to avoid a full O(E) rebuildGraph()
// after reverting a candidate preference change — only the two directed weights
// for this edge key need updating since no other graph state changed.
function rebuildEdge(key) {
  if (!key) return;
  const [a, b] = key.split('||');
  const na = nodeMap[a];
  const nb = nodeMap[b];
  if (!na || !nb) return;
  if (!graph[a]) graph[a] = {};
  if (!graph[b]) graph[b] = {};
  graph[a][b] = routeCost(na, nb);
  graph[b][a] = routeCost(nb, na);
}

// LOGIC-02 FIX: Cache getUniqueEdges() — previously called 3× per renderAll()
// (renderEdges, populateEdgeSelect, renderStats), each time iterating all RAW_EDGES
// and building+sorting a Set. Now computed once and invalidated only on mutation.
function invalidateEdgeCache() {
  _uniqueEdgesCache = null;
}

function getUniqueEdges() {
  if (_uniqueEdgesCache) return _uniqueEdgesCache;
  const seen = new Set();
  RAW_EDGES.forEach(([a, b]) => {
    const key = edgeKey(a, b);
    if (key) seen.add(key);
  });
  _uniqueEdgesCache = Array.from(seen).sort((a, b) => a.localeCompare(b));
  return _uniqueEdgesCache;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 6 — Route cost and distance
// ══════════════════════════════════════════════════════════════════════════════

function routeCost(a, b) {
  if (!hasPosition(a) || !hasPosition(b)) return Infinity;
  const meters = mapDistance(a, b);
  const pref = Math.max(
    PREFERENCE_MIN,
    Math.min(PREFERENCE_MAX, ((Number(a.preference) || 1) + (Number(b.preference) || 1)) / 2)
  );
  const edgePref = edgePreferenceValue(edgeKey(a.id, b.id));
  const prefFactor = 2.2 / pref;
  const edgeFactor = EDGE_PREFERENCE_DEFAULT / edgePref;
  // BUG-03 FIX: 100x makes inaccessible nodes prohibitively expensive so Dijkstra
  // avoids them naturally, while preserving connectivity as a last-resort fallback.
  const accessibility = (a.is_accessible === false || b.is_accessible === false) ? 100 : 1;
  return meters * prefFactor * edgeFactor * accessibility;
}

function hasPosition(node) {
  if (!node) return false;
  // Campus nodes: x/y in 800×600 map space
  if (node.placed === true &&
      Number.isFinite(Number(node.x)) &&
      Number.isFinite(Number(node.y))) return true;
  // Phase B: floor nodes — placed in SVG space (svg_x/svg_y), no campus x/y
  if (node.placed === true &&
      Number.isFinite(Number(node.svg_x)) &&
      Number.isFinite(Number(node.svg_y))) return true;
  return false;
}

function mapDistance(a, b) {
  const dx = Number(b.x) - Number(a.x);
  const dy = Number(b.y) - Number(a.y);
  return Math.sqrt(dx * dx + dy * dy);
}

// Campus-space distance only — deliberately nodeMap, not graphNode(). Floor
// segments are priced in seconds (FLOOR_TRAVEL_SECONDS_DEFAULT / per-edge
// overrides), and their coordinates are in a floor plan's own SVG user space,
// so folding them in here would add plan units to a figure that gets converted
// to metres by METERS_PER_MAP_UNIT.
function getPathDistance(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const a = nodeMap[path[i - 1]];
    const b = nodeMap[path[i]];
    if (hasPosition(a) && hasPosition(b)) total += mapDistance(a, b);
  }
  return total;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 7 — MinHeap priority queue
// ══════════════════════════════════════════════════════════════════════════════

// BUG-01 FIX: Binary min-heap for Dijkstra.
// Replaces array.sort() O(n² log n) with O((n + e) log n).
// Critical for floor-wise navigation where node count scales with floors.
class MinHeap {
  constructor() { this.h = []; }

  push(item) {
    this.h.push(item);
    let i = this.h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.h[p].d <= this.h[i].d) break;
      [this.h[p], this.h[i]] = [this.h[i], this.h[p]];
      i = p;
    }
  }

  pop() {
    const top = this.h[0];
    const last = this.h.pop();
    if (this.h.length) {
      this.h[0] = last;
      let i = 0;
      while (true) {
        let s = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < this.h.length && this.h[l].d < this.h[s].d) s = l;
        if (r < this.h.length && this.h[r].d < this.h[s].d) s = r;
        if (s === i) break;
        [this.h[s], this.h[i]] = [this.h[i], this.h[s]];
        i = s;
      }
    }
    return top;
  }

  get length() { return this.h.length; }
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 8 — Dijkstra shortest path
// ══════════════════════════════════════════════════════════════════════════════

// Resolve an id from either graph. buildUnifiedGraph() puts campus and floor
// nodes into one `graph`, but they live in two different lookup maps — a plain
// nodeMap[id] misses every floor node, which used to make the traversal below
// discard them all and left cross-floor routing permanently unreachable.
function graphNode(id) {
  return nodeMap[id] || floorNodeMap[id] || null;
}

// Which side of the graph owns an id, or null if it is free.
//
// graphNode() above resolves campus first, so a campus node sharing an id with
// a floor node shadows it completely: the floor node stays drawn on its plan
// but nothing that resolves by id can route to it, select it, or link to it.
// Creation and rename go through here so that tie can never be created — the
// two id spaces look separate but share one keyspace in `graph`.
function idOwner(id) {
  const key = String(id || '').trim();
  if (!key) return null;
  if (nodeMap[key])      return 'campus';
  if (floorNodeMap[key]) return 'floor';
  return null;
}

// Message for a refused create/rename, naming the side that holds the id — the
// conflicting node is usually not on screen, so "already exists" alone leaves
// the admin hunting for something invisible.
function idTakenMessage(id) {
  return idOwner(id) === 'floor'
    ? `A floor node already uses "${id}"`
    : `A campus node already uses "${id}"`;
}

function dijkstra(start, end, options = {}) {
  if (!hasPosition(graphNode(start)) || !hasPosition(graphNode(end))) return null;
  const accessibleOnly = options.accessibleOnly === true;
  const dist    = {};
  const prev    = {};
  const visited = new Set();

  // Floor nodes need dist/prev entries too — without them `alt < dist[v]`
  // compares against undefined, which is always false, so no floor node could
  // ever be relaxed into the path.
  NODES.forEach(n => {
    dist[n.id] = Infinity;
    prev[n.id] = null;
  });
  FLOOR_NODES.forEach(n => {
    dist[n.id] = Infinity;
    prev[n.id] = null;
  });

  dist[start] = 0;
  const queue = new MinHeap();
  queue.push({ id: start, d: 0 });

  while (queue.length) {
    const current = queue.pop();
    const u = current.id;
    if (visited.has(u)) continue;
    visited.add(u);
    if (u === end) break;

    Object.entries(graph[u] || {}).forEach(([v, w]) => {
      if (!Number.isFinite(w) || !hasPosition(graphNode(v))) return;
      if (accessibleOnly && graphNode(v)?.is_accessible === false && v !== end) return;
      const alt = dist[u] + w;
      if (alt < dist[v]) {
        dist[v] = alt;
        prev[v] = u;
        queue.push({ id: v, d: alt });
      }
    });
  }

  if (!Number.isFinite(dist[end])) return null;
  const path = [];
  let cur = end;
  while (cur) {
    path.unshift(cur);
    cur = prev[cur];
  }
  return { path, distance: getPathDistance(path), score: dist[end] };
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 9 — Node preference math
// ══════════════════════════════════════════════════════════════════════════════

// Mutates node.preference (and preference_locked/preference_floor if options.lock)
// Pure math on the node object — no DOM, no save.
function setNodePreference(node, target, options = {}) {
  if (!node) return false;
  const before  = Number(node.preference);
  const current = Number.isFinite(before) ? before : defaultPreference(node.type);
  const floor   = node.preference_locked === true
    ? clamp(Number(node.preference_floor || current), PREFERENCE_MIN, PREFERENCE_MAX)
    : PREFERENCE_MIN;
  let next = clamp(Number(target), PREFERENCE_MIN, PREFERENCE_MAX);
  if (next < floor) next = floor;
  node.preference = Number(next.toFixed(2));
  if (options.lock === true) {
    node.preference_locked = true;
    node.preference_floor  = Number(
      Math.max(Number(node.preference_floor || PREFERENCE_MIN), node.preference).toFixed(2)
    );
    node.preference = Math.max(node.preference, node.preference_floor);
  }
  return Math.abs(current - node.preference) > 0.001;
}
