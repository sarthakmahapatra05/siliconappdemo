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
  refreshModeBadge();
  el.mapArea.style.cursor = ['add-node', 'edit-path', 'route-change-start', 'route-change-build']
    .includes(next) ? 'crosshair' : '';
  renderMap();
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
  if (nodeMap[name]) { showToast('Node name already exists'); return; }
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
  placeNodeAt(node, pt.x, pt.y);
  el.adminNodeX.value = Math.round(node.x);
  el.adminNodeY.value = Math.round(node.y);
  buildUnifiedGraph();
  saveAll();
  renderAll();
  setMode('idle');
  showToast(`Placed ${node.id}`);
}

function startAddNodeMode() {
  const name = el.newNodeName.value.trim();
  if (!name)           { showToast('Enter a new node name first'); return; }
  if (nodeMap[name])   { showToast('Node name already exists');    return; }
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
  if (!newId)                            { showToast('Name cannot be empty');  return; }
  if (newId !== oldId && nodeMap[newId]) { showToast('Name already exists');   return; }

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
  // floor_from / floor_to only for stairwell / elevator
  if (node.type === 'stairwell' || node.type === 'elevator') {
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
      if (!hasEdge(a, b)) { RAW_EDGES.push(key.split('||'')); invalidateEdgeCache(); }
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
// SECTION 8 — Floor SVG file management
// ══════════════════════════════════════════════════════════════════════════════

function uploadFloorSvg() {
  el.floorFileInput.value = '';
  el.floorFileInput.click();
}

function readFileText(file) {
  if (file.text) return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Could not read file'));
    reader.readAsText(file);
  });
}

function safeFileNamePart(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\.svg$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'floor';
}

function makeFloorSvgFileName(building, floor, originalName) {
  const base  = safeFileNamePart(originalName);
  const stamp = Date.now().toString(36);
  return `${slug(building)}-${slug(floor)}-${stamp}-${base}.svg`;
}

async function verifyDirectoryPermission(handle) {
  if (!handle.queryPermission || !handle.requestPermission) return true;
  const options = { mode: 'readwrite' };
  if ((await handle.queryPermission(options)) === 'granted') return true;
  return (await handle.requestPermission(options)) === 'granted';
}

async function getMapDirectoryHandle() {
  if (!window.showDirectoryPicker) return null;
  if (mapDirectoryHandle && await verifyDirectoryPermission(mapDirectoryHandle)) {
    return mapDirectoryHandle;
  }
  const handle = await window.showDirectoryPicker({ id: 'camp-nav-map-folder', mode: 'readwrite' });
  if (handle.name && handle.name.toLowerCase() !== 'map') {
    const ok = confirm(`Selected folder is "${handle.name}". Use it as the map folder?`);
    if (!ok) return null;
  }
  if (!await verifyDirectoryPermission(handle)) throw new Error('Map folder write permission denied');
  mapDirectoryHandle = handle;
  return handle;
}

async function persistFloorSvgFile(file, svgText, building, floor) {
  const fileName = makeFloorSvgFileName(building, floor, file.name);
  const path     = `map/${fileName}`;
  const asset    = {
    name:        file.name,
    fileName,
    path,
    storage:     'file',
    uploaded_at: new Date().toISOString()
  };
  const dir = await getMapDirectoryHandle();
  if (dir) {
    const fileHandle = await dir.getFileHandle(fileName, { create: true });
    const writable   = await fileHandle.createWritable();
    await writable.write(new Blob([svgText], { type: 'image/svg+xml' }));
    await writable.close();
    return asset;
  }
  downloadText(fileName, svgText, 'image/svg+xml');
  return { ...asset, storage: 'file-pending' };
}

// Phase B: toggle per-building floor plan public access
function toggleFloorPermission() {
  const building = el.floorBuildingSelect.value;
  if (!building) { showToast('Select a building first'); return; }
  const wasPublic = FLOOR_PERMISSIONS[building]?.public === true;
  FLOOR_PERMISSIONS[building] = { public: !wasPublic };
  saveAll();
  updateFloorPermissionBtn(building);
  showToast(wasPublic
    ? `Floor plans for "${building}" are now restricted`
    : `Floor plans for "${building}" are now publicly accessible`);
}

async function onFloorFile(event) {
  const file     = event.target.files?.[0];
  if (!file) return;
  const building = el.floorBuildingSelect.value;
  const floor    = (el.floorLabel.value || 'GF').trim().toUpperCase();
  if (!building || !floor) { showToast('Select building and floor'); return; }
  try {
    const svg = await readFileText(file);
    if (!/<svg[\s>]/i.test(svg)) { showToast('File does not look like SVG'); return; }
    if (FLOOR_SVGS[building]?.[floor]) {
      const ok = confirm(`Floor ${floor} already exists for ${building}. Replace it?`);
      if (!ok) return;
    }
    const asset = await persistFloorSvgFile(file, svg, building, floor);
    if (!FLOOR_SVGS[building]) FLOOR_SVGS[building] = {};
    FLOOR_SVGS[building][floor] = asset;
    saveAll();
    renderFloorAssetList();
    if (el.floorOverlay.classList.contains('open')) {
      renderFloorTabs(building, floor);
    } else {
      floorOverlayBuilding = building;
      floorOverlayFloor    = floor;
    }
    showToast(asset.storage === 'file-pending'
      ? 'SVG downloaded. Move it into the map folder.'
      : 'Floor SVG saved in map folder');
  } catch (err) {
    if (err?.name === 'AbortError') showToast('Floor upload cancelled');
    else showToast(`Floor upload failed: ${err.message}`);
  }
}

async function deleteFloorAssetFile(item) {
  if (!item?.fileName || !mapDirectoryHandle?.removeEntry) return false;
  try {
    if (!await verifyDirectoryPermission(mapDirectoryHandle)) return false;
    await mapDirectoryHandle.removeEntry(item.fileName);
    return true;
  } catch (_) { return false; }
}

async function deleteFloorSvg(building, floor) {
  building = building || el.floorBuildingSelect.value;
  if (!building || !floor) return;
  if (!FLOOR_SVGS[building]?.[floor]) { showToast('Floor not found'); return; }
  if (!confirm(`Delete floor ${floor} for ${building}? This cannot be undone.`)) return;
  const item        = FLOOR_SVGS[building][floor];
  const fileDeleted = await deleteFloorAssetFile(item);
  delete FLOOR_SVGS[building][floor];
  if (!Object.keys(FLOOR_SVGS[building] || {}).length) delete FLOOR_SVGS[building];
  saveAll();
  renderFloorAssetList();
  showToast(fileDeleted ? 'Floor SVG file deleted' : 'Floor SVG reference deleted');
  if (el.floorOverlay.classList.contains('open')) {
    renderFloorTabs(building);
    const current = el.floorSubtitle.textContent?.split('|')?.[0]?.trim();
    if (current === floor) {
      el.floorCanvas.innerHTML =
        `<div class="floor-empty">No floor SVG uploaded for ` +
        `${escapeHtml(building || 'this building')}.</div>`;
    }
  }
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 9 — Floor-wise node CRUD (Phase A)
// ══════════════════════════════════════════════════════════════════════════════

function startFloorAddNodeMode() {
  if (currentView !== 'admin') { showToast('Switch to Admin view first'); return; }
  setMode('floor-add-node');
  if (el.floorModeBadge) {
    el.floorModeBadge.style.display = 'block';
    el.floorModeBadge.textContent   = 'Floor Mode: Click to place node';
  }
  showToast('Click the floor plan to place a new floor node');
}

function startFloorConnectionMode() {
  if (currentView !== 'admin') return;
  const entering = mode !== 'floor-connection';
  setMode(entering ? 'floor-connection' : 'idle');
  if (el.floorModeBadge) {
    el.floorModeBadge.style.display = entering ? 'block' : 'none';
    el.floorModeBadge.textContent   = 'Floor Mode: Click node to connect';
  }
  floorConnectionSourceId = entering ? selectedFloorNodeId : '';
  showToast(entering
    ? `Source: ${selectedFloorNodeId || 'none'}. Click target floor node.`
    : 'Floor connection mode off');
}

// Called when user clicks on the floor overlay in floor-add-node mode
function addFloorNodeAt(pt) {
  const name     = (el.floorNewNodeName?.value || '').trim();
  const building = floorOverlayBuilding;
  const floor    = floorOverlayFloor;
  if (!name)     { showToast('Enter a node name first'); return; }
  if (!building || !floor) { showToast('No floor open'); return; }

  const id = `${building} / ${floor} / ${name}`;
  if (floorNodeMap[id]) { showToast('A floor node with that name already exists on this floor'); return; }

  const node = {
    id,
    building,
    floor,
    label:        name,
    type:         normalizeType(el.floorNewNodeType?.value) || 'academic',
    svg_x:        Math.round(pt.x),
    svg_y:        Math.round(pt.y),
    is_accessible: el.floorNewNodeAccessible?.checked !== false,
    preference:   defaultPreference('academic'),
    placed:       true
  };

  const snap = JSON.parse(JSON.stringify(node));
  FLOOR_NODES.push(node);
  rebuildFloorNodeMap();
  selectedFloorNodeId = id;
  if (el.floorNewNodeName) el.floorNewNodeName.value = '';
  saveAll();
  renderFloorNodeLayer();
  loadFloorNodeEditor(id);
  setMode('idle');
  if (el.floorModeBadge) el.floorModeBadge.style.display = 'none';
  showToast(`Added floor node: ${name}`);

  pushHistory(`Add floor node "${name}"`,
    () => {
      FLOOR_NODES = FLOOR_NODES.filter(n => n.id !== snap.id);
      rebuildFloorNodeMap(); saveAll(); renderFloorNodeLayer();
      if (selectedFloorNodeId === snap.id) { selectedFloorNodeId = ''; hideFloorNodeEditor(); }
    },
    () => {
      if (!floorNodeMap[snap.id]) {
        FLOOR_NODES.push(JSON.parse(JSON.stringify(snap)));
        rebuildFloorNodeMap(); saveAll(); renderFloorNodeLayer();
      }
    }
  );
}

// Load the selected floor node's fields into the editor panel
function loadFloorNodeEditor(id) {
  const n = floorNodeMap[id];
  if (!n) { hideFloorNodeEditor(); return; }
  selectedFloorNodeId = id;
  if (el.floorNodeEditor)     el.floorNodeEditor.classList.remove('hidden');
  if (el.floorNodeName)       el.floorNodeName.value        = n.label || n.id;
  if (el.floorNodeType)       el.floorNodeType.value        = n.type;
  if (el.floorNodeAccessible) el.floorNodeAccessible.checked = n.is_accessible !== false;
  if (el.floorNodePos)        el.floorNodePos.textContent   = `SVG x:${n.svg_x} y:${n.svg_y}`;
  // Phase B: populate stairwell selector for this node's building+floor
  populateFloorNodeStairwellSelect(n.building, n.floor);
  if (el.floorNodeStairwellSelect) {
    el.floorNodeStairwellSelect.value = n.stairwell_node || '';
  }
  renderFloorConnectionList();
}

function hideFloorNodeEditor() {
  selectedFloorNodeId = '';
  if (el.floorNodeEditor) el.floorNodeEditor.classList.add('hidden');
}

function saveFloorNode() {
  const id = selectedFloorNodeId;
  const n  = floorNodeMap[id];
  if (!n) return;
  const newLabel = (el.floorNodeName?.value || '').trim();
  if (!newLabel) { showToast('Name cannot be empty'); return; }

  const before   = JSON.parse(JSON.stringify(n));
  const newId    = `${n.building} / ${n.floor} / ${newLabel}`;
  const stairwellNode = el.floorNodeStairwellSelect?.value || '';

  if (newId !== id) {
    if (floorNodeMap[newId]) { showToast('Name already exists on this floor'); return; }
    FLOOR_EDGES = FLOOR_EDGES.map(([a, b]) => [
      a === id ? newId : a,
      b === id ? newId : b
    ]);
    n.id    = newId;
    n.label = newLabel;
  }
  n.type          = normalizeType(el.floorNodeType?.value) || n.type;
  n.is_accessible = el.floorNodeAccessible?.checked !== false;
  // Phase B: persist stairwell/elevator campus node linkage for unified routing
  n.stairwell_node = stairwellNode || '';

  const after = JSON.parse(JSON.stringify(n));
  rebuildFloorNodeMap();
  buildUnifiedGraph();
  selectedFloorNodeId = newId;
  saveAll(); renderFloorNodeLayer(); loadFloorNodeEditor(newId);
  showToast('Floor node saved');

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
      rebuildFloorNodeMap(); buildUnifiedGraph(); saveAll(); renderFloorNodeLayer();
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
      rebuildFloorNodeMap(); buildUnifiedGraph(); saveAll(); renderFloorNodeLayer();
    }
  );
}

function deleteFloorNode() {
  const id = selectedFloorNodeId;
  if (!floorNodeMap[id]) return;
  if (!confirm(`Delete floor node "${floorNodeMap[id].label}"?`)) return;

  const snapNode  = JSON.parse(JSON.stringify(floorNodeMap[id]));
  const snapEdges = JSON.parse(JSON.stringify(FLOOR_EDGES));

  FLOOR_NODES = FLOOR_NODES.filter(n => n.id !== id);
  FLOOR_EDGES = FLOOR_EDGES.filter(([a, b]) => a !== id && b !== id);
  rebuildFloorNodeMap();
  selectedFloorNodeId = '';
  saveAll(); renderFloorNodeLayer(); hideFloorNodeEditor();
  showToast(`Deleted floor node "${snapNode.label}"`);

  pushHistory(`Delete floor node "${snapNode.label}"`,
    () => {
      if (!floorNodeMap[snapNode.id]) {
        FLOOR_NODES.push(JSON.parse(JSON.stringify(snapNode)));
        FLOOR_EDGES = JSON.parse(JSON.stringify(snapEdges));
        rebuildFloorNodeMap(); saveAll(); renderFloorNodeLayer();
      }
    },
    () => {
      FLOOR_NODES = FLOOR_NODES.filter(n => n.id !== snapNode.id);
      FLOOR_EDGES = FLOOR_EDGES.filter(([a, b]) => a !== snapNode.id && b !== snapNode.id);
      rebuildFloorNodeMap(); saveAll(); renderFloorNodeLayer(); hideFloorNodeEditor();
    }
  );
}

function toggleFloorConnection(targetId) {
  const sourceId = floorConnectionSourceId || selectedFloorNodeId;
  if (!sourceId || !floorNodeMap[sourceId] || !floorNodeMap[targetId] || targetId === sourceId) return;

  // Only connect nodes on the same building+floor
  const src = floorNodeMap[sourceId];
  const tgt = floorNodeMap[targetId];
  if (src.building !== tgt.building || src.floor !== tgt.floor) {
    showToast('Can only connect nodes on the same floor');
    return;
  }

  const key     = floorEdgeKey(sourceId, targetId);
  const removed = hasFloorEdge(sourceId, targetId);

  if (removed) {
    FLOOR_EDGES = FLOOR_EDGES.filter(([a, b]) => floorEdgeKey(a, b) !== key);
    pushHistory(`Remove floor edge`,
      () => {
        if (!hasFloorEdge(sourceId, targetId)) FLOOR_EDGES.push([sourceId, targetId]);
        saveAll(); renderFloorNodeLayer(); renderFloorConnectionList();
      },
      () => {
        FLOOR_EDGES = FLOOR_EDGES.filter(([a, b]) => floorEdgeKey(a, b) !== key);
        saveAll(); renderFloorNodeLayer(); renderFloorConnectionList();
      }
    );
  } else {
    FLOOR_EDGES.push([sourceId, targetId]);
    pushHistory(`Add floor edge`,
      () => {
        FLOOR_EDGES = FLOOR_EDGES.filter(([a, b]) => floorEdgeKey(a, b) !== key);
        saveAll(); renderFloorNodeLayer(); renderFloorConnectionList();
      },
      () => {
        if (!hasFloorEdge(sourceId, targetId)) FLOOR_EDGES.push([sourceId, targetId]);
        saveAll(); renderFloorNodeLayer(); renderFloorConnectionList();
      }
    );
  }

  saveAll(); renderFloorNodeLayer(); renderFloorConnectionList();
  showToast(removed ? 'Floor connection removed' : 'Floor connection added');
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
        return `<span class="pill" data-floor-edge-target="${escapeAttr(nid)}" ` +
               `style="cursor:pointer" title="Click to edit travel time">${escapeHtml(label)}${costTag}</span>`;
      }).join('')
    : '<span class="pill">No connections</span>';
}

