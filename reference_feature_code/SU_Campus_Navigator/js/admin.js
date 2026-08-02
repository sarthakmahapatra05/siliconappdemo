// ─────────────────────────────────────────────────────────────────────────────
// admin.js — Admin CRUD operations, mode management, floor SVG file handling
//
// Dependencies : data.js, engine.js, state.js, render.js
// Consumed by  : route.js, events.js
//
// RULES FOR THIS FILE:
//   • Owns all mutations to NODES, RAW_EDGES, EDGE_SHAPES, FLOOR_SVGS
//   • Calls saveAll() + renderAll() after every mutation
//   • No route calculation (calls findRoute only indirectly via scheduleDraggedNodePreview)
//   • setMode and refreshModeBadge live here — mode is an admin concept
// ─────────────────────────────────────────────────────────────────────────────


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 1 — Mode management
// ══════════════════════════════════════════════════════════════════════════════

function setMode(next) {
  mode = next;
  if (next !== 'connection') connectionSourceId = '';
  // Same rule for the floor overlay's source, which Escape used to leave set.
  if (next !== 'floor-connection') floorConnectionSourceId = '';
  // Starting any edit takes the map tour off its timer. The sequence stays on
  // the bar so the remaining maps are still one click away, but nothing swaps
  // the plan out from under a placement, a connection or a path drag.
  if (next !== 'idle') pauseRouteTourForEdit();
  refreshModeBadge();
  el.mapArea.style.cursor = ['add-node', 'edit-path', 'route-change-start', 'route-change-build']
    .includes(next) ? 'crosshair' : '';
  renderMap();
  // Floor edge visibility is mode-dependent too (visibleFloorEdges), the same
  // way renderMap() re-derives the campus edge layer from the new mode.
  if (el.floorOverlay?.classList.contains('open')) renderFloorNodeLayer();
}