// Phase A-coord: set per-edge travel cost override for the selected floor edge
function setFloorEdgeCost(targetId, seconds) {
  const sourceId = selectedFloorNodeId;
  if (!sourceId || !targetId) return;
  const key = floorEdgeKey(sourceId, targetId);
  if (!key) return;
  const val = clamp(Number(seconds), FLOOR_EDGE_COST_MIN, FLOOR_EDGE_COST_MAX);
  const before = FLOOR_EDGE_COSTS[key] ? { ...FLOOR_EDGE_COSTS[key] } : null;
  FLOOR_EDGE_COSTS[key] = { travel_seconds: val };
  buildUnifiedGraph();
  saveAll();
  renderFloorConnectionList();
  showToast(`Travel time set to ${val}s`);
  pushHistory(`Set floor edge cost ${val}s`,
    () => {
      if (before) FLOOR_EDGE_COSTS[key] = before;
      else delete FLOOR_EDGE_COSTS[key];
      buildUnifiedGraph(); saveAll(); renderFloorConnectionList();
    },
    () => {
      FLOOR_EDGE_COSTS[key] = { travel_seconds: val };
      buildUnifiedGraph(); saveAll(); renderFloorConnectionList();
    }
  );
}

function resetFloorEdgeCost(targetId) {
  const sourceId = selectedFloorNodeId;
  if (!sourceId || !targetId) return;
  const key    = floorEdgeKey(sourceId, targetId);
  const before = FLOOR_EDGE_COSTS[key] ? { ...FLOOR_EDGE_COSTS[key] } : null;
  if (!before) return;
  delete FLOOR_EDGE_COSTS[key];
  buildUnifiedGraph();
  saveAll();
  renderFloorConnectionList();
  showToast('Travel time reset to default');
  pushHistory(`Reset floor edge cost`,
    () => {
      if (before) FLOOR_EDGE_COSTS[key] = before;
      buildUnifiedGraph(); saveAll(); renderFloorConnectionList();
    },
    () => {
      delete FLOOR_EDGE_COSTS[key];
      buildUnifiedGraph(); saveAll(); renderFloorConnectionList();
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
// SECTION 10 — Floor node drag-to-reposition (Phase A-coord, Decision 8)
// ══════════════════════════════════════════════════════════════════════════════

// Called from onFloorPointerDown when mode is idle and a floor node is clicked.
function startFloorNodeDrag(nodeId, evt) {
  const n = floorNodeMap[nodeId];
  if (!n || currentView !== 'admin') return false;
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
  const rect = el.floorCanvas.getBoundingClientRect();
  const x    = (evt.clientX - rect.left - floorPanX) / floorZoom;
  const y    = (evt.clientY - rect.top  - floorPanY) / floorZoom;
  const n    = floorNodeMap[floorDraggingNode.id];
  if (!n) return;
  n.svg_x = Math.round(x);
  n.svg_y = Math.round(y);
  floorDraggingNode.dirty = true;
  // Live update position display
  if (el.floorNodePos && selectedFloorNodeId === floorDraggingNode.id) {
    el.floorNodePos.textContent = `SVG x:${n.svg_x} y:${n.svg_y}`;
  }
  renderFloorNodeLayer();
}

// Called from onMapPointerUp (window-level handler) when floorDraggingNode is set.
function onFloorNodeDragEnd() {
  if (!floorDraggingNode) return;
  const drag = floorDraggingNode;
  floorDraggingNode = null;
  if (!drag.dirty) return;
  const n      = floorNodeMap[drag.id];
  const afterX = n?.svg_x ?? drag.origX;
  const afterY = n?.svg_y ?? drag.origY;
  buildUnifiedGraph();
  saveAll();
  pushHistory(`Move floor node "${floorNodeMap[drag.id]?.label || drag.id}"`,
    () => {
      const live = floorNodeMap[drag.id];
      if (live) { live.svg_x = drag.origX; live.svg_y = drag.origY; }
      if (el.floorNodePos && selectedFloorNodeId === drag.id) {
        el.floorNodePos.textContent = `SVG x:${drag.origX} y:${drag.origY}`;
      }
      buildUnifiedGraph(); saveAll(); renderFloorNodeLayer();
    },
    () => {
      const live = floorNodeMap[drag.id];
      if (live) { live.svg_x = afterX; live.svg_y = afterY; }
      if (el.floorNodePos && selectedFloorNodeId === drag.id) {
        el.floorNodePos.textContent = `SVG x:${afterX} y:${afterY}`;
      }
      buildUnifiedGraph(); saveAll(); renderFloorNodeLayer();
    }
  );
}