function refreshModeBadge() {
  if (mode === 'connection' && connectionSourceId) {
    el.modeBadge.textContent = `Mode: connection (${connectionSourceId})`;
    return;
  }
  if (isRouteChangeMode() && routeChangeDraft) {
    el.modeBadge.textContent = routeChangeDraft.pivot
      ? `Mode: route change (${routeChangeDraft.pivot})`
      : 'Mode: route change';
    return;
  }
  el.modeBadge.textContent = `Mode: ${mode.replace('-', ' ')}`;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 2 — Node placement
// ══════════════════════════════════════════════════════════════════════════════

function addNodeAt(pt) {
  const name = (el.newNodeName.value || '').trim();
  if (!name) { showToast('Enter a new node name first'); return; }
  if (idOwner(name)) { showToast(idTakenMessage(name)); return; }
  const nodeType = normalizeType(el.adminNodeType?.value) || 'intermediate';
  const node = {
    id:           name,
    type:         nodeType,
    preference:   clamp(Number(el.adminPreference.value) || defaultPreference(nodeType), PREFERENCE_MIN, PREFERENCE_MAX),
    is_accessible: el.adminAccessible?.checked !== false,
    x:            clamp(pt.x, 0, 800),
    y:            clamp(pt.y, 0, 600)
  };
  placeNodeAt(node, node.x, node.y);
  NODES.push(node);
  rebuildNodeMap();
  buildUnifiedGraph();
  selectedNodeId = node.id;
  el.newNodeName.value = '';
  saveAll();
  renderAll();
  setMode('idle');
  showToast('Node added');

  // Universal undo: remove the newly added node
  const snapshot = JSON.parse(JSON.stringify(node));
  pushHistory(`Add node "${name}"`,
    () => { // undo
      NODES = NODES.filter(n => n.id !== snapshot.id);
      rebuildNodeMap(); buildUnifiedGraph(); saveAll(); renderAll();
    },
    () => { // redo
      if (!nodeMap[snapshot.id]) {
        NODES.push(JSON.parse(JSON.stringify(snapshot)));
        rebuildNodeMap(); buildUnifiedGraph(); saveAll(); renderAll();
      }
    }
  );
}

function placeSelectedNodeAt(pt) {
  const node = nodeMap[selectedNodeId];
  if (!node) { showToast('Select a node first'); return; }
  // renderAll() rebuilds the node list, which deliberately clears the unplaced
  // filter. Working through a run of unplaced nodes is exactly when that filter
  // earns its keep, so it is restored afterwards — unless this was the last one,
  // in which case dropping it puts the full list back.
  const wasFiltered = adminUnplacedOnly;
  placeNodeAt(node, pt.x, pt.y);
  el.adminNodeX.value = Math.round(node.x);
  el.adminNodeY.value = Math.round(node.y);
  buildUnifiedGraph();
  saveAll();
  renderAll();
  setMode('idle');
  const remaining = NODES.filter(n => !hasPosition(n)).length;
  if (wasFiltered && remaining) {
    adminUnplacedOnly = true;
    filterAdminNodeSelect();
  }
  showToast(wasFiltered
    ? `Placed ${node.id} — ${remaining} unplaced left`
    : `Placed ${node.id}`);
}

function startAddNodeMode() {
  const name = el.newNodeName.value.trim();
  if (!name)         { showToast('Enter a new node name first'); return; }
  if (idOwner(name)) { showToast(idTakenMessage(name));          return; }
  setMode('add-node');
  showToast('Click map to place new node');
}

function startPlaceSelectedMode() {
  if (!nodeMap[selectedNodeId]) { showToast('Select a node first'); return; }
  setMode('place-selected');
  showToast(`Click map to place ${selectedNodeId}`);
}

function clearSelectedPosition() {
  const node = nodeMap[selectedNodeId];
  if (!node) return;
  delete node.x;
  delete node.y;
  node.placed        = false;
  el.adminNodeX.value = '';
  el.adminNodeY.value = '';
  buildUnifiedGraph();
  saveAll();
  clearRoute();
  renderAll();
  showToast('Node position cleared');
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 3 — Node save / rename / delete
// ══════════════════════════════════════════════════════════════════════════════

function saveNode() {
  const oldId = selectedNodeId;
  const node  = nodeMap[oldId];
  if (!node) return;
  const newId = el.adminNodeName.value.trim();
  if (!newId)                             { showToast('Name cannot be empty');    return; }
  if (newId !== oldId && idOwner(newId))  { showToast(idTakenMessage(newId));     return; }

  // Snapshot before for undo
  const before = JSON.parse(JSON.stringify(node));
  const beforeEdges = JSON.parse(JSON.stringify(RAW_EDGES));

  node.type = normalizeType(el.adminNodeType.value);
  setNodePreference(node,
    Number(el.adminPreference.value) || defaultPreference(node.type),
    { lock: node.preference_locked === true }
  );
  node.is_accessible = el.adminAccessible.checked;
  const nextX = Number(el.adminNodeX.value);
  const nextY = Number(el.adminNodeY.value);
  if (Number.isFinite(nextX) && Number.isFinite(nextY)) placeNodeAt(node, nextX, nextY);
  // Structure Groups (Option B): parent_building for ALL node types
  const parentBuilding = (el.adminParentBuilding?.value || '').trim();
  if (parentBuilding) node.parent_building = parentBuilding;
  else delete node.parent_building;
  // floor_from / floor_to only for floor-transition types
  if (isFloorTransitionType(node.type)) {
    node.floor_from = (el.adminFloorFrom?.value || '').trim().toUpperCase() || '';
    node.floor_to   = (el.adminFloorTo?.value   || '').trim().toUpperCase() || '';
  } else {
    delete node.floor_from; delete node.floor_to;
  }
  if (newId !== oldId) renameNode(oldId, newId);

  rebuildNodeMap(); normalizeEdgePreferences();
  normalizeLockedRouteConstraints(); syncEdgePreferenceFloorsFromConstraints(false);
  buildUnifiedGraph(); saveAll(); renderAll();
  showToast('Node saved');

  // Snapshot after for redo
  const after      = JSON.parse(JSON.stringify(nodeMap[newId] || node));
  const afterEdges = JSON.parse(JSON.stringify(RAW_EDGES));
  const afterId    = newId;
  pushHistory(`Save node "${newId}"`,
    () => { // undo — restore old id/fields
      const live = nodeMap[afterId];
      if (live) {
        Object.assign(live, JSON.parse(JSON.stringify(before)));
        if (afterId !== before.id) renameNode(afterId, before.id);
      }
      RAW_EDGES = JSON.parse(JSON.stringify(beforeEdges));
      invalidateEdgeCache(); rebuildNodeMap(); buildUnifiedGraph(); saveAll(); renderAll();
    },
    () => { // redo
      const live = nodeMap[before.id] || nodeMap[afterId];
      if (live) {
        Object.assign(live, JSON.parse(JSON.stringify(after)));
        if (live.id !== afterId) renameNode(live.id, afterId);
      }
      RAW_EDGES = JSON.parse(JSON.stringify(afterEdges));
      invalidateEdgeCache(); rebuildNodeMap(); buildUnifiedGraph(); saveAll(); renderAll();
    }
  );
}

function renameNode(oldId, newId) {
  const node = nodeMap[oldId];
  node.id = newId;

  // Re-key RAW_EDGES in-place
  RAW_EDGES.forEach(edge => {
    if (edge[0] === oldId) edge[0] = newId;
    if (edge[1] === oldId) edge[1] = newId;
  });
  invalidateEdgeCache();

  // Re-key EDGE_SHAPES
  const nextShapes = {};
  Object.entries(EDGE_SHAPES).forEach(([key, bends]) => {
    const [a, b] = key.split('||');
    const na = a === oldId ? newId : a;
    const nb = b === oldId ? newId : b;
    nextShapes[edgeKey(na, nb)] = bends;
  });
  EDGE_SHAPES = nextShapes;

  // Re-key EDGE_PREFERENCES
  const nextEdgePrefs = {};
  Object.entries(EDGE_PREFERENCES).forEach(([key, pref]) => {
    const [a, b] = key.split('||');
    const na = a === oldId ? newId : a;
    const nb = b === oldId ? newId : b;
    const nextKey = edgeKey(na, nb);
    if (nextKey) nextEdgePrefs[nextKey] = pref;
  });
  EDGE_PREFERENCES = nextEdgePrefs;

  // Re-key locked route constraints
  LOCKED_ROUTE_CONSTRAINTS.forEach(item => {
    item.from = item.from === oldId ? newId : item.from;
    item.to   = item.to   === oldId ? newId : item.to;
    item.path = item.path.map(id => id === oldId ? newId : id);
    item.id   = routeConstraintKey(item.from, item.to, item.accessibleOnly);
  });

  // Re-key floor SVG references
  if (FLOOR_SVGS[oldId]) {
    FLOOR_SVGS[newId] = FLOOR_SVGS[oldId];
    delete FLOOR_SVGS[oldId];
  }

  // Re-key floor nodes' campus stairwell link. Missing this was silent data
  // loss: the link still held the old id, so buildUnifiedGraph() stopped
  // emitting the campus↔floor transition edge and routes quietly refused to
  // enter the building — and the next save of that floor node overwrote the
  // stale link with '', losing it for good.
  FLOOR_NODES.forEach(n => {
    if (n.entry_node === oldId) n.entry_node = newId;
  });

  // FIX 7: keep selectedEdgeKey valid after rename
  if (selectedEdgeKey) {
    const [a, b] = selectedEdgeKey.split('||');
    const na = a === oldId ? newId : a;
    const nb = b === oldId ? newId : b;
    selectedEdgeKey = edgeKey(na, nb) || selectedEdgeKey;
  }

  if (connectionSourceId === oldId) connectionSourceId = newId;
  refreshModeBadge();
  selectedNodeId = newId;
}

function deleteNode() {
  const id   = selectedNodeId;
  const node = nodeMap[id];
  if (!node) return;
  if (!confirm(
    `Delete "${id}"?\n\nThis will also remove all its connections and ` +
    `floor SVG references. This cannot be undone.`
  )) return;

  // Snapshot everything before deletion for undo
  const snapNode    = JSON.parse(JSON.stringify(node));
  const snapEdges   = JSON.parse(JSON.stringify(RAW_EDGES));
  const snapShapes  = JSON.parse(JSON.stringify(EDGE_SHAPES));
  const snapEPrefs  = JSON.parse(JSON.stringify(EDGE_PREFERENCES));
  const snapLocked  = JSON.parse(JSON.stringify(LOCKED_ROUTE_CONSTRAINTS));

  setMode('idle');
  const keysToRemove = new Set();
  RAW_EDGES = RAW_EDGES.filter(([a, b]) => {
    if (a === id || b === id) { keysToRemove.add(edgeKey(a, b)); return false; }
    return true;
  });
  invalidateEdgeCache();
  keysToRemove.forEach(key => { delete EDGE_SHAPES[key]; delete EDGE_PREFERENCES[key]; });
  LOCKED_ROUTE_CONSTRAINTS = LOCKED_ROUTE_CONSTRAINTS.filter(item => !item.path.includes(id));
  delete FLOOR_SVGS[id];
  NODES = NODES.filter(n => n.id !== id);
  selectedNodeId = NODES[0]?.id || '';
  rebuildNodeMap(); buildUnifiedGraph(); saveAll(); renderAll();
  if (!selectedNodeId) {
    el.adminNodeName.value = ''; el.adminNodeX.value = '';
    el.adminNodeY.value    = ''; el.adminPreference.value = '';
    el.connectionList.innerHTML = '';
  }
  clearRoute();
  showToast(`Deleted "${id}"`);

  pushHistory(`Delete node "${id}"`,
    () => { // undo — restore node + edges + shapes + prefs + locked
      if (!nodeMap[snapNode.id]) NODES.push(JSON.parse(JSON.stringify(snapNode)));
      RAW_EDGES              = JSON.parse(JSON.stringify(snapEdges));
      EDGE_SHAPES            = JSON.parse(JSON.stringify(snapShapes));
      EDGE_PREFERENCES       = JSON.parse(JSON.stringify(snapEPrefs));
      LOCKED_ROUTE_CONSTRAINTS = JSON.parse(JSON.stringify(snapLocked));
      invalidateEdgeCache(); rebuildNodeMap(); buildUnifiedGraph(); saveAll(); renderAll();
    },
    () => { // redo — re-delete
      NODES = NODES.filter(n => n.id !== snapNode.id);
      RAW_EDGES = RAW_EDGES.filter(([a, b]) => a !== snapNode.id && b !== snapNode.id);
      invalidateEdgeCache(); rebuildNodeMap(); buildUnifiedGraph(); saveAll(); renderAll();
    }
  );
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 4 — Edge CRUD
// ══════════════════════════════════════════════════════════════════════════════

function hasEdge(a, b) {
  const key = edgeKey(a, b);
  if (!key) return false;
  return RAW_EDGES.some(([x, y]) => edgeKey(x, y) === key);
}

function addEdge(a, b) {
  const key = edgeKey(a, b);
  if (!key || hasEdge(a, b)) return false;
  RAW_EDGES.push(key.split('||'));
  invalidateEdgeCache();
  pushHistory(`Add edge ${a} ↔ ${b}`,
    () => {
      RAW_EDGES = RAW_EDGES.filter(([x, y]) => edgeKey(x, y) !== key);
      invalidateEdgeCache(); buildUnifiedGraph(); saveAll(); populateEdgeSelect(); renderConnectionList(); renderMap();
    },
    () => {
      if (!hasEdge(a, b)) { RAW_EDGES.push(key.split('||')); invalidateEdgeCache(); }
      buildUnifiedGraph(); saveAll(); populateEdgeSelect(); renderConnectionList(); renderMap();
    }
  );
  return true;
}

function removeEdge(a, b) {
  const key        = edgeKey(a, b);
  const len        = RAW_EDGES.length;
  const snapShapes = JSON.parse(JSON.stringify(EDGE_SHAPES[key]      || []));
  const snapPref   = JSON.parse(JSON.stringify(EDGE_PREFERENCES[key] || null));
  const snapLocked = JSON.parse(JSON.stringify(LOCKED_ROUTE_CONSTRAINTS));
  RAW_EDGES = RAW_EDGES.filter(([x, y]) => edgeKey(x, y) !== key);
  delete EDGE_SHAPES[key];
  delete EDGE_PREFERENCES[key];
  LOCKED_ROUTE_CONSTRAINTS = LOCKED_ROUTE_CONSTRAINTS
    .filter(item => !pathEdgeKeys(item.path).includes(key));
  invalidateEdgeCache();
  pushHistory(`Remove edge ${a} ↔ ${b}`,
    () => {
      if (!hasEdge(a, b)) RAW_EDGES.push(key.split('||'));
      if (snapShapes.length)   EDGE_SHAPES[key]      = JSON.parse(JSON.stringify(snapShapes));
      if (snapPref)            EDGE_PREFERENCES[key] = JSON.parse(JSON.stringify(snapPref));
      LOCKED_ROUTE_CONSTRAINTS = JSON.parse(JSON.stringify(snapLocked));
      invalidateEdgeCache(); buildUnifiedGraph(); saveAll(); populateEdgeSelect(); renderConnectionList(); renderMap();
    },
    () => {
      RAW_EDGES = RAW_EDGES.filter(([x, y]) => edgeKey(x, y) !== key);
      delete EDGE_SHAPES[key]; delete EDGE_PREFERENCES[key];
      invalidateEdgeCache(); buildUnifiedGraph(); saveAll(); populateEdgeSelect(); renderConnectionList(); renderMap();
    }
  );
  return RAW_EDGES.length !== len;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 5 — Connection mode
// ══════════════════════════════════════════════════════════════════════════════

function startConnectionMode() {
  const entering = mode !== 'connection';
  if (entering) {
    if (!nodeMap[selectedNodeId]) { showToast('Select a source node first'); return; }
    connectionSourceId = selectedNodeId;
  }
  setMode(entering ? 'connection' : 'idle');
  if (entering) showToast(`Source: ${connectionSourceId}. Click target node(s) to toggle links.`);
  else showToast('Connection editing stopped');
}

function handleConnectionTarget(targetId) {
  if (!targetId || !nodeMap[targetId]) return;
  if (!connectionSourceId || !nodeMap[connectionSourceId]) {
    connectionSourceId = selectedNodeId && nodeMap[selectedNodeId] ? selectedNodeId : targetId;
    selectedNodeId     = connectionSourceId;
    loadAdminNode(connectionSourceId);
  }
  if (targetId === connectionSourceId) {
    showToast('Select a different target node');
    return;
  }
  toggleConnection(targetId);
}

function toggleConnection(targetId) {
  const sourceId = connectionSourceId || selectedNodeId;
  if (!sourceId || !nodeMap[sourceId] || targetId === sourceId) return;
  const removed = hasEdge(sourceId, targetId);
  if (removed) removeEdge(sourceId, targetId);
  else addEdge(sourceId, targetId);
  selectedNodeId = sourceId;
  buildUnifiedGraph();
  saveAll();
  populateEdgeSelect();
  renderConnectionList();
  renderMap();
  showToast(removed ? 'Connection removed' : 'Connection added');
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 6 — Path shape editor
// ══════════════════════════════════════════════════════════════════════════════

function startPathMode() {
  selectedEdgeKey = el.edgeSelect.value;
  if (!selectedEdgeKey) { showToast('No edge selected'); return; }
  const entering = mode !== 'edit-path';
  setMode(entering ? 'edit-path' : 'idle');
  showToast(entering ? 'Click map to add bend points' : 'Path editing stopped');
}

function addBendPoint(pt) {
  if (!selectedEdgeKey) return;
  if (!EDGE_SHAPES[selectedEdgeKey]) EDGE_SHAPES[selectedEdgeKey] = [];
  const key   = selectedEdgeKey;
  const point = { x: clamp(pt.x, 0, 800), y: clamp(pt.y, 0, 600) };
  const index = EDGE_SHAPES[key].length;
  EDGE_SHAPES[key].push(point);
  saveAll(); renderMap();
  pushHistory(`Add bend on ${key}`,
    () => {
      if (EDGE_SHAPES[key]) {
        EDGE_SHAPES[key].splice(index, 1);
        if (!EDGE_SHAPES[key].length) delete EDGE_SHAPES[key];
      }
      saveAll(); renderMap();
    },
    () => {
      if (!EDGE_SHAPES[key]) EDGE_SHAPES[key] = [];
      EDGE_SHAPES[key].splice(index, 0, { ...point });
      saveAll(); renderMap();
    }
  );
}

// undoBend now delegates to the universal history system
function undoBend() { historyUndo(); }

function clearShape() {
  if (!selectedEdgeKey) return;
  const key  = selectedEdgeKey;
  const snap = JSON.parse(JSON.stringify(EDGE_SHAPES[key] || []));
  delete EDGE_SHAPES[key];
  saveAll(); renderMap();
  showToast('Path shape cleared');
  pushHistory(`Clear shape on ${key}`,
    () => { if (snap.length) EDGE_SHAPES[key] = JSON.parse(JSON.stringify(snap)); saveAll(); renderMap(); },
    () => { delete EDGE_SHAPES[key]; saveAll(); renderMap(); }
  );
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 7 — Structure groups (stub — disabled in current version)
// ══════════════════════════════════════════════════════════════════════════════

// Structure Groups: implemented via Option (b) — building-entry nodes with parent_building.
// These stubs are no-ops; see tryOpenBuildingLink() in render.js.
function saveStructureGroup()  { /* no-op — replaced by parent_building on campus nodes */ }
function deleteSelectedGroup() { /* no-op — replaced by parent_building on campus nodes */ }
function selectGroup(id)       { void id; }


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 7a — Node types (registry overrides)
//
// Edits the node type registry that NODE_TYPE_DEFAULTS in data.js ships as a
// default. Only the difference from the default is stored in
// NODE_TYPE_OVERRIDES, so a later change to data.js still reaches anyone who
// never customised that type — same rule as the building registry below.
//
// Every commit goes through applyNodeTypes(), which is also the undo/redo unit:
// a type edit can move nodes between types, so undo has to restore both.
// ══════════════════════════════════════════════════════════════════════════════

// A type id is stored verbatim on every node and exported to XLSX, so it is
// kept to the same shape the built-ins use.
function normalizeNodeTypeId(raw) {
  return String(raw || '').trim().toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, NODE_TYPE_ID_MAX);
}

// Commits a registry + node-type-assignment pair and refreshes everything that
// reads either. Taking both together is what makes a delete-with-reassignment
// a single undoable step.
function applyNodeTypes(overrides, assignments) {
  NODE_TYPE_OVERRIDES = JSON.parse(JSON.stringify(overrides));
  rebuildNodeTypes();
  if (assignments) {
    NODES.forEach(n       => { if (assignments[n.id] != null) n.type = assignments[n.id]; });
    FLOOR_NODES.forEach(n => { if (assignments[n.id] != null) n.type = assignments[n.id]; });
  }
  // A type's preference is the default for new nodes, not a live override, so
  // existing node preferences are deliberately left alone here.
  buildUnifiedGraph();
  saveAll();
  renderAll();
  // renderAll() rebuilds the dropdowns but not the step list, and a type that
  // became a connector drops out of both — re-resolve so the route on screen is
  // described in terms of the types that now exist.
  refreshActiveRoute();
}

// Add (nodeTypeEditing === '') or update an existing type from the panel form.
function saveNodeType() {
  const editing = nodeTypeEditing;
  const id      = editing || normalizeNodeTypeId(el.nodeTypeId?.value);
  if (!id) {
    showToast('Enter a type id — lowercase letters, digits, underscore');
    return;
  }
  if (!editing && VALID_TYPES.has(id)) {
    showToast(`Type "${id}" already exists — edit it instead`);
    return;
  }
  const base = NODE_TYPE_DEFAULTS[id];
  const spec = normalizeNodeTypeSpec(id, {
    label:           el.nodeTypeLabel?.value || id,
    color:           el.nodeTypeColor?.value,
    preference:      el.nodeTypePreference?.value,
    connector:       el.nodeTypeConnector?.checked  === true,
    floorTransition: el.nodeTypeTransition?.checked === true,
    legend:          el.nodeTypeLegend?.checked     === true
  });

  const nextOverrides = JSON.parse(JSON.stringify(NODE_TYPE_OVERRIDES));
  const stored = {
    label:           spec.label,
    color:           spec.color,
    preference:      spec.preference,
    connector:       spec.connector,
    floorTransition: spec.floorTransition,
    legend:          spec.legend
  };
  // A built-in edited back to its shipped values drops out of the overrides
  // rather than freezing today's defaults into this install's storage.
  const matchesDefault = base && Object.entries(stored)
    .every(([k, v]) => v === normalizeNodeTypeSpec(id, base)[k]);
  if (matchesDefault) delete nextOverrides[id];
  else nextOverrides[id] = stored;

  const prevOverrides = JSON.parse(JSON.stringify(NODE_TYPE_OVERRIDES));
  pushHistory(editing ? `Edit node type "${id}"` : `Add node type "${id}"`,
    () => { applyNodeTypes(prevOverrides, null); loadNodeTypeForm(''); },
    () => { applyNodeTypes(nextOverrides, null); loadNodeTypeForm(''); });
  applyNodeTypes(nextOverrides, null);
  loadNodeTypeForm('');
  showToast(editing ? `Type "${id}" saved` : `Type "${id}" added`);
}

// Opens the reassignment row. Nothing is deleted until it is confirmed.
function startDeleteNodeType(id) {
  const spec = nodeTypeSpec(id);
  if (!spec) return;
  if (spec.locked) {
    showToast(`"${id}" carries routing behaviour and cannot be deleted`);
    return;
  }
  nodeTypeDeleting = id;
  if (nodeTypeEditing === id) loadNodeTypeForm('');
  renderNodeTypePanel();
}

function cancelDeleteNodeType() {
  nodeTypeDeleting = '';
  renderNodeTypePanel();
}

// Deletes the type and moves every node carrying it onto the replacement. The
// two happen together: leaving a node on a type the registry no longer knows
// would make normalizeType() demote it to intermediate on the next load, which
// is exactly the silent data loss that warning exists to prevent.
function confirmDeleteNodeType() {
  const id = nodeTypeDeleting;
  if (!id) return;
  const replacement = el.nodeTypeReassign?.value || 'intermediate';
  if (!VALID_TYPES.has(replacement) || replacement === id) {
    showToast('Pick a replacement type first');
    return;
  }

  const affected = [
    ...NODES.filter(n => n.type === id),
    ...FLOOR_NODES.filter(n => n.type === id)
  ];
  const nextAssign = {};
  const prevAssign = {};
  affected.forEach(n => { nextAssign[n.id] = replacement; prevAssign[n.id] = id; });

  const prevOverrides = JSON.parse(JSON.stringify(NODE_TYPE_OVERRIDES));
  const nextOverrides = JSON.parse(JSON.stringify(NODE_TYPE_OVERRIDES));
  // A built-in is removed with a tombstone; a custom type just drops out.
  if (NODE_TYPE_DEFAULTS[id]) nextOverrides[id] = { deleted: true };
  else delete nextOverrides[id];

  pushHistory(`Delete node type "${id}"`,
    // Undo restores the type first, so the nodes have somewhere valid to go back to.
    () => { applyNodeTypes(prevOverrides, prevAssign); loadNodeTypeForm(''); },
    () => { applyNodeTypes(nextOverrides, nextAssign); loadNodeTypeForm(''); });

  nodeTypeDeleting = '';
  applyNodeTypes(nextOverrides, nextAssign);
  loadNodeTypeForm('');
  showToast(affected.length
    ? `Type "${id}" deleted — ${affected.length} node${affected.length === 1 ? '' : 's'} moved to "${replacement}"`
    : `Type "${id}" deleted`);
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 7b — Floor Plan Mapping (building registry overrides)
//
// Edits the building → floor-plan link that BUILDINGS in data.js ships as a
// default. Everything here mutates registryDraft, a deep copy; only
// saveFloorRegistry() commits it to FLOOR_REGISTRY_OVERRIDES and rebuilds
// FLOOR_SVGS, so a half-typed path never reaches the overlay.
// ══════════════════════════════════════════════════════════════════════════════

function ensureRegistryDraft() {
  if (!registryDraft) {
    registryDraft = JSON.parse(JSON.stringify(effectiveBuildingRegistry()));
  }
  return registryDraft;
}

function draftBuilding() {
  const draft = ensureRegistryDraft();
  if (!draft[registrySelected]) {
    draft[registrySelected] = { nodes: [], defaultFloor: '', floors: [] };
  }
  const spec = draft[registrySelected];
  if (!Array.isArray(spec.nodes))  spec.nodes  = [];
  if (!Array.isArray(spec.floors)) spec.floors = [];
  return spec;
}

function selectRegistryBuilding(name) {
  registrySelected = name;
  renderFloorRegistryPanel();
}

function addRegistryBuilding() {
  const name = (el.regNewBuildingName?.value || '').trim();
  if (!name) { showToast('Enter a building name'); return; }
  const draft = ensureRegistryDraft();
  if (draft[name]) { showToast('That building already exists'); return; }
  draft[name] = { nodes: [], defaultFloor: '', floors: [] };
  registrySelected = name;
  if (el.regNewBuildingName) el.regNewBuildingName.value = '';
  renderFloorRegistryPanel();
}

function linkRegistryNode(id) {
  if (!id) return;
  const spec = draftBuilding();
  if (spec.nodes.includes(id)) { showToast('Already linked'); return; }
  spec.nodes.push(id);
  renderFloorRegistryPanel();
}

function unlinkRegistryNode(id) {
  const spec = draftBuilding();
  spec.nodes = spec.nodes.filter(x => x !== id);
  renderFloorRegistryPanel();
}

function addRegistryFloor() {
  const id = (el.regNewFloorId?.value || '').trim().toUpperCase();
  if (!id) { showToast('Enter a floor name, e.g. 6F'); return; }
  const spec = draftBuilding();
  if (spec.floors.some(f => String(f.id).toUpperCase() === id)) {
    showToast('That floor already exists'); return;
  }
  spec.floors.push({ id, wings: [{ name: 'Plan', path: '' }] });
  if (el.regNewFloorId) el.regNewFloorId.value = '';
  renderFloorRegistryPanel();
}

function removeRegistryFloor(index) {
  const spec = draftBuilding();
  const gone = spec.floors[index];
  if (!gone) return;
  const orphans = FLOOR_NODES.filter(
    n => n.building === registrySelected && n.floor === gone.id).length;
  if (orphans && !confirm(
    `Remove floor "${gone.id}"?\n\n${orphans} floor node(s) placed on it will ` +
    `stay in the data but become unreachable until the floor is added back.`
  )) return;
  spec.floors.splice(index, 1);
  renderFloorRegistryPanel();
}

function moveRegistryFloor(index, delta) {
  const spec   = draftBuilding();
  const target = index + delta;
  if (target < 0 || target >= spec.floors.length) return;
  const [item] = spec.floors.splice(index, 1);
  spec.floors.splice(target, 0, item);
  renderFloorRegistryPanel();
}

function renameRegistryFloor(index, nextId) {
  const spec  = draftBuilding();
  const floor = spec.floors[index];
  if (!floor) return;
  floor.id = String(nextId || '').trim().toUpperCase();
}

function addRegistryWing(index) {
  const spec  = draftBuilding();
  const floor = spec.floors[index];
  if (!floor) return;
  if (!Array.isArray(floor.wings)) floor.wings = [];
  floor.wings.push({ name: `Wing ${floor.wings.length + 1}`, path: '' });
  renderFloorRegistryPanel();
}

function removeRegistryWing(floorIndex, wingIndex) {
  const spec  = draftBuilding();
  const floor = spec.floors[floorIndex];
  if (!floor || !Array.isArray(floor.wings)) return;
  floor.wings.splice(wingIndex, 1);
  renderFloorRegistryPanel();
}

function setRegistryWingPath(floorIndex, wingIndex, path) {
  const spec  = draftBuilding();
  const wing  = spec.floors[floorIndex]?.wings?.[wingIndex];
  if (!wing) return;
  wing.path = String(path || '').trim();
  // Name the wing after its file so the floor subtitle reads sensibly
  if (wing.path) {
    wing.name = wing.path.split('/').pop().replace(/\.svg$/i, '');
  }
}

function setFloorPermission(building, isPublic) {
  if (!building) return;
  if (!FLOOR_PERMISSIONS[building]) FLOOR_PERMISSIONS[building] = {};
  FLOOR_PERMISSIONS[building].public = isPublic === true;
  saveAll();
  showToast(`${building}: floor plans ${isPublic ? 'visible to guests' : 'restricted'}`);
}

// Commits the draft. Only buildings that actually differ from the shipped
// BUILDINGS default are stored, so a future edit to data.js still reaches
// anyone who never customised that building.
function saveFloorRegistry() {
  if (!registryDraft) { showToast('No changes to save'); return; }

  const invalid = [];
  Object.entries(registryDraft).forEach(([building, spec]) => {
    (spec.floors || []).forEach(f => {
      const wings = (f.wings || []).filter(w => w.path);
      if (!f.id)        invalid.push(`${building}: a floor has no name`);
      else if (!wings.length) invalid.push(`${building} ${f.id}: no plan file`);
    });
  });
  if (invalid.length) {
    showPopup('Mapping Incomplete', invalid.slice(0, 4).join('<br>'), 4200);
    return;
  }

  const prevOverrides = JSON.parse(JSON.stringify(FLOOR_REGISTRY_OVERRIDES));
  const nextOverrides = {};
  Object.entries(registryDraft).forEach(([building, spec]) => {
    if (JSON.stringify(spec) !== JSON.stringify(BUILDINGS[building])) {
      nextOverrides[building] = spec;
    }
  });

  const apply = overrides => {
    FLOOR_REGISTRY_OVERRIDES = JSON.parse(JSON.stringify(overrides));
    registryDraft = null;
    seedFloorAssets();
    saveAll();
    buildUnifiedGraph();
    renderAll();
    renderFloorRegistryPanel();
    // The open overlay may now point at a floor that no longer exists
    if (floorOverlayBuilding) renderFloorTabs(floorOverlayBuilding, floorOverlayFloor);
  };

  pushHistory('Edit floor plan mapping',
    () => apply(prevOverrides),
    () => apply(nextOverrides));
  apply(nextOverrides);
  showToast('Floor plan mapping saved');
}

function resetFloorRegistry() {
  if (!confirm(
    'Reset the floor plan mapping for every building back to the shipped ' +
    'default?\n\nFloor nodes and connections are not touched.'
  )) return;
  const prevOverrides = JSON.parse(JSON.stringify(FLOOR_REGISTRY_OVERRIDES));
  const apply = overrides => {
    FLOOR_REGISTRY_OVERRIDES = JSON.parse(JSON.stringify(overrides));
    registryDraft = null;
    seedFloorAssets();
    saveAll();
    buildUnifiedGraph();
    renderAll();
    renderFloorRegistryPanel();
  };
  pushHistory('Reset floor plan mapping',
    () => apply(prevOverrides),
    () => apply({}));
  apply({});
  showToast('Floor plan mapping reset to default');
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 8 — Floor-wise node CRUD (Phase A)
// ══════════════════════════════════════════════════════════════════════════════

// Persist a floor node/edge change, fold it into the routing graph AND republish
// it to everything that lists or uses floor nodes.
//
// buildUnifiedGraph() is what puts floor nodes and their edges into `graph`;
// without it a node you just placed and connected is invisible to dijkstra
// until the next full reload, so a freshly drawn floor simply cannot be routed
// through. Every mutation of FLOOR_NODES / FLOOR_EDGES — including the undo and
// redo closures, which mutate just as much as the forward path — goes through
// here.
//
// The graph was only ever half the job. The Route Planner's dropdowns and the
// Find Location list are built from FLOOR_NODES too, and nothing rebuilt them:
// a node added in the Floor Plan Editor could be routed *through* but never
// selected as an endpoint until a full renderAll() happened to run, and a
// deleted one stayed selectable. refreshActiveRoute() closes the same gap for a
// route already on screen.
//
// options.renamedFrom / options.renamedTo — a save that changed a node's id.
// Handled before the dropdowns are rebuilt so a selected endpoint follows the
// rename instead of emptying.
function commitFloorChange(options = {}) {
  rebuildFloorNodeMap();
  buildUnifiedGraph();
  saveAll();
  if (options.renamedFrom && options.renamedTo) {
    retargetRouteEndpoint(options.renamedFrom, options.renamedTo);
  }
  populateRouteSelects();
  populateSearchList();
  refreshActiveRoute();
}

function startFloorAddNodeMode() {
  if (currentView !== 'admin') { showToast('Switch to Admin view first'); return; }
  // Validate before entering the mode, the way startAddNodeMode() does on the
  // campus side. Letting someone enter placement mode and only complaining
  // after they had aimed and clicked was the worse order.
  const name = (el.floorNewNodeName?.value || '').trim();
  if (!floorOverlayBuilding || !floorOverlayFloor) {
    showToast('Open a floor plan first — Admin → Floor Plan Editor → Open Floor Plan');
    return;
  }
  if (!name) {
    showToast('Type a name under Floor Nodes first, then press Add Node');
    return;
  }
  const id = `${floorOverlayBuilding} / ${floorOverlayFloor} / ${name}`;
  if (idOwner(id)) { showToast(idTakenMessage(id)); return; }

  setMode('floor-add-node');
  if (el.floorModeBadge) {
    el.floorModeBadge.style.display = 'block';
    el.floorModeBadge.textContent   = `Floor Mode: click to place "${name}"`;
  }
  showToast(`Click the plan to place "${name}" on ${floorOverlayFloor}`);
}

function startFloorConnectionMode() {
  if (currentView !== 'admin') return;
  const entering = mode !== 'floor-connection';
  setMode(entering ? 'floor-connection' : 'idle');
  // setMode clears the source, so this has to follow it.
  floorConnectionSourceId = entering && floorNodeMap[selectedFloorNodeId]
    ? selectedFloorNodeId
    : '';
  refreshFloorConnectionBadge();
  if (!entering) { showToast('Floor connection mode off'); return; }
  showToast(floorConnectionSourceId
    ? `Source: ${floorNodeLabel(floorConnectionSourceId)}. Click a target node.`
    : 'Click a node to pick the source, then click targets.');
}

function floorNodeLabel(id) {
  return floorNodeMap[id]?.label || id;
}

// The source node is the one piece of state you cannot read off the plan, so it
// goes in the overlay's badge — the campus mode badge does the same.
function refreshFloorConnectionBadge() {
  if (!el.floorModeBadge) return;
  if (mode !== 'floor-connection') { el.floorModeBadge.style.display = 'none'; return; }
  el.floorModeBadge.style.display = 'block';
  el.floorModeBadge.textContent = floorNodeMap[floorConnectionSourceId]
    ? `Floor Mode: connect from ${floorNodeLabel(floorConnectionSourceId)}`
    : 'Floor Mode: click a node to pick the source';
}

// Counterpart of handleConnectionTarget() on the campus side. Without it the
// mode was a dead end: entering with nothing selected left the source empty,
// toggleFloorConnection() returned silently on every click, and because
// connection clicks skip loadFloorNodeEditor() there was no way to pick a
// source from inside the mode. The first click now adopts one.
function handleFloorConnectionTarget(targetId) {
  if (!targetId || !floorNodeMap[targetId]) return;

  if (!floorNodeMap[floorConnectionSourceId]) {
    floorConnectionSourceId = floorNodeMap[selectedFloorNodeId] ? selectedFloorNodeId : targetId;
    selectedFloorNodeId     = floorConnectionSourceId;
    loadFloorNodeEditor(floorConnectionSourceId);
    renderFloorNodeLayer();
    refreshFloorConnectionBadge();
    if (floorConnectionSourceId === targetId) {
      showToast(`Source: ${floorNodeLabel(targetId)}. Click a target node.`);
      return;
    }
  }

  if (targetId === floorConnectionSourceId) {
    showToast('Select a different target node');
    return;
  }
  toggleFloorConnection(targetId);
}

// ── Floor path shape editing ─────────────────────────────────────────────────
// Floor counterparts of startPathMode / addBendPoint / clearShape. Bend points
// go into FLOOR_EDGE_SHAPES_FLOOR in the plan's own SVG user space, keyed by the
// canonical floorEdgeKey so the two directions of an edge share one shape.

function startFloorPathMode() {
  if (currentView !== 'admin') { showToast('Switch to Admin view first'); return; }
  selectedFloorEdgeKey = el.floorEdgeSelect?.value || '';
  if (!selectedFloorEdgeKey) {
    showToast('Pick a connection under Floor Path Shape first');
    return;
  }
  const entering = mode !== 'floor-edit-path';
  setMode(entering ? 'floor-edit-path' : 'idle');
  if (el.floorModeBadge) {
    el.floorModeBadge.style.display = entering ? 'block' : 'none';
    el.floorModeBadge.textContent   = 'Floor Mode: Click to add bend point';
  }
  showToast(entering
    ? 'Click the plan to add bend points · drag the yellow handles to refine'
    : 'Path editing stopped');
  renderFloorNodeLayer();
}

function addFloorBendPoint(pt) {
  if (!selectedFloorEdgeKey) return;
  const key = selectedFloorEdgeKey;
  const { w, h } = floorViewSize(floorOverlayBuilding, floorOverlayFloor);
  const point = { x: Math.round(clamp(pt.x, 0, w)), y: Math.round(clamp(pt.y, 0, h)) };

  if (!FLOOR_EDGE_SHAPES_FLOOR[key]) FLOOR_EDGE_SHAPES_FLOOR[key] = [];
  // Insert at the point along the path the click is nearest to, so bends added
  // out of order still produce a sane polyline instead of a zig-zag.
  const index = nearestFloorBendSlot(key, point);
  FLOOR_EDGE_SHAPES_FLOOR[key].splice(index, 0, point);
  saveAll(); renderFloorNodeLayer(); renderFloorEdgeSelect();

  pushHistory(`Add bend on floor edge ${key}`,
    () => {
      if (FLOOR_EDGE_SHAPES_FLOOR[key]) {
        FLOOR_EDGE_SHAPES_FLOOR[key].splice(index, 1);
        if (!FLOOR_EDGE_SHAPES_FLOOR[key].length) delete FLOOR_EDGE_SHAPES_FLOOR[key];
      }
      saveAll(); renderFloorNodeLayer(); renderFloorEdgeSelect();
    },
    () => {
      if (!FLOOR_EDGE_SHAPES_FLOOR[key]) FLOOR_EDGE_SHAPES_FLOOR[key] = [];
      FLOOR_EDGE_SHAPES_FLOOR[key].splice(index, 0, { ...point });
      saveAll(); renderFloorNodeLayer(); renderFloorEdgeSelect();
    }
  );
}

// Which gap in the existing polyline the new bend belongs in: the segment whose
// midpoint is closest to it. Appending blindly is what makes a second bend added
// near the start of a path double back on itself.
function nearestFloorBendSlot(key, point) {
  const [a, b] = key.split('||');
  const pts = floorEdgePoints(a, b);
  if (pts.length < 2) return (FLOOR_EDGE_SHAPES_FLOOR[key] || []).length;
  let best = 0, bestD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2;
    const my = (pts[i].y + pts[i + 1].y) / 2;
    const d  = Math.hypot(mx - point.x, my - point.y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;   // segment i sits between bend i-1 and bend i, so insert at i
}

// Called once when a bend handle drag finishes. The drag itself mutated the
// point in place for a smooth preview; this is what persists it and files the
// single undo entry for the whole gesture.
function commitFloorBendDrag(drag) {
  const key = selectedFloorEdgeKey;
  const bend = (FLOOR_EDGE_SHAPES_FLOOR[key] || [])[drag.index];
  if (!bend) { renderFloorNodeLayer(); return; }
  const afterX = bend.x, afterY = bend.y;
  const { index, origX, origY } = drag;

  saveAll(); renderFloorNodeLayer();

  pushHistory(`Move bend on floor edge ${key}`,
    () => {
      const live = (FLOOR_EDGE_SHAPES_FLOOR[key] || [])[index];
      if (live) { live.x = origX; live.y = origY; }
      saveAll(); renderFloorNodeLayer();
    },
    () => {
      const live = (FLOOR_EDGE_SHAPES_FLOOR[key] || [])[index];
      if (live) { live.x = afterX; live.y = afterY; }
      saveAll(); renderFloorNodeLayer();
    }
  );
}

function clearFloorShape() {
  const key = selectedFloorEdgeKey || el.floorEdgeSelect?.value || '';
  if (!key) { showToast('Pick a connection under Floor Path Shape first'); return; }
  if (!FLOOR_EDGE_SHAPES_FLOOR[key]?.length) {
    showToast('That connection runs straight already — no bends to clear');
    return;
  }
  const snap = JSON.parse(JSON.stringify(FLOOR_EDGE_SHAPES_FLOOR[key]));
  delete FLOOR_EDGE_SHAPES_FLOOR[key];
  saveAll(); renderFloorNodeLayer(); renderFloorEdgeSelect();
  showToast('Floor path shape cleared');
  pushHistory(`Clear shape on floor edge ${key}`,
    () => {
      FLOOR_EDGE_SHAPES_FLOOR[key] = JSON.parse(JSON.stringify(snap));
      saveAll(); renderFloorNodeLayer(); renderFloorEdgeSelect();
    },
    () => {
      delete FLOOR_EDGE_SHAPES_FLOOR[key];
      saveAll(); renderFloorNodeLayer(); renderFloorEdgeSelect();
    }
  );
}

// Called when user clicks on the floor overlay in floor-add-node mode
function addFloorNodeAt(pt) {
  const name     = (el.floorNewNodeName?.value || '').trim();
  const building = floorOverlayBuilding;
  const floor    = floorOverlayFloor;
  if (!name) { showToast('Type a name under Floor Nodes first, then press Add Node'); return; }
  if (!building || !floor) {
    showToast('Open a floor plan first — Admin → Floor Plan Editor → Open Floor Plan');
    return;
  }

  const id = `${building} / ${floor} / ${name}`;
  if (idOwner(id)) { showToast(idTakenMessage(id)); return; }

  // The type default has to follow the type actually chosen — hardcoding
  // academic's gave a new stairwell or path node the wrong routing weight.
  const nodeType = normalizeType(el.floorNewNodeType?.value) || 'academic';
  const node = {
    id,
    building,
    floor,
    label:        name,
    type:         nodeType,
    svg_x:        Math.round(pt.x),
    svg_y:        Math.round(pt.y),
    is_accessible: el.floorNewNodeAccessible?.checked !== false,
    preference:   defaultPreference(nodeType),
    placed:       true
  };

  const snap = JSON.parse(JSON.stringify(node));
  FLOOR_NODES.push(node);
  selectedFloorNodeId = id;
  if (el.floorNewNodeName) el.floorNewNodeName.value = '';
  commitFloorChange();
  renderFloorNodeLayer();
  loadFloorNodeEditor(id);
  setMode('idle');
  if (el.floorModeBadge) el.floorModeBadge.style.display = 'none';
  showToast(`Added "${name}" on ${floor} — it is selected below for editing`);

  pushHistory(`Add floor node "${name}"`,
    () => {
      FLOOR_NODES = FLOOR_NODES.filter(n => n.id !== snap.id);
      commitFloorChange(); renderFloorNodeLayer();
      if (selectedFloorNodeId === snap.id) { selectedFloorNodeId = ''; hideFloorNodeEditor(); }
    },
    () => {
      if (!floorNodeMap[snap.id]) {
        FLOOR_NODES.push(JSON.parse(JSON.stringify(snap)));
        commitFloorChange(); renderFloorNodeLayer();
      }
    }
  );
}

// Load the selected floor node's fields into the editor panel
// Anything keyed by floorEdgeKey has the node ids baked into the key, so a
// rename has to rewrite those keys or the edge's cost and bends silently detach
// from the edge. Same job renameNode() does for EDGE_SHAPES on the campus side.
function rekeyFloorEdgeMaps(oldId, newId) {
  const remap = map => {
    const next = {};
    Object.entries(map).forEach(([key, val]) => {
      const [a, b] = key.split('||');
      const nextKey = floorEdgeKey(a === oldId ? newId : a, b === oldId ? newId : b);
      if (nextKey) next[nextKey] = val;
    });
    return next;
  };
  FLOOR_EDGE_COSTS        = remap(FLOOR_EDGE_COSTS);
  FLOOR_EDGE_SHAPES_FLOOR = remap(FLOOR_EDGE_SHAPES_FLOOR);
  if (selectedFloorEdgeKey) {
    const [a, b] = selectedFloorEdgeKey.split('||');
    selectedFloorEdgeKey =
      floorEdgeKey(a === oldId ? newId : a, b === oldId ? newId : b) || selectedFloorEdgeKey;
  }
}

// Drops cost and bend entries for edges that no longer exist. Without this a
// deleted node leaves its shapes behind, and re-creating a node with the same
// name would inherit them.
function pruneFloorEdgeMaps() {
  const live = new Set(FLOOR_EDGES.map(([a, b]) => floorEdgeKey(a, b)).filter(Boolean));
  const keep = map => Object.fromEntries(Object.entries(map).filter(([key]) => live.has(key)));
  FLOOR_EDGE_COSTS        = keep(FLOOR_EDGE_COSTS);
  FLOOR_EDGE_SHAPES_FLOOR = keep(FLOOR_EDGE_SHAPES_FLOOR);
  if (selectedFloorEdgeKey && !live.has(selectedFloorEdgeKey)) selectedFloorEdgeKey = '';
}

function loadFloorNodeEditor(id) {
  const n = floorNodeMap[id];
  if (!n) { hideFloorNodeEditor(); return; }
  // Picking a node to edit is the same claim on the plan that setMode() makes:
  // the tour holds here rather than swapping the floor mid-edit.
  pauseRouteTourForEdit();
  selectedFloorNodeId = id;
  if (el.floorNodeEditor) {
    el.floorNodeEditor.classList.remove('hidden');
    // The block is collapsible now — selecting a node has to reveal its fields
    // even if the admin collapsed it earlier.
    el.floorNodeEditor.open = true;
  }
  if (el.floorNodeName)       el.floorNodeName.value        = n.label || n.id;
  if (el.floorNodeType)       el.floorNodeType.value        = n.type;
  if (el.floorNodeAccessible) el.floorNodeAccessible.checked = n.is_accessible !== false;
  if (el.floorNodePos)        el.floorNodePos.textContent   = `SVG x:${n.svg_x} y:${n.svg_y}`;
  // Bounds come from the floor, not a constant: a two-wing floor is 2048 wide.
  const { w, h } = floorViewSize(n.building, n.floor);
  if (el.floorNodeX) { el.floorNodeX.max = w; el.floorNodeX.min = 0; el.floorNodeX.value = Math.round(n.svg_x); }
  if (el.floorNodeY) { el.floorNodeY.max = h; el.floorNodeY.min = 0; el.floorNodeY.value = Math.round(n.svg_y); }
  if (el.floorNodePreference) {
    el.floorNodePreference.value = Number(Number(n.preference ?? defaultPreference(n.type)).toFixed(2));
  }
  // Phase B: populate stairwell selector for this node's building+floor.
  // The stored link goes in so the picker can keep it even when it no longer
  // matches the filter — otherwise the next Save would wipe it.
  // Direct campus link (any node, no floor test) and its per-link walk time.
  populateFloorNodeEntrySelect(n.building, n.entry_node || '');
  if (el.floorNodeEntrySelect) el.floorNodeEntrySelect.value = n.entry_node || '';
  if (el.floorNodeEntrySeconds) {
    el.floorNodeEntrySeconds.value = Number.isFinite(Number(n.entry_seconds))
      ? Number(n.entry_seconds)
      : '';
  }
  refreshFloorEntryFields(n.entry_node || '');
  populateFloorCrossSelects(n.building, n.floor);
  renderFloorConnectionList();
  refreshFloorNodeStatus();
}

// The walk-time field is meaningless with no campus link set, so it follows the
// picker rather than sitting there inert.
function refreshFloorEntryFields(entryId) {
  if (el.floorNodeEntrySecondsRow) {
    el.floorNodeEntrySecondsRow.classList.toggle('hidden', !entryId);
  }
}

function hideFloorNodeEditor() {
  selectedFloorNodeId = '';
  if (el.floorNodeEditor) el.floorNodeEditor.classList.add('hidden');
  refreshFloorNodeStatus();
}

function saveFloorNode() {
  const id = selectedFloorNodeId;
  const n  = floorNodeMap[id];
  // Every button below reports why it did nothing. A button that silently
  // ignores a press is indistinguishable from a broken one.
  if (!n) { showToast('Select a node on the plan first'); return; }
  const newLabel = (el.floorNodeName?.value || '').trim();
  if (!newLabel) { showToast('Name cannot be empty'); return; }

  const before   = JSON.parse(JSON.stringify(n));
  const newId    = `${n.building} / ${n.floor} / ${newLabel}`;

  const beforeCosts  = JSON.parse(JSON.stringify(FLOOR_EDGE_COSTS));
  const beforeShapes = JSON.parse(JSON.stringify(FLOOR_EDGE_SHAPES_FLOOR));

  if (newId !== id) {
    if (idOwner(newId)) { showToast(idTakenMessage(newId)); return; }
    FLOOR_EDGES = FLOOR_EDGES.map(([a, b]) => [
      a === id ? newId : a,
      b === id ? newId : b
    ]);
    // Edge costs and bend shapes are keyed by node id — carry them across.
    rekeyFloorEdgeMaps(id, newId);
    n.id    = newId;
    n.label = newLabel;
  }
  n.type          = normalizeType(el.floorNodeType?.value) || n.type;
  n.is_accessible = el.floorNodeAccessible?.checked !== false;

  // Direct campus link. The seconds override only travels with a live link —
  // clearing the link clears its cost rather than leaving an orphan number.
  const entryNode = el.floorNodeEntrySelect?.value || '';
  if (entryNode) {
    n.entry_node = entryNode;
    const secs = Number(el.floorNodeEntrySeconds?.value);
    if (Number.isFinite(secs) && el.floorNodeEntrySeconds?.value !== '') {
      n.entry_seconds = clamp(secs, FLOOR_EDGE_COST_MIN, FLOOR_EDGE_COST_MAX);
    } else {
      delete n.entry_seconds;
    }
  } else {
    delete n.entry_node;
    delete n.entry_seconds;
  }

  // Typed position, clamped to the floor's own user space.
  const { w, h } = floorViewSize(n.building, n.floor);
  const typedX = Number(el.floorNodeX?.value);
  const typedY = Number(el.floorNodeY?.value);
  if (Number.isFinite(typedX)) n.svg_x = Math.round(clamp(typedX, 0, w));
  if (Number.isFinite(typedY)) n.svg_y = Math.round(clamp(typedY, 0, h));

  const typedPref = Number(el.floorNodePreference?.value);
  if (Number.isFinite(typedPref)) {
    n.preference = clamp(typedPref, PREFERENCE_MIN, PREFERENCE_MAX);
  }

  const after      = JSON.parse(JSON.stringify(n));
  const afterCosts  = JSON.parse(JSON.stringify(FLOOR_EDGE_COSTS));
  const afterShapes = JSON.parse(JSON.stringify(FLOOR_EDGE_SHAPES_FLOOR));
  selectedFloorNodeId = newId;
  commitFloorChange({ renamedFrom: id, renamedTo: newId });
  renderFloorNodeLayer(); renderFloorEdgeSelect(); loadFloorNodeEditor(newId);
  showToast(`Saved "${newLabel}" on ${n.floor}`);

  pushHistory(`Save floor node "${newLabel}"`,
    () => {
      const live = floorNodeMap[after.id] || floorNodeMap[before.id];
      if (live) {
        Object.assign(live, JSON.parse(JSON.stringify(before)));
        live.id = before.id;
        FLOOR_EDGES = FLOOR_EDGES.map(([a, b]) => [
          a === after.id ? before.id : a,
          b === after.id ? before.id : b
        ]);
      }
      FLOOR_EDGE_COSTS        = JSON.parse(JSON.stringify(beforeCosts));
      FLOOR_EDGE_SHAPES_FLOOR = JSON.parse(JSON.stringify(beforeShapes));
      commitFloorChange({ renamedFrom: after.id, renamedTo: before.id });
      renderFloorNodeLayer(); renderFloorEdgeSelect();
    },
    () => {
      const live = floorNodeMap[before.id] || floorNodeMap[after.id];
      if (live) {
        Object.assign(live, JSON.parse(JSON.stringify(after)));
        live.id = after.id;
        FLOOR_EDGES = FLOOR_EDGES.map(([a, b]) => [
          a === before.id ? after.id : a,
          b === before.id ? after.id : b
        ]);
      }
      FLOOR_EDGE_COSTS        = JSON.parse(JSON.stringify(afterCosts));
      FLOOR_EDGE_SHAPES_FLOOR = JSON.parse(JSON.stringify(afterShapes));
      commitFloorChange({ renamedFrom: before.id, renamedTo: after.id });
      renderFloorNodeLayer(); renderFloorEdgeSelect();
    }
  );
}

function deleteFloorNode() {
  const id = selectedFloorNodeId;
  if (!floorNodeMap[id]) { showToast('Select a node on the plan first'); return; }
  const doomed = floorNodeMap[id];
  const links  = FLOOR_EDGES.filter(([a, b]) => a === id || b === id).length;
  // Same shape as the campus delete prompt: say what else goes with it.
  if (!confirm(
    `Delete "${doomed.label}" on ${doomed.floor}?

` +
    (links
      ? `Its ${links} connection${links === 1 ? '' : 's'} will be removed too, along with any travel times and path shapes on them.

`
      : '') +
    `Undo (Ctrl+Z) can bring it back.`
  )) return;

  const snapNode   = JSON.parse(JSON.stringify(floorNodeMap[id]));
  const snapEdges  = JSON.parse(JSON.stringify(FLOOR_EDGES));
  const snapCosts  = JSON.parse(JSON.stringify(FLOOR_EDGE_COSTS));
  const snapShapes = JSON.parse(JSON.stringify(FLOOR_EDGE_SHAPES_FLOOR));

  FLOOR_NODES = FLOOR_NODES.filter(n => n.id !== id);
  FLOOR_EDGES = FLOOR_EDGES.filter(([a, b]) => a !== id && b !== id);
  // The node's edges are gone, so their costs and bends must go too.
  pruneFloorEdgeMaps();
  selectedFloorNodeId = '';
  commitFloorChange(); renderFloorNodeLayer(); renderFloorEdgeSelect(); hideFloorNodeEditor();
  showToast(`Deleted "${snapNode.label}" from ${snapNode.floor}`);

  pushHistory(`Delete floor node "${snapNode.label}"`,
    () => {
      if (!floorNodeMap[snapNode.id]) {
        FLOOR_NODES.push(JSON.parse(JSON.stringify(snapNode)));
        FLOOR_EDGES = JSON.parse(JSON.stringify(snapEdges));
        FLOOR_EDGE_COSTS        = JSON.parse(JSON.stringify(snapCosts));
        FLOOR_EDGE_SHAPES_FLOOR = JSON.parse(JSON.stringify(snapShapes));
        commitFloorChange(); renderFloorNodeLayer(); renderFloorEdgeSelect();
      }
    },
    () => {
      FLOOR_NODES = FLOOR_NODES.filter(n => n.id !== snapNode.id);
      FLOOR_EDGES = FLOOR_EDGES.filter(([a, b]) => a !== snapNode.id && b !== snapNode.id);
      pruneFloorEdgeMaps();
      commitFloorChange(); renderFloorNodeLayer(); renderFloorEdgeSelect(); hideFloorNodeEditor();
    }
  );
}

function toggleFloorConnection(targetId) {
  const sourceId = floorConnectionSourceId || selectedFloorNodeId;
  if (!sourceId || !floorNodeMap[sourceId] || !floorNodeMap[targetId] || targetId === sourceId) return;

  // Same building only. Across floors is allowed — an open staircase or ramp
  // joins two plans directly — but across buildings is not: nothing can render
  // it, and a link between two buildings belongs on a campus node.
  const src = floorNodeMap[sourceId];
  const tgt = floorNodeMap[targetId];
  if (src.building !== tgt.building) {
    showToast(`"${floorNodeLabel(targetId)}" is in ${tgt.building} — connect across buildings on the campus map instead`);
    return;
  }

  const key     = floorEdgeKey(sourceId, targetId);
  const removed = hasFloorEdge(sourceId, targetId);
  // Removing an edge discards its bends; undo has to put them back.
  const snapShape = JSON.parse(JSON.stringify(FLOOR_EDGE_SHAPES_FLOOR[key] || []));
  const snapCost  = JSON.parse(JSON.stringify(FLOOR_EDGE_COSTS[key] || null));

  const refresh = () => {
    commitFloorChange(); renderFloorNodeLayer();
    renderFloorConnectionList(); renderFloorEdgeSelect();
  };

  if (removed) {
    FLOOR_EDGES = FLOOR_EDGES.filter(([a, b]) => floorEdgeKey(a, b) !== key);
    pruneFloorEdgeMaps();
    pushHistory(`Remove floor edge`,
      () => {
        if (!hasFloorEdge(sourceId, targetId)) FLOOR_EDGES.push([sourceId, targetId]);
        if (snapShape.length) FLOOR_EDGE_SHAPES_FLOOR[key] = JSON.parse(JSON.stringify(snapShape));
        if (snapCost)         FLOOR_EDGE_COSTS[key]        = JSON.parse(JSON.stringify(snapCost));
        // pruneFloorEdgeMaps() dropped the selection when the edge went away;
        // bringing the edge back should bring the editor back to it.
        if (!selectedFloorEdgeKey) selectedFloorEdgeKey = key;
        refresh();
      },
      () => {
        FLOOR_EDGES = FLOOR_EDGES.filter(([a, b]) => floorEdgeKey(a, b) !== key);
        pruneFloorEdgeMaps();
        refresh();
      }
    );
  } else {
    FLOOR_EDGES.push([sourceId, targetId]);
    pushHistory(`Add floor edge`,
      () => {
        FLOOR_EDGES = FLOOR_EDGES.filter(([a, b]) => floorEdgeKey(a, b) !== key);
        pruneFloorEdgeMaps();
        refresh();
      },
      () => {
        if (!hasFloorEdge(sourceId, targetId)) FLOOR_EDGES.push([sourceId, targetId]);
        refresh();
      }
    );
  }

  refresh();
  showToast(removed
    ? `Disconnected "${floorNodeLabel(sourceId)}" from "${floorNodeLabel(targetId)}"`
    : `Connected "${floorNodeLabel(sourceId)}" to "${floorNodeLabel(targetId)}"` +
      (isCrossFloorEdge(sourceId, targetId) ? ` across ${src.floor} → ${tgt.floor}` : ''));
}

function renderFloorConnectionList() {
  if (!el.floorConnectionList) return;
  const id        = selectedFloorNodeId;
  const neighbors = FLOOR_EDGES
    .filter(([a, b]) => a === id || b === id)
    .map(([a, b]) => a === id ? b : a)
    .sort((a, b) => (floorNodeMap[a]?.label || a).localeCompare(floorNodeMap[b]?.label || b));

  el.floorConnectionList.innerHTML = neighbors.length
    ? neighbors.map(nid => {
        const label   = floorNodeMap[nid]?.label || nid;
        const key     = floorEdgeKey(id, nid);
        const cost    = FLOOR_EDGE_COSTS[key]?.travel_seconds;
        const costTag = cost != null
          ? ` <span style="opacity:0.65;font-size:0.85em">(${cost}s)</span>`
          : '';
        // A cross-floor neighbour is not drawn on this plan, so the pill is the
        // only place it appears — name its floor or it reads as a missing node.
        const cross    = isCrossFloorEdge(id, nid);
        const floorTag = cross
          ? ` <span style="opacity:0.65;font-size:0.85em">${escapeHtml(floorNodeMap[nid].floor)}</span>`
          : '';
        return `<span class="pill${cross ? ' pill-cross-floor' : ''}" data-floor-edge-target="${escapeAttr(nid)}" ` +
               `style="cursor:pointer" title="${cross ? 'Cross-floor link — ' : ''}Click to edit travel time">` +
               `${escapeHtml(label)}${floorTag}${costTag}</span>`;
      }).join('')
    : '<span class="pill">No connections</span>';
}

// Connect or disconnect the selected node and a node on another floor. Routes
// through the same toggleFloorConnection() as an on-plan click, so undo,
// persistence and cost overrides all behave identically.
function toggleFloorCrossLink() {
  if (!floorNodeMap[selectedFloorNodeId]) {
    showToast('Select a node on the plan first — it becomes one end of the link');
    return;
  }
  const targetId = el.floorCrossNodeSelect?.value || '';
  if (!targetId || !floorNodeMap[targetId]) {
    const here   = floorNodeMap[selectedFloorNodeId];
    const others = floorKeysInOrder(here.building).filter(f => f !== here.floor);
    showToast(!others.length
      ? `${here.building} has only one floor — add another in Floor Plan Mapping`
      : `No nodes on ${el.floorCrossFloorSelect?.value || 'that floor'} yet — add one there first`);
    return;
  }
  // toggleFloorConnection reads floorConnectionSourceId first, and a stale one
  // from an earlier connection session would connect the wrong pair.
  floorConnectionSourceId = '';
  toggleFloorConnection(targetId);
  populateFloorCrossSelects(floorNodeMap[selectedFloorNodeId].building,
                            floorNodeMap[selectedFloorNodeId].floor);
}

// Phase A-coord: set per-edge travel cost override for the selected floor edge
function setFloorEdgeCost(targetId, seconds) {
  const sourceId = selectedFloorNodeId;
  if (!sourceId || !targetId) {
    showToast('Click a connection pill above to pick which one to time');
    return;
  }
  const key = floorEdgeKey(sourceId, targetId);
  if (!key) { showToast('That connection no longer exists'); return; }
  // Blank must be rejected before Number(): Number('') is 0 — finite — so a
  // Number.isFinite() test alone accepts an empty field and clamps it to the
  // 1s minimum. Same trap as the blank-coordinate bug in parseTsv().
  const raw = String(seconds ?? '').trim();
  if (!raw || !Number.isFinite(Number(raw))) {
    showToast(`Enter a whole number of seconds (${FLOOR_EDGE_COST_MIN}–${FLOOR_EDGE_COST_MAX})`);
    return;
  }
  const val = Math.round(clamp(Number(raw), FLOOR_EDGE_COST_MIN, FLOOR_EDGE_COST_MAX));
  const before = FLOOR_EDGE_COSTS[key] ? { ...FLOOR_EDGE_COSTS[key] } : null;
  FLOOR_EDGE_COSTS[key] = { travel_seconds: val };
  // A cost change can reroute a live route around this edge — commitFloorChange
  // is what re-resolves it, so the panel never shows a path priced on old costs.
  commitFloorChange();
  renderFloorConnectionList();
  showToast(`Travel time set to ${val}s for "${floorNodeLabel(targetId)}"`);
  pushHistory(`Set floor edge cost ${val}s`,
    () => {
      if (before) FLOOR_EDGE_COSTS[key] = before;
      else delete FLOOR_EDGE_COSTS[key];
      commitFloorChange(); renderFloorConnectionList();
    },
    () => {
      FLOOR_EDGE_COSTS[key] = { travel_seconds: val };
      commitFloorChange(); renderFloorConnectionList();
    }
  );
}

function resetFloorEdgeCost(targetId) {
  const sourceId = selectedFloorNodeId;
  if (!sourceId || !targetId) {
    showToast('Click a connection pill above to pick which one to reset');
    return;
  }
  const key    = floorEdgeKey(sourceId, targetId);
  const before = FLOOR_EDGE_COSTS[key] ? { ...FLOOR_EDGE_COSTS[key] } : null;
  if (!before) {
    const fallback = isCrossFloorEdge(sourceId, targetId)
      ? FLOOR_CROSS_FLOOR_SECONDS_DEFAULT : FLOOR_TRAVEL_SECONDS_DEFAULT;
    showToast(`"${floorNodeLabel(targetId)}" already uses the ${fallback}s default`);
    return;
  }
  delete FLOOR_EDGE_COSTS[key];
  commitFloorChange();
  renderFloorConnectionList();
  showToast(`"${floorNodeLabel(targetId)}" back to the default travel time`);
  pushHistory(`Reset floor edge cost`,
    () => {
      if (before) FLOOR_EDGE_COSTS[key] = before;
      commitFloorChange(); renderFloorConnectionList();
    },
    () => {
      delete FLOOR_EDGE_COSTS[key];
      commitFloorChange(); renderFloorConnectionList();
    }
  );
}

// Phase A-coord: open the inline edge cost editor for a specific connection
function openFloorEdgeCostEditor(targetId) {
  if (!el.floorEdgeCostEditor || !el.floorEdgeCostInput || !el.floorEdgeCostLabel) return;
  const key   = floorEdgeKey(selectedFloorNodeId, targetId);
  const label = floorNodeMap[targetId]?.label || targetId;
  const cost  = FLOOR_EDGE_COSTS[key]?.travel_seconds ?? FLOOR_TRAVEL_SECONDS_DEFAULT;
  el.floorEdgeCostEditor.classList.remove('hidden');
  el.floorEdgeCostEditor.dataset.targetId = targetId;
  el.floorEdgeCostLabel.textContent = `Edge to "${label}" — default: ${FLOOR_TRAVEL_SECONDS_DEFAULT}s`;
  el.floorEdgeCostInput.value = cost;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 9 — Floor node drag-to-reposition (Phase A-coord, Decision 8)
// ══════════════════════════════════════════════════════════════════════════════

// Called from onFloorPointerDown when mode is idle and a floor node is clicked.
function startFloorNodeDrag(nodeId, evt) {
  const n = floorNodeMap[nodeId];
  if (!n || currentView !== 'admin') return false;
  // A drag is an edit even though it never goes through setMode().
  pauseRouteTourForEdit();
  floorDraggingNode = {
    id:     nodeId,
    origX:  n.svg_x,
    origY:  n.svg_y,
    dirty:  false
  };
  evt.preventDefault();
  return true;
}

// Called from onMapPointerMove (window-level handler) when floorDraggingNode is set.
function onFloorNodeDragMove(evt) {
  if (!floorDraggingNode) return;
  const pt = floorClientToSvg(evt.clientX, evt.clientY);
  const n  = floorNodeMap[floorDraggingNode.id];
  if (!n) return;
  n.svg_x = Math.round(pt.x);
  n.svg_y = Math.round(pt.y);
  floorDraggingNode.dirty = true;
  // Live update position display
  if (el.floorNodePos && selectedFloorNodeId === floorDraggingNode.id) {
    el.floorNodePos.textContent = `SVG x:${n.svg_x} y:${n.svg_y}`;
  }
  scheduleFloorNodeDragPreview();
}

// Called from onMapPointerUp (window-level handler) when floorDraggingNode is set.
function onFloorNodeDragEnd() {
  if (!floorDraggingNode) return;
  const drag = floorDraggingNode;
  floorDraggingNode = null;
  if (floorDragFrame) {
    cancelAnimationFrame(floorDragFrame);
    floorDragFrame = 0;
  }
  if (!drag.dirty) return;
  const n      = floorNodeMap[drag.id];
  const afterX = n?.svg_x ?? drag.origX;
  const afterY = n?.svg_y ?? drag.origY;
  // commitFloorChange(), not a bare buildUnifiedGraph() + saveAll(): moving a
  // node re-costs its edges, so a route drawn through it has to be re-resolved
  // the same way any other floor edit does.
  commitFloorChange();
  // Per-frame preview during the drag only touched the dragged node — do one
  // full authoritative re-render now that the drag has settled.
  renderFloorNodeLayer();
  pushHistory(`Move floor node "${floorNodeMap[drag.id]?.label || drag.id}"`,
    () => {
      const live = floorNodeMap[drag.id];
      if (live) { live.svg_x = drag.origX; live.svg_y = drag.origY; }
      if (el.floorNodePos && selectedFloorNodeId === drag.id) {
        el.floorNodePos.textContent = `SVG x:${drag.origX} y:${drag.origY}`;
      }
      commitFloorChange(); renderFloorNodeLayer();
    },
    () => {
      const live = floorNodeMap[drag.id];
      if (live) { live.svg_x = afterX; live.svg_y = afterY; }
      if (el.floorNodePos && selectedFloorNodeId === drag.id) {
        el.floorNodePos.textContent = `SVG x:${afterX} y:${afterY}`;
      }
      commitFloorChange(); renderFloorNodeLayer();
    }
  );
}
