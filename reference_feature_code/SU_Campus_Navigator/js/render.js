// ─────────────────────────────────────────────────────────────────────────────
// render.js — All DOM output and display logic
//
// Dependencies : data.js, engine.js, state.js
// Consumed by  : admin.js, route.js, events.js
//
// RULES FOR THIS FILE:
//   • Reads globals freely — writes only to DOM and display state
//   • No CRUD (no NODES.push, no RAW_EDGES mutation, no localStorage writes)
//   • No route calculation — calls findRoute() only from scheduleDraggedNodePreview
//     (a preview shortcut) and from showRouteEmpty (to clear state, not calculate)
//   • sanitizeSvg lives here — it uses DOMParser (DOM) not storage
// ─────────────────────────────────────────────────────────────────────────────


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 1 — Top-level render orchestrator
// ══════════════════════════════════════════════════════════════════════════════

function renderAll() {
  renderLegend();
  populateRouteSelects();
  populateSearchList();
  populateAdminNodeSelect();
  populateEdgeSelect();
  populateStructureControls();
  populateFloorControls();
  renderMap();
  renderStats();
  updateRouteFinalizerPanel();
  updateStorageUsage();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 2 — Stats bar and legend
// ══════════════════════════════════════════════════════════════════════════════

function renderStats() {
  const placed = NODES.filter(hasPosition).length;
  el.nodeCount.textContent = String(NODES.length);
  el.edgeCount.textContent = String(getUniqueEdges().length);
  if (el.placedNodeCount)   el.placedNodeCount.textContent   = String(placed);
  if (el.unplacedNodeCount) el.unplacedNodeCount.textContent = String(NODES.length - placed);
  if (el.placementEmpty)    el.placementEmpty.classList.toggle('hidden', placed > 0);
}

function renderLegend() {
  const items = [
    ['academic',     'Academic'],
    ['hostel',       'Hostel'],
    ['sports',       'Sports'],
    ['food',         'Food'],
    ['gate',         'Gate'],
    ['stairwell',    'Stairwell'],
    ['elevator',     'Elevator'],
    ['intermediate', 'Path node']
  ];
  el.legendGrid.innerHTML = items.map(([type, label]) =>
    `<div class="legend-item">` +
    `<span class="legend-swatch" style="background:${TYPE_COLORS[type]}"></span>` +
    `${label}</div>`
  ).join('');
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 3 — Sidebar selects and lists
// ══════════════════════════════════════════════════════════════════════════════

function optionLabelForNode(n) {
  const access    = n.is_accessible === false ? ' [limited]'  : '';
  const position  = hasPosition(n)            ? ''            : ' [unplaced]';
  return `${n.id} (${n.type})${position}${access}`;
}

function populateRouteSelects() {
  const selectedFrom = el.fromSelect.value;
  const selectedTo   = el.toSelect.value;
  // Exclude intermediate, stairwell, elevator — users never navigate *to* a connector node
  const nodeOptions = NODES
    .filter(n => n.type !== 'intermediate' && n.type !== 'stairwell' && n.type !== 'elevator')
    .slice().sort(byId)
    .map(n => `<option value="${escapeAttr(n.id)}">${escapeHtml(optionLabelForNode(n))}</option>`)
    .join('');
  const html = `<option value="">Select location</option><optgroup label="Nodes">${nodeOptions}</optgroup>`;
  el.fromSelect.innerHTML = html;
  el.toSelect.innerHTML   = html;
  if ([...el.fromSelect.options].some(o => o.value === selectedFrom)) el.fromSelect.value = selectedFrom;
  if ([...el.toSelect.options].some(o => o.value === selectedTo))     el.toSelect.value   = selectedTo;
}

function populateSearchList() {
  const q = (el.searchInput.value || '').trim().toLowerCase();

  // Campus nodes
  const campusItems = NODES
    .filter(n => currentView !== 'graph' || n.type !== 'intermediate')
    .filter(n => !q || n.id.toLowerCase().includes(q) || n.type.toLowerCase().includes(q))
    .sort((a, b) => {
      if (!q) return a.id.localeCompare(b.id);
      const aStarts = a.id.toLowerCase().startsWith(q);
      const bStarts = b.id.toLowerCase().startsWith(q);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts)  return 1;
      return a.id.localeCompare(b.id);
    })
    .slice(0, MAX_SEARCH_RESULTS)
    .map(n => ({ kind: 'node', name: n.id, sub: n.type, id: n.id }));

  // Phase B: floor nodes — always shown in search (route guidance works regardless
  // of floor plan view permission), but tagged so the overlay open is gated
  const floorItems = q
    ? FLOOR_NODES
        .filter(n => n.label?.toLowerCase().includes(q) || n.id.toLowerCase().includes(q))
        .sort((a, b) => {
          const aStarts = (a.label || a.id).toLowerCase().startsWith(q);
          const bStarts = (b.label || b.id).toLowerCase().startsWith(q);
          if (aStarts && !bStarts) return -1;
          if (!aStarts && bStarts)  return 1;
          return (a.label || a.id).localeCompare(b.label || b.id);
        })
        .slice(0, 20)
        .map(n => ({
          kind: 'floor-node',
          name: n.label || n.id,
          sub:  `${n.building} · ${n.floor}`,
          id:   n.id
        }))
    : [];

  const items = [...campusItems, ...floorItems].slice(0, MAX_SEARCH_RESULTS);
  el.locationList.innerHTML = items.map(item =>
    `<div class="location-item" data-kind="${item.kind}" data-id="${escapeAttr(item.id)}">` +
    `<span class="location-name">${escapeHtml(item.name)}</span>` +
    `<span class="tag">${escapeHtml(item.sub)}</span>` +
    `</div>`
  ).join('') || '<div class="admin-note">No matching locations.</div>';
}

function populateAdminNodeSelect() {
  const old = el.adminNodeSelect.value || selectedNodeId;
  el.adminNodeSelect.innerHTML = NODES.slice().sort(byId)
    .map(n => `<option value="${escapeAttr(n.id)}">${escapeHtml(n.id)}</option>`)
    .join('');
  selectedNodeId = nodeMap[old] ? old : (NODES[0]?.id || '');
  el.adminNodeSelect.value = selectedNodeId;
  // FIX 3: clear search filter on every rebuild so renamed nodes are always visible
  if (el.adminNodeSearch) el.adminNodeSearch.value = '';
  loadAdminNode(selectedNodeId);
}

// BUG-05 FIX: rebuilds <select> options on each keystroke instead of using
// style.display='none' on <option> (unreliable in Safari + mobile browsers).
function filterAdminNodeSelect() {
  const q        = (el.adminNodeSearch?.value || '').trim().toLowerCase();
  const oldValue = el.adminNodeSelect.value || selectedNodeId;
  const filtered = NODES.slice().sort(byId).filter(n => !q || n.id.toLowerCase().includes(q));
  el.adminNodeSelect.innerHTML = filtered
    .map(n => `<option value="${escapeAttr(n.id)}">${escapeHtml(n.id)}</option>`)
    .join('');
  if (filtered.find(n => n.id === oldValue)) {
    el.adminNodeSelect.value = oldValue;
  } else if (filtered.length) {
    el.adminNodeSelect.value = filtered[0].id;
    loadAdminNode(filtered[0].id);
  }
}

// Populates admin node form fields from the given node id.
// Called by populateAdminNodeSelect, map click, and adminNodeSelect change.
function loadAdminNode(id) {
  const n = nodeMap[id];
  if (!n) return;
  selectedNodeId = id;
  if (mode === 'connection') connectionSourceId = id;
  refreshModeBadge();
  el.adminNodeSelect.value    = id;
  el.adminNodeName.value      = n.id;
  el.adminNodeType.value      = n.type;
  el.adminNodeX.value         = hasPosition(n) ? Math.round(n.x) : '';
  el.adminNodeY.value         = hasPosition(n) ? Math.round(n.y) : '';
  el.adminPreference.value    = Number(n.preference).toFixed(2);
  el.adminAccessible.checked  = n.is_accessible !== false;
  // POT-01: show/hide and populate floor-transition panel
  refreshFloorTransitionFields(n);
  renderConnectionList();
  renderMap();
}

// Building Link panel: parent_building available for ALL node types.
// floor_from / floor_to sub-panel only shown for stairwell / elevator.
// adminParentBuilding is now a <select> — populated with buildings that have floor SVGs.
function refreshFloorTransitionFields(n) {
  const isTransition = n && (n.type === 'stairwell' || n.type === 'elevator');

  // Populate parent_building dropdown — buildings that have uploaded floor SVGs
  if (el.adminParentBuilding) {
    const buildings = Object.keys(FLOOR_SVGS).sort();
    el.adminParentBuilding.innerHTML =
      `<option value="">(none)</option>` +
      buildings.map(b => `<option value="${escapeAttr(b)}">${escapeHtml(b)}</option>`).join('');
    el.adminParentBuilding.value = (n && n.parent_building) ? (n.parent_building || '') : '';
  }

  // floor_from / floor_to only for stairwell / elevator
  if (el.floorTransitionExtra) {
    el.floorTransitionExtra.classList.toggle('hidden', !isTransition);
  }
  if (el.adminFloorFrom) {
    el.adminFloorFrom.value = (isTransition && n?.floor_from) ? n.floor_from : '';
  }
  if (el.adminFloorTo) {
    el.adminFloorTo.value = (isTransition && n?.floor_to) ? n.floor_to : '';
  }
}

function renderConnectionList() {
  const neighbors = getNeighbors(selectedNodeId);
  el.connectionList.innerHTML = neighbors.length
    ? neighbors.map(n => `<span class="pill">${escapeHtml(n)}</span>`).join('')
    : '<span class="pill">No connections</span>';
}

// Read-only neighbour query — used only by renderConnectionList
function getNeighbors(id) {
  const out = [];
  RAW_EDGES.forEach(([a, b]) => {
    if (a === id) out.push(b);
    if (b === id) out.push(a);
  });
  return out.sort((a, b) => a.localeCompare(b));
}

function populateEdgeSelect() {
  const old   = selectedEdgeKey || el.edgeSelect.value;
  const edges = getUniqueEdges();
  el.edgeSelect.innerHTML = edges.map(key => {
    const [a, b] = key.split('||');
    return `<option value="${escapeAttr(key)}">${escapeHtml(a)} -> ${escapeHtml(b)}</option>`;
  }).join('');
  selectedEdgeKey = edges.includes(old) ? old : (edges[0] || '');
  el.edgeSelect.value = selectedEdgeKey;
}

function structureNodes() {
  return NODES.filter(n => n.type !== 'intermediate').sort(byId);
}

function populateStructureControls() { /* no-op — see tryOpenBuildingLink */ }

function populateFloorControls() {
  const selected = el.floorBuildingSelect.value;
  el.floorBuildingSelect.innerHTML = structureNodes()
    .map(n => `<option value="${escapeAttr(n.id)}">${escapeHtml(n.id)}</option>`)
    .join('');
  if (nodeMap[selected]) el.floorBuildingSelect.value = selected;
  renderFloorAssetList();
  // Phase B: refresh permission button for current building
  updateFloorPermissionBtn(el.floorBuildingSelect.value);
}

function renderFloorAssetList() {
  const b      = el.floorBuildingSelect.value;
  const floors = FLOOR_SVGS[b] ? Object.keys(FLOOR_SVGS[b]).sort() : [];
  el.floorAssetList.innerHTML = floors.length
    ? floors.map(f =>
        `<div class="floor-item" style="display:inline-flex;gap:6px;align-items:center;">` +
        `<button class="btn small" type="button" data-floor-open="${escapeAttr(f)}">${escapeHtml(floorButtonLabel(b, f))}</button>` +
        `<button class="btn small warn" type="button" data-floor-delete="${escapeAttr(f)}">Delete</button>` +
        `</div>`
      ).join('')
    : '<span class="pill">No floor SVGs yet</span>';
}

function floorButtonLabel(building, floor) {
  const item = FLOOR_SVGS[building]?.[floor];
  if (!item) return floor;
  if (item.storage === 'file-pending') return `${floor} (move file)`;
  return item.path ? `${floor} (map file)` : `${floor} (legacy)`;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 4 — Map rendering
// ══════════════════════════════════════════════════════════════════════════════

function renderMap() {
  renderEdges();
  renderRoute();
  renderNodes();
  renderBends();
  applyTransform();
  renderStats();
}

// FIX RISK-03: convex hull helper (Graham scan) for accurate group boundaries
function convexHull(points) {
  if (points.length < 3) return points;
  const sorted = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const cross   = (O, A, B) => (A.x - O.x) * (B.y - O.y) - (A.y - O.y) * (B.x - O.x);
  const lower   = [];
  const upper   = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function renderGroups() { /* no-op — convex hull group rendering not planned for current scope */ }

// LOGIC-05 FIX: isCanonicalDirection replaces the old 'forward' variable.
// edgeKey() canonicalises so pair[0] is the lexicographically smaller node ID.
// Bend points are stored in canonical order; non-canonical calls reverse them.
function edgePoints(a, b) {
  const na = nodeMap[a];
  const nb = nodeMap[b];
  if (!hasPosition(na) || !hasPosition(nb)) return [];
  const key  = edgeKey(a, b);
  const bends = EDGE_SHAPES[key] || [];
  const pair  = key ? key.split('||') : [];
  const isCanonicalDirection = pair.length === 2 && pair[0] === a;
  const orderedBends = isCanonicalDirection ? bends : bends.slice().reverse();
  return [{ x: na.x, y: na.y }, ...orderedBends, { x: nb.x, y: nb.y }];
}

function pathD(points) {
  if (!points.length) return '';
  return points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
}

function visibleEdgeKeys() {
  const edges = getUniqueEdges();
  if (currentView === 'graph') return [];
  if (mode === 'connection') {
    const source = connectionSourceId || selectedNodeId;
    if (!source) return [];
    return edges.filter(key => key.split('||').includes(source));
  }
  if (mode === 'edit-path' && selectedEdgeKey && edges.includes(selectedEdgeKey)) {
    return [selectedEdgeKey];
  }
  return edges;
}

function renderEdges() {
  el.edgeLayer.innerHTML = visibleEdgeKeys().map(key => {
    const [a, b]  = key.split('||');
    const custom   = Array.isArray(EDGE_SHAPES[key]) && EDGE_SHAPES[key].length;
    const selected = key === selectedEdgeKey ? ' selected' : '';
    const pts      = edgePoints(a, b);
    const unplaced = pts.length ? '' : ' unplaced';
    return `<path class="edge-line${custom ? ' custom' : ''}${selected}${unplaced}" ` +
           `data-edge-key="${escapeAttr(key)}" d="${pathD(pts)}"></path>`;
  }).join('');
}

function renderRoute() {
  const path = routeChangeDraft?.previewPath?.length > 1
    ? routeChangeDraft.previewPath
    : activeRoute?.path;
  if (!path || path.length < 2) {
    el.routeLayer.innerHTML = '';
    return;
  }
  const routePts = [];
  for (let i = 1; i < path.length; i++) {
    const pts = edgePoints(path[i - 1], path[i]);
    if (!pts.length) continue;
    if (routePts.length) pts.shift();
    routePts.push(...pts);
  }
  const d = pathD(routePts);
  el.routeLayer.innerHTML =
    `<path class="route-glow" d="${d}"></path>` +
    `<path class="route-line" d="${d}"></path>`;
}

function renderNodes() {
  // stairwell/elevator hidden in graph view alongside intermediate nodes
  const HIDDEN_IN_GRAPH = new Set(['intermediate', 'stairwell', 'elevator']);
  const nodesToShow = NODES.filter(hasPosition)
    .filter(n => !(currentView === 'graph' && HIDDEN_IN_GRAPH.has(n.type)));

  el.nodeLayer.innerHTML = nodesToShow.map(n => {
    const color      = TYPE_COLORS[n.type] || TYPE_COLORS.intermediate;
    const selected   = n.id === selectedNodeId              ? ' selected'          : '';
    const draft      = routeChangeDraft?.manualPath?.includes(n.id) ? ' route-draft' : '';
    const pivot      = routeChangeDraft?.pivot === n.id     ? ' route-pivot'       : '';
    const locked     = n.preference_locked === true         ? ' preference-locked' : '';
    const limited    = n.is_accessible === false            ? ' stroke-dasharray="2 2"' : '';
    const labelClass = HIDDEN_IN_GRAPH.has(n.type)          ? 'intermediate'       : '';

    // POT-01: stairwell/elevator render as a diamond for instant RE-map recognition
    if (n.type === 'stairwell' || n.type === 'elevator') {
      const s   = 5.5;
      const pts = `${n.x.toFixed(1)},${(n.y - s).toFixed(1)} ` +
                  `${(n.x + s).toFixed(1)},${n.y.toFixed(1)} ` +
                  `${n.x.toFixed(1)},${(n.y + s).toFixed(1)} ` +
                  `${(n.x - s).toFixed(1)},${n.y.toFixed(1)}`;
      return `<g class="node-hit${selected}${draft}${pivot}${locked}" ` +
             `data-node-id="${escapeAttr(n.id)}" data-node-type="${escapeAttr(n.type)}">` +
             `<polygon class="node-dot" points="${pts}" fill="${color}"${limited}></polygon>` +
             `<text class="node-label ${labelClass}" ` +
             `x="${(n.x + 8).toFixed(1)}" y="${(n.y - 8).toFixed(1)}">${escapeHtml(n.id)}</text>` +
             `</g>`;
    }

    const r = n.type === 'intermediate' ? 4.2 : 7.5;
    return `<g class="node-hit${selected}${draft}${pivot}${locked}" ` +
           `data-node-id="${escapeAttr(n.id)}" data-node-type="${escapeAttr(n.type)}">` +
           `<circle class="node-dot" cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" ` +
           `r="${r}" fill="${color}"${limited}></circle>` +
           `<text class="node-label ${labelClass}" ` +
           `x="${(n.x + 9).toFixed(1)}" y="${(n.y - 9).toFixed(1)}">${escapeHtml(n.id)}</text>` +
           `</g>`;
  }).join('');
  scheduleNearLabelUpdate();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 5 — Label proximity and hover effects
// ══════════════════════════════════════════════════════════════════════════════

function updateNearLabels() {
  nearLabelFrame = 0;
  const radiusSq = LABEL_NEAR_RADIUS * LABEL_NEAR_RADIUS;
  const point    = hoverMapPoint;
  Array.from(el.nodeLayer.querySelectorAll('.node-hit')).forEach(nodeEl => {
    const id = nodeEl.dataset.nodeId;
    const n  = nodeMap[id];
    if (!point || !hasPosition(n)) {
      nodeEl.classList.remove('near');
      return;
    }
    const dx = Number(n.x) - point.x;
    const dy = Number(n.y) - point.y;
    nodeEl.classList.toggle('near', (dx * dx + dy * dy) <= radiusSq);
  });
}

function scheduleNearLabelUpdate() {
  if (nearLabelFrame) return;
  nearLabelFrame = requestAnimationFrame(updateNearLabels);
}

function scheduleHoverReveal(point) {
  pendingHoverMapPoint = point;
  el.mapArea.classList.add('label-moving');
  clearTimeout(hoverRevealTimer);
  hoverRevealTimer = setTimeout(() => {
    hoverMapPoint = pendingHoverMapPoint;
    el.mapArea.classList.remove('label-moving');
    scheduleNearLabelUpdate();
  }, HOVER_IDLE_MS);
}

function cancelHoverReveal(clearPoint = false) {
  clearTimeout(hoverRevealTimer);
  hoverRevealTimer    = null;
  pendingHoverMapPoint = null;
  el.mapArea.classList.remove('label-moving');
  if (clearPoint) {
    hoverMapPoint = null;
    scheduleNearLabelUpdate();
  }
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 6 — Zoom / pan session markers
// ══════════════════════════════════════════════════════════════════════════════

function beginZoomSession() {
  el.mapArea.classList.add('zooming');
  clearTimeout(zoomIdleTimer);
  zoomIdleTimer = setTimeout(() => {
    el.mapArea.classList.remove('zooming');
    el.mapArea.classList.remove('panning');
  }, ZOOM_IDLE_MS);
}

function beginPanSession() {
  el.mapArea.classList.add('panning');
  clearTimeout(zoomIdleTimer);
  zoomIdleTimer = setTimeout(() => {
    el.mapArea.classList.remove('panning');
  }, ZOOM_IDLE_MS);
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 7 — Bend and edge shape rendering
// ══════════════════════════════════════════════════════════════════════════════

function renderBends() {
  if (mode !== 'edit-path' || !selectedEdgeKey) {
    el.bendLayer.innerHTML = '';
    return;
  }
  const bends = EDGE_SHAPES[selectedEdgeKey] || [];
  el.bendLayer.innerHTML = bends.map((p, i) =>
    `<circle class="bend-handle" data-bend-index="${i}" cx="${p.x}" cy="${p.y}" r="6"></circle>`
  ).join('');
}

function updateBendHandle(index, point) {
  const handle = Array.from(el.bendLayer.querySelectorAll('.bend-handle'))
    .find(node => Number(node.dataset.bendIndex) === index);
  if (!handle) {
    renderBends();
    return;
  }
  handle.setAttribute('cx', point.x.toFixed(1));
  handle.setAttribute('cy', point.y.toFixed(1));
}

function renderSelectedEdgePreview() {
  if (!selectedEdgeKey) return;
  const [a, b] = selectedEdgeKey.split('||');
  const pts    = edgePoints(a, b);
  const d      = pathD(pts);
  const custom = Array.isArray(EDGE_SHAPES[selectedEdgeKey]) && EDGE_SHAPES[selectedEdgeKey].length;
  const pathEl = Array.from(el.edgeLayer.querySelectorAll('.edge-line'))
    .find(node => node.dataset.edgeKey === selectedEdgeKey);
  if (!pathEl) {
    renderEdges();
  } else {
    pathEl.setAttribute('d', d);
    pathEl.setAttribute('class',
      `edge-line${custom ? ' custom' : ''} selected${pts.length ? '' : ' unplaced'}`);
  }
  const bend = draggingBend ? (EDGE_SHAPES[selectedEdgeKey] || [])[draggingBend.index] : null;
  if (bend) updateBendHandle(draggingBend.index, bend);
  if (activeRoute) renderRoute();
}

function schedulePathShapePreview() {
  if (pathShapeFrame) return;
  pathShapeFrame = requestAnimationFrame(() => {
    pathShapeFrame = 0;
    renderSelectedEdgePreview();
  });
}

function scheduleDraggedNodePreview() {
  if (dragNodeFrame) return;
  dragNodeFrame = requestAnimationFrame(() => {
    dragNodeFrame = 0;
    if (!draggingNode) return;
    // Must use buildUnifiedGraph not rebuildGraph — preserves floor transition edges
    buildUnifiedGraph();
    if (activeRoute) findRoute(false);
    else renderMap();
  });
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 8 — Transform helpers
// ══════════════════════════════════════════════════════════════════════════════

function applyTransform() {
  el.mapStage.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
}

function fitMap() {
  const rect  = el.mapArea.getBoundingClientRect();
  const nextScale = Math.min(rect.width / 840, rect.height / 640);
  scale = Math.max(0.2, Math.min(3, nextScale));
  panX  = (rect.width  - 800 * scale) / 2;
  panY  = (rect.height - 600 * scale) / 2;
  applyTransform();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 9 — Tooltip and toast
// ══════════════════════════════════════════════════════════════════════════════

function showTooltip(id, evt) {
  const n = nodeMap[id];
  if (!n) return;
  lastHoverNode = id;
  el.tooltipTitle.textContent = n.id;
  const lock = n.preference_locked === true ? ' | locked pref' : '';
  let sub = `${n.type} | pref ${Number(n.preference).toFixed(2)}${lock} | ` +
    `${n.is_accessible === false ? 'limited access' : 'accessible'}`;
  // POT-01: surface floor transition info for stairwell/elevator
  if ((n.type === 'stairwell' || n.type === 'elevator') && (n.floor_from || n.floor_to)) {
    const from = n.floor_from || '?';
    const to   = n.floor_to   || '?';
    const bldg = n.parent_building ? ` · ${n.parent_building}` : '';
    sub += ` | ${from}↕${to}${bldg}`;
  }
  el.tooltipSub.textContent = sub;
  const rect = el.mapArea.getBoundingClientRect();
  el.tooltip.style.left    = `${evt.clientX - rect.left + 12}px`;
  el.tooltip.style.top     = `${evt.clientY - rect.top  + 12}px`;
  el.tooltip.style.display = 'block';
}

function hideTooltip() {
  lastHoverNode            = null;
  el.tooltip.style.display = 'none';
}

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.remove('show');
  void el.toast.offsetWidth; // force reflow so transition restarts
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2300);
}

function showPopup(title, body, timeout = 2600) {
  // UI-04 FIX: close button + pointer-events; was not dismissable before
  el.popup.innerHTML =
    `<button class="popup-close" id="popupCloseBtn" aria-label="Dismiss" title="Dismiss">×</button>` +
    `<div class="popup-title">${escapeHtml(title)}</div>` +
    `<div class="popup-body">${escapeHtml(body)}</div>`;
  el.popup.classList.add('show');
  clearTimeout(popupTimer);
  popupTimer = setTimeout(() => el.popup.classList.remove('show'), timeout);
  const closeBtn = el.popup.querySelector('#popupCloseBtn');
  if (closeBtn) closeBtn.addEventListener('click', hidePopup);
}

function hidePopup() {
  clearTimeout(popupTimer);
  popupTimer = null;
  el.popup.classList.remove('show');
}

function checkActiveRouteForInaccessibleNodes(resolved = routeResolved) {
  if (!resolved?.result?.path?.length) {
    lastInaccessibleRouteWarningKey = '';
    hidePopup();
    return;
  }
  const nodes = resolved.result.path.filter(id => nodeMap[id]?.is_accessible === false);
  if (!nodes.length) {
    lastInaccessibleRouteWarningKey = '';
    return;
  }
  const warningKey = nodes.join('||');
  if (warningKey === lastInaccessibleRouteWarningKey) return;
  lastInaccessibleRouteWarningKey = warningKey;
  const listed = nodes.slice(0, 3).join(', ');
  const more   = nodes.length > 3 ? ` and ${nodes.length - 3} more` : '';
  showPopup(
    'Inaccessible Nodes Found',
    `This route uses inaccessible node(s): ${listed}${more}. ` +
    `Consider turning on Accessible routes only.`,
    3600
  );
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 10 — Route display
// ══════════════════════════════════════════════════════════════════════════════

// UI-05 FIX: dynamic objective box — shows contextual guidance based on route state
function updateObjectiveBox(state, detail) {
  const row  = el.objRowRoute;
  const text = el.objRowRouteText;
  if (!row || !text) return;
  row.classList.toggle('done', state === 'done');
  text.textContent = detail;
}

function updateRouteFinalizerPanel() {
  if (!el.routeFinalizerPanel) return;
  const inAdmin  = currentView === 'admin';
  const hasRoute = Boolean(routeResolved && activeRoute?.path?.length > 1);
  el.routeFinalizerPanel.classList.toggle('hidden', !inAdmin);
  el.lockRouteBtn.disabled        = !inAdmin || !hasRoute || isRouteChangeMode();
  el.changeRouteBtn.disabled      = !inAdmin || !hasRoute || isRouteChangeMode();
  el.undoRouteChangeBtn.disabled  = !routeChangeDraft || !routeChangeDraft.pivot;
  el.cancelRouteChangeBtn.disabled = !isRouteChangeMode();
  if (!inAdmin) return;
  if (routeChangeDraft) {
    el.routeFinalizerNote.textContent = routeChangeDraft.pivot
      ? `Changing from ${routeChangeDraft.pivot}. Click connected nodes until ` +
        `${routeChangeDraft.base.to}. Undo removes the last selected node.`
      : 'Click the node or intermediate where the route should start changing.';
  } else if (hasRoute) {
    el.routeFinalizerNote.textContent =
      `${LOCKED_ROUTE_CONSTRAINTS.length} locked route constraint(s). ` +
      `Locks tune edge preferences while Dijkstra still calculates routes.`;
  } else {
    el.routeFinalizerNote.textContent = 'Calculate a route in Admin to tune edge preferences.';
  }
}

// Pure path equality check — used by updateRouteFinalizerPanel and route.js
function pathsEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((id, i) => id === b[i]);
}

function renderRouteResult(resolved) {
  const { result } = resolved;
  if (el.routeFieldStack) el.routeFieldStack.classList.remove('route-error');

  // Phase B: route may mix campus nodes (distance-based cost) and floor nodes
  // (second-based cost). Compute display values accordingly.
  const campusPath  = result.path.filter(id => nodeMap[id]);
  const floorPath   = result.path.filter(id => floorNodeMap[id]);
  const hasFloor    = floorPath.length > 0;

  const meters      = Math.round(getPathDistance(campusPath) * METERS_PER_MAP_UNIT);
  // For floor segments, cost is already in seconds (Option B fixed costs)
  // Campus score is in weighted cost units; approximate walk seconds from meters
  const campusSeconds  = (getPathDistance(campusPath) * METERS_PER_MAP_UNIT) / WALK_SPEED_MPS;
  // Floor segment seconds: count floor edges × FLOOR_TRAVEL_SECONDS_DEFAULT
  //                      + transition edges × FLOOR_TRANSITION_SECONDS_DEFAULT
  let floorSeconds = 0;
  result.path.forEach((id, i) => {
    if (i === 0) return;
    const prev = result.path[i - 1];
    const bothFloor = floorNodeMap[id] && floorNodeMap[prev];
    const isTransition = (nodeMap[prev] && floorNodeMap[id]) ||
                         (floorNodeMap[prev] && nodeMap[id]);
    if (bothFloor)       floorSeconds += FLOOR_TRAVEL_SECONDS_DEFAULT;
    if (isTransition)    floorSeconds += FLOOR_TRANSITION_SECONDS_DEFAULT;
  });
  const totalSeconds  = campusSeconds + floorSeconds;
  const walkMinutes   = Math.max(1, Math.ceil(totalSeconds / 60));

  el.routeDistance.textContent = meters > 0 ? `${meters}m` : '—';
  el.routeStops.textContent    = String(result.path.length);
  el.routeTime.textContent     = `~${walkMinutes} min`;

  el.routeSteps.innerHTML = result.path.map((id, i) => {
    const n   = nodeMap[id] || floorNodeMap[id];
    const isFloorNode = Boolean(floorNodeMap[id]);
    let sub   = n
      ? `${isFloorNode ? n.building + ' · ' + n.floor : n.type} | ${n.is_accessible === false ? 'limited access' : 'accessible'}`
      : '';
    if (n && (n.type === 'stairwell' || n.type === 'elevator') && (n.floor_from || n.floor_to)) {
      const arrow = n.type === 'elevator' ? '🛗' : '🪜';
      sub += ` | ${arrow} ${n.floor_from || '?'} → ${n.floor_to || '?'}`;
    }
    const draft = routeChangeDraft?.manualPath?.includes(id) ? ' route-draft' : '';
    const pivot = routeChangeDraft?.pivot === id             ? ' route-pivot' : '';
    const tag   = isFloorNode ? ' floor-step' : '';
    // Phase D: add step-check button for D4 visited state
    return `<div class="step${draft}${pivot}${tag}" data-route-node="${escapeAttr(id)}">` +
           `<div class="step-index">${i + 1}</div>` +
           `<div style="flex:1"><div class="step-name">${escapeHtml(isFloorNode ? (n?.label || id) : id)}</div>` +
           `<div class="step-sub">${escapeHtml(sub)}</div></div>` +
           `<button class="step-check" data-step-check="${escapeAttr(id)}" title="Mark as visited" aria-label="Mark step ${i + 1} as visited"></button>` +
           `</div>`;
  }).join('');

  // Phase D: reset navigation state for new route
  visitedSteps = new Set();
  activeStepId = result.path[0] || '';
  renderStepProgress();
  updateVisitedSteps();

  updateRouteFinalizerPanel();
  checkActiveRouteForInaccessibleNodes(resolved);
  updateObjectiveBox('done', `Route found · ${result.path.length} stops · ~${walkMinutes} min`);

  // Phase B: if route has floor segments, auto-open the floor overlay for the
  // first floor encountered — guest permission check happens inside openFloorOverlay
  if (hasFloor) {
    const firstFloorNode = result.path.find(id => floorNodeMap[id]);
    if (firstFloorNode) {
      const fn = floorNodeMap[firstFloorNode];
      if (fn && FLOOR_SVGS[fn.building]) {
        if (el.floorOverlay.classList.contains('open') &&
            floorOverlayBuilding === fn.building) {
          // Overlay already open on correct building — refresh route + phase indicator
          renderFloorRouteLayer();
          // Phase C: if in fullscreen, refresh phase indicator for new route
          if (fullscreenFloor) updateFloorPhaseIndicator();
        } else {
          // openFloorOverlay handles Phase C auto-fullscreen internally
          openFloorOverlay(fn.building, fn.floor);
        }
      }
    }
  }
}

function showRouteEmpty(message, isError = false) {
  if (routeChangeDraft) {
    routeChangeDraft = null;
    if (isRouteChangeMode()) setMode('idle');
  }
  activeRoute    = null;
  routeResolved  = null;
  el.routeDistance.textContent = '--';
  el.routeStops.textContent    = '--';
  el.routeTime.textContent     = '--';
  // UX-01 FIX: pulse amber dots on genuine no-path errors
  if (el.routeFieldStack) el.routeFieldStack.classList.toggle('route-error', isError);
  const msgClass = isError ? ' route-error-msg' : '';
  el.routeSteps.innerHTML = `<div class="admin-note${msgClass}">${escapeHtml(message)}</div>`;
  // Phase D: reset navigation state
  visitedSteps = new Set();
  activeStepId = '';
  if (el.routeProgressWrap) el.routeProgressWrap.classList.add('hidden');
  // Phase C: exit fullscreen when route is cleared
  if (fullscreenFloor) exitFloorFullscreen(false);
  // Option B: clear resume state when user explicitly clears route
  clearResumeState();
  updateFloorIndicatorBadge();
  updateObjectiveBox('pending', 'Select a start and destination to plan your route');
  renderMap();
  updateRouteFinalizerPanel();
}

function clearRoute() {
  showRouteEmpty('Route cleared. Select start and destination.');
}

// Structure Groups (Option B): any campus node with parent_building set is a
// "building entry node." In Graph view, tapping it opens that building's floor overlay.
// Called from selectLocationItem, routeStepClick (campus nodes), and map node click.
// Only fires in Graph view — Admin view keeps normal editor behaviour.
function tryOpenBuildingLink(nodeId) {
  if (currentView !== 'graph') return false;
  const n = nodeMap[nodeId];
  if (!n || !n.parent_building) return false;
  if (!FLOOR_SVGS[n.parent_building]) return false;
  openFloorOverlay(n.parent_building);
  return true;
}

function selectLocationItem(item) {
  const id   = item.dataset.id;
  const kind = item.dataset.kind;

  if (kind === 'floor-node') {
    const fn = floorNodeMap[id];
    if (!fn) return;
    const activeSelect = el.fromSelect.value ? el.toSelect : el.fromSelect;
    if (![...activeSelect.options].some(o => o.value === id)) {
      const opt = document.createElement('option');
      opt.value       = id;
      opt.textContent = `${fn.label || fn.id} (${fn.building} · ${fn.floor})`;
      activeSelect.appendChild(opt);
    }
    activeSelect.value = id;
    if (FLOOR_SVGS[fn.building]) openFloorOverlay(fn.building, fn.floor);
    return;
  }

  // Campus node
  if (nodeMap[id]) {
    selectedNodeId = id;
    loadAdminNode(id);
    centerOnNode(id);
    // Structure Groups: auto-open building floor overlay in Graph view
    tryOpenBuildingLink(id);
  }
}

function centerOnNode(id) {
  const n = nodeMap[id];
  if (!hasPosition(n)) {
    showToast('Node is unplaced. Use Admin placement.');
    return;
  }
  const rect = el.mapArea.getBoundingClientRect();
  panX = rect.width  / 2 - n.x * scale;
  panY = rect.height / 2 - n.y * scale;
  applyTransform();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 11 — Floor overlay
// ══════════════════════════════════════════════════════════════════════════════

function openFloorOverlay(building = el.floorBuildingSelect.value, floor = null) {
  // Phase B: guest permission check
  if (!canViewFloorPlan(building)) {
    showToast('Floor plan access restricted for this building');
    showPopup(
      'Access Restricted',
      `Floor plans for "${building}" are not publicly available. ` +
      `Contact the administrator for access.`,
      3200
    );
    return;
  }
  const floors = FLOOR_SVGS[building] || {};
  floorOverlayBuilding = building;
  floorOverlayFloor    = floor || '';
  el.floorTitle.textContent    = building || 'Floor Plan';
  el.floorSubtitle.textContent = Object.keys(floors).length
    ? 'Uploaded SVG floor assets'
    : 'No uploaded floor SVGs';
  floorZoom = 1;
  floorPanX = 0;
  floorPanY = 0;
  el.floorOverlay.classList.add('open');
  renderFloorTabs(building, floor);
  renderFloorNodeLayer();
  renderFloorRouteLayer();
  updateFloorIndicatorBadge();

  // Phase C: auto-enter fullscreen in Graph view when active route has floor segments
  if (currentView === 'graph' && activeRoute?.path) {
    const hasFloorSegment = activeRoute.path.some(id => {
      const fn = floorNodeMap[id];
      return fn && fn.building === building;
    });
    if (hasFloorSegment && !fullscreenFloor) {
      enterFloorFullscreen(building, floor || floorOverlayFloor);
    }
  }
}

function renderFloorTabs(building, activeFloor = null) {
  const floors = FLOOR_SVGS[building] || {};
  const keys   = Object.keys(floors).sort();

  // D5: compute step counts per floor for the active route
  const stepCountByFloor = {};
  if (activeRoute?.path) {
    activeRoute.path.forEach(id => {
      const fn = floorNodeMap[id];
      if (fn && fn.building === building) {
        stepCountByFloor[fn.floor] = (stepCountByFloor[fn.floor] || 0) + 1;
      }
    });
  }

  el.floorTabs.innerHTML = keys.map(f => {
    const stepCount = stepCountByFloor[f] || 0;
    const badge     = stepCount > 0
      ? `<span class="floor-step-badge" title="${stepCount} route step(s) on this floor">${stepCount}</span>`
      : '';
    return `<div style="display:inline-flex;gap:6px;align-items:center;">` +
      `<button class="btn small${f === (activeFloor || floorOverlayFloor) ? ' primary' : ''}" ` +
      `type="button" data-floor-tab="${escapeAttr(f)}">${escapeHtml(floorButtonLabel(building, f))}${badge}</button>` +
      `<button class="btn small warn" type="button" data-floor-delete="${escapeAttr(f)}">Delete</button>` +
      `</div>`;
  }).join('');

  if (!keys.length) {
    el.floorCanvas.innerHTML =
      `<div class="floor-empty">No floor SVG uploaded for ${escapeHtml(building || 'this building')}.</div>`;
    return;
  }
  const nextFloor = activeFloor && floors[activeFloor]
    ? activeFloor
    : (floorOverlayFloor && floors[floorOverlayFloor] ? floorOverlayFloor : keys[0]);
  floorOverlayBuilding = building;
  floorOverlayFloor    = nextFloor;
  renderFloorSvg(building, nextFloor);
}

function renderFloorSvg(building, floor) {
  const item = FLOOR_SVGS[building]?.[floor];
  if (!item) return;
  floorOverlayBuilding = building;
  floorOverlayFloor    = floor;
  floorZoom  = 1;
  floorPanX  = 0;
  floorPanY  = 0;
  if (item.path) {
    el.floorCanvas.innerHTML =
      `<div class="floor-stage">` +
      `<img class="floor-svg-file" src="${escapeAttr(item.path)}" ` +
      `alt="${escapeAttr(`${building} ${floor} floor SVG`)}"></div>`;
    el.floorSubtitle.textContent = `${floor} | ${item.fileName || item.name || 'map SVG file'}`;
    applyFloorTransform();
    renderFloorNodeLayer();
    renderFloorRouteLayer();
    updateFloorIndicatorBadge();
    return;
  }
  el.floorCanvas.innerHTML = `<div class="floor-stage">${sanitizeSvg(item.svg || '')}</div>`;
  el.floorSubtitle.textContent = `${floor} | ${item.name || 'legacy uploaded SVG'}`;
  applyFloorTransform();
  renderFloorNodeLayer();
  renderFloorRouteLayer();
  updateFloorIndicatorBadge();
}

function applyFloorTransform() {
  const stage = el.floorCanvas.firstElementChild;
  if (!stage) return;
  stage.style.transform = `translate(${floorPanX}px, ${floorPanY}px) scale(${floorZoom})`;
  syncFloorNodeLayerTransform();
}

function zoomFloor(factor, sx, sy) {
  const old  = floorZoom;
  const next = clamp(floorZoom * factor, 0.6, 3);
  if (!Number.isFinite(sx) || !Number.isFinite(sy)) {
    floorZoom = next;
    applyFloorTransform();
    return;
  }
  const mx = (sx - floorPanX) / old;
  const my = (sy - floorPanY) / old;
  floorZoom = next;
  floorPanX = sx - mx * floorZoom;
  floorPanY = sy - my * floorZoom;
  applyFloorTransform();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 12 — SVG sanitizer (DOM-based, lives here not engine.js)
// ══════════════════════════════════════════════════════════════════════════════

// Also called by state.js loadState() for legacy item.svg values — safe because
// function declarations hoist before loadState() runs at init time.
function sanitizeSvg(svgText) {
  // FIX RISK-02: DOM-based sanitizer replaces old regex approach.
  const BLOCKED_TAGS       = /^(script|iframe|object|embed|foreignobject|use)$/i;
  const BLOCKED_ATTR_RE    = /^on\w+/i;
  const BLOCKED_ATTR_NAMES = new Set(['href', 'xlink:href', 'src', 'action', 'formaction']);
  // BUG-04 FIX: allowlist relative and https?:// only; blocks data:, vbscript:, javascript:
  const SAFE_HREF = /^(https?:\/\/|\/[^/]|\.\.?\/|[^:]+$)/i;

  let doc;
  try {
    doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  } catch (_) {
    return '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
  }
  if (!doc || !doc.documentElement || doc.querySelector('parsererror')) {
    return '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
  }
  const walker       = doc.createTreeWalker(doc.documentElement, NodeFilter.SHOW_ELEMENT);
  const nodesToRemove = [];
  let node = walker.currentNode;
  while (node) {
    if (BLOCKED_TAGS.test(node.tagName)) {
      nodesToRemove.push(node);
    } else {
      Array.from(node.attributes).forEach(attr => {
        if (BLOCKED_ATTR_RE.test(attr.name)) {
          node.removeAttribute(attr.name);
        } else if (BLOCKED_ATTR_NAMES.has(attr.name.toLowerCase())) {
          if (!SAFE_HREF.test(attr.value)) node.removeAttribute(attr.name);
        }
      });
    }
    node = walker.nextNode();
  }
  nodesToRemove.forEach(n => n.parentNode?.removeChild(n));
  return doc.documentElement.outerHTML;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 13 — View switcher
// ══════════════════════════════════════════════════════════════════════════════

function populateFloorNodeStairwellSelect(building, floor) {
  if (!el.floorNodeStairwellSelect) return;
  // Show only stairwell/elevator campus nodes that serve the given building+floor
  const options = NODES
    .filter(n => (n.type === 'stairwell' || n.type === 'elevator') &&
                 n.parent_building === building &&
                 (n.floor_from === floor || n.floor_to === floor))
    .sort(byId)
    .map(n => `<option value="${escapeAttr(n.id)}">${escapeHtml(n.id)}</option>`)
    .join('');
  el.floorNodeStairwellSelect.innerHTML =
    `<option value="">(none — no stairwell connection)</option>${options}`;
}

function updateFloorPermissionBtn(building) {
  if (!el.floorPermissionBtn || !el.floorPermissionNote) return;
  const isPublic = FLOOR_PERMISSIONS[building]?.public === true;
  el.floorPermissionBtn.textContent = isPublic ? 'Revoke Public Access' : 'Grant Public Access';
  el.floorPermissionBtn.className   = isPublic ? 'btn warn' : 'btn primary';
  el.floorPermissionNote.textContent = isPublic
    ? `✓ Guests can view floor plans for ${building}`
    : `Floor plans for ${building} are restricted to Admin only`;
}

function setView(view) {
  currentView = view;
  // Phase B: admin view gets full access; graph view respects permissions
  currentUserRole = view === 'admin' ? 'admin' : 'guest';
  if (view !== 'admin' && routeChangeDraft) cancelRouteChange({ silent: true });
  document.querySelectorAll('.area-tab').forEach(x =>
    x.classList.toggle('active', x.dataset.view === view)
  );
  document.querySelectorAll('.section[data-view]').forEach(section => {
    const views = section.dataset.view.split(' ');
    section.style.display = views.includes(view) ? '' : 'none';
  });
  // UI-01 FIX: title dynamically reflects view context
  if (el.mapChromeTitle) {
    el.mapChromeTitle.textContent = view === 'admin'
      ? 'Campus Map — Admin Placement Layer'
      : 'Silicon University Campus';
  }
  // Phase B: role badge — visible in graph view only
  if (el.roleBadge) {
    el.roleBadge.style.display = view === 'graph' ? '' : 'none';
    el.roleBadge.textContent   = 'Guest View';
    el.roleBadge.className     = 'role-badge role-guest';
  }
  if (el.floorAdminPanel) el.floorAdminPanel.classList.toggle('hidden', view !== 'admin');
  if (el.searchInput) {
    el.searchInput.placeholder = view === 'graph'
      ? 'Search buildings, rooms and fields'
      : 'Search buildings, fields, intermediate nodes';
  }
  populateSearchList();
  updateRouteFinalizerPanel();
  renderMap();
  if (view === 'admin') document.querySelector('details.admin-block')?.scrollIntoView({ block: 'start' });
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 14 — Floor node layer rendering (Phase A)
// ══════════════════════════════════════════════════════════════════════════════

function renderFloorNodeLayer() {
  const svgEl = el.floorNodeLayerSvg;
  const edgeEl = el.floorEdgeLayerSvg;
  if (!svgEl || !edgeEl) return;

  const building = floorOverlayBuilding;
  const floor    = floorOverlayFloor;
  if (!building || !floor) { svgEl.innerHTML = ''; edgeEl.innerHTML = ''; return; }

  // Filter to nodes on the current building+floor
  const nodes = FLOOR_NODES.filter(n => n.building === building && n.floor === floor && n.placed);
  const nodeIds = new Set(nodes.map(n => n.id));

  // Edges — only those where both endpoints are on this floor
  const edges = FLOOR_EDGES.filter(([a, b]) => nodeIds.has(a) && nodeIds.has(b));

  // Scale: floor nodes use SVG-space coordinates, but the overlay is zoomed/panned
  // via floorZoom/floorPanX/floorPanY applied to the floor-stage div.
  // The SVG overlay has pointer-events:none and is positioned over the same canvas.
  // We apply the same transform to a <g> wrapper so nodes track the image correctly.
  const tx = `translate(${floorPanX},${floorPanY}) scale(${floorZoom})`;

  // Render edges
  edgeEl.innerHTML = `<g transform="${tx}">` +
    edges.map(([a, b]) => {
      const na = floorNodeMap[a];
      const nb = floorNodeMap[b];
      if (!na || !nb) return '';
      return `<line class="floor-edge-line" ` +
        `x1="${na.svg_x}" y1="${na.svg_y}" x2="${nb.svg_x}" y2="${nb.svg_y}"></line>`;
    }).join('') +
    '</g>';

  // Render nodes
  svgEl.innerHTML = `<g transform="${tx}">` +
    nodes.map(n => {
      const color    = TYPE_COLORS[n.type] || TYPE_COLORS.intermediate;
      const selected = n.id === selectedFloorNodeId ? ' floor-node-selected' : '';
      const limited  = n.is_accessible === false ? ' stroke-dasharray="2 2"' : '';
      return `<g class="floor-node-hit${selected}" data-floor-node-id="${escapeAttr(n.id)}"
                style="pointer-events:all;cursor:pointer;">
        <circle cx="${n.svg_x}" cy="${n.svg_y}" r="8" fill="${color}"
          stroke="#fff" stroke-width="1.5"${limited}></circle>
        <text x="${n.svg_x + 10}" y="${n.svg_y - 10}"
          fill="#fff" font-size="11" font-family="Share Tech Mono,monospace"
          paint-order="stroke" stroke="#000a" stroke-width="3">${escapeHtml(n.label || n.id)}</text>
      </g>`;
    }).join('') +
    '</g>';
  // Refresh route overlay whenever nodes redraw
  renderFloorRouteLayer();
}

// Re-apply floor node layer transform when floor pans/zooms
// Called from applyFloorTransform in render.js
// ── Phase A-coord: floor route layer ─────────────────────────────────────────
// Draws the active route's floor segment as an animated path inside the overlay.
// Only nodes on the current floorOverlayBuilding + floorOverlayFloor are drawn.
// Straight-line segments (Option A). Curved floor paths via FLOOR_EDGE_SHAPES_FLOOR deferred to future phase.
function renderFloorRouteLayer() {
  const routeEl = el.floorRouteLayerSvg;
  if (!routeEl) return;

  const path     = activeRoute?.path;
  const building = floorOverlayBuilding;
  const floor    = floorOverlayFloor;

  if (!path || !building || !floor) { routeEl.innerHTML = ''; return; }

  // Collect consecutive floor node pairs on this building+floor
  const segments = [];
  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1];
    const curr = path[i];
    const np   = floorNodeMap[prev];
    const nc   = floorNodeMap[curr];
    if (np && nc &&
        np.building === building && np.floor === floor &&
        nc.building === building && nc.floor === floor) {
      segments.push([np, nc]);
    }
  }

  if (!segments.length) { routeEl.innerHTML = ''; return; }

  const tx = `translate(${floorPanX},${floorPanY}) scale(${floorZoom})`;

  // Build a continuous path string for chained segments
  const points = [];
  segments.forEach(([na, nb], i) => {
    if (i === 0) points.push(`M${na.svg_x.toFixed(1)} ${na.svg_y.toFixed(1)}`);
    points.push(`L${nb.svg_x.toFixed(1)} ${nb.svg_y.toFixed(1)}`);
  });
  const d = points.join(' ');

  // Decision 4: reuse campus route CSS classes for consistent animated pulse
  routeEl.innerHTML =
    `<g transform="${tx}">` +
    `<path class="route-glow" d="${d}"></path>` +
    `<path class="route-line" d="${d}"></path>` +
    `</g>`;
}

function syncFloorNodeLayerTransform() {
  const svgEl   = el.floorNodeLayerSvg;
  const edgeEl  = el.floorEdgeLayerSvg;
  const routeEl = el.floorRouteLayerSvg;
  const tx = `translate(${floorPanX},${floorPanY}) scale(${floorZoom})`;
  [svgEl, edgeEl, routeEl].forEach(el => {
    if (el?.firstElementChild) el.firstElementChild.setAttribute('transform', tx);
  });
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 15 — Phase D: Navigation UX polish
// ══════════════════════════════════════════════════════════════════════════════

// D4: Render step progress bar above route steps panel
function renderStepProgress() {
  if (!el.routeProgressWrap || !el.routeProgressFill || !el.routeProgressLabel) return;
  const path = activeRoute?.path;
  if (!path || path.length < 2) {
    el.routeProgressWrap.classList.add('hidden');
    return;
  }
  el.routeProgressWrap.classList.remove('hidden');
  const total   = path.length;
  const visited = path.filter(id => visitedSteps.has(id)).length;
  const pct     = Math.round((visited / total) * 100);
  el.routeProgressFill.style.width = `${pct}%`;
  el.routeProgressFill.style.background = pct === 100 ? 'var(--green)' : 'var(--accent)';
  el.routeProgressLabel.textContent = pct === 100
    ? '✓ Route complete'
    : `${visited} / ${total} steps visited`;
}

// D4: Re-render route steps with visited/active states applied
// Called after visitedSteps or activeStepId changes — does not
// rebuild the full HTML, just toggles CSS classes for performance.
function updateVisitedSteps() {
  Array.from(el.routeSteps.querySelectorAll('.step[data-route-node]')).forEach(stepEl => {
    const id = stepEl.dataset.routeNode;
    stepEl.classList.toggle('step-visited', visitedSteps.has(id));
    stepEl.classList.toggle('step-active',  id === activeStepId);
    const checkBtn = stepEl.querySelector('.step-check');
    if (checkBtn) checkBtn.textContent = visitedSteps.has(id) ? '✓' : '';
  });
  renderStepProgress();
  // Phase C: refresh phase indicator step count as user checks off steps
  if (fullscreenFloor) updateFloorPhaseIndicator();

  // Auto-scroll the next unvisited step into view
  const next = Array.from(el.routeSteps.querySelectorAll('.step[data-route-node]'))
    .find(s => !visitedSteps.has(s.dataset.routeNode));
  next?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// D1 + D3: Focus a floor node — open/switch overlay, pan+zoom to the node,
// and pulse-highlight it.
function focusFloorNode(id) {
  const fn = floorNodeMap[id];
  if (!fn || !fn.placed) return;

  // D3: if overlay is already open on same building but different floor, switch tab
  if (el.floorOverlay.classList.contains('open') &&
      floorOverlayBuilding === fn.building &&
      floorOverlayFloor !== fn.floor) {
    renderFloorSvg(fn.building, fn.floor);
  } else if (!el.floorOverlay.classList.contains('open') ||
             floorOverlayBuilding !== fn.building) {
    // D1: open overlay if not open, or open for correct building
    openFloorOverlay(fn.building, fn.floor);
  }

  // Pan + zoom so node is centred in the floor canvas at a comfortable zoom
  const rect    = el.floorCanvas.getBoundingClientRect();
  const targetZoom = Math.max(floorZoom, 1.4);
  floorZoom = targetZoom;
  floorPanX = rect.width  / 2 - fn.svg_x * floorZoom;
  floorPanY = rect.height / 2 - fn.svg_y * floorZoom;
  applyFloorTransform();

  // Pulse-highlight the node
  highlightActiveFloorNode(id);
}

// D1: Apply the floor-node-active CSS class to the target node element,
// remove it from the previous one. The CSS animation fires via the class toggle.
function highlightActiveFloorNode(id) {
  const overlay = el.floorNodeLayerSvg;
  if (!overlay) return;
  // Remove active class from any previously highlighted node
  overlay.querySelectorAll('.floor-node-active').forEach(g =>
    g.classList.remove('floor-node-active')
  );
  // Add to the target
  const g = overlay.querySelector(`[data-floor-node-id="${CSS.escape(id)}"]`);
  if (g) {
    g.classList.add('floor-node-active');
    // Auto-remove after animation completes (2 × 0.8s = 1.6s)
    setTimeout(() => g.classList.remove('floor-node-active'), 1700);
  }
}

// D2: Update floor indicator badge in map chrome
function updateFloorIndicatorBadge() {
  if (!el.floorIndicatorBadge) return;
  const isOpen = el.floorOverlay.classList.contains('open');
  if (!isOpen || !floorOverlayBuilding) {
    el.floorIndicatorBadge.classList.add('hidden');
    return;
  }
  el.floorIndicatorBadge.classList.remove('hidden');
  el.floorIndicatorBadge.textContent =
    `⬡ ${floorOverlayBuilding} · ${floorOverlayFloor || '—'}`;
  el.floorIndicatorBadge.title = 'Click to re-open floor overlay';
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 16 — Phase C: Sequential view
// ══════════════════════════════════════════════════════════════════════════════

// Enter fullscreen floor navigation mode.
// Called when a floor-node step is tapped in Graph view (Decision 1 Option C)
// or when the route result has floor segments (auto-enter on route found).
// The floor overlay expands to cover the full screen; the "← Campus" back
// button appears; the close button is hidden to avoid accidental dismissal.
function enterFloorFullscreen(building, floor) {
  if (!building) return;
  fullscreenFloor = true;

  // Ensure overlay is open on correct building/floor first
  if (!el.floorOverlay.classList.contains('open') ||
      floorOverlayBuilding !== building) {
    openFloorOverlay(building, floor || null);
  } else if (floor && floorOverlayFloor !== floor) {
    renderFloorSvg(building, floor);
  }

  el.floorOverlay.classList.add('fullscreen', 'fullscreen-enter');
  el.floorOverlay.addEventListener('animationend', () => {
    el.floorOverlay.classList.remove('fullscreen-enter');
  }, { once: true });

  // Show back button, hide close button
  if (el.floorBackBtn)  el.floorBackBtn.style.display  = '';
  if (el.closeFloorBtn) el.closeFloorBtn.style.display = 'none';

  // Phase indicator: show which building/floor we're navigating
  updateFloorPhaseIndicator();
  // Fit floor to new fullscreen dimensions
  floorZoom = 1; floorPanX = 0; floorPanY = 0;
  applyFloorTransform();
}

// Exit fullscreen floor navigation mode — returns to normal overlay or closes.
// Called by: back button, campus-node step tap, close (if admin forces it).
function exitFloorFullscreen(keepOpen = false) {
  if (!fullscreenFloor) return;
  fullscreenFloor = false;

  el.floorOverlay.classList.add('fullscreen-exit');
  el.floorOverlay.addEventListener('animationend', () => {
    el.floorOverlay.classList.remove('fullscreen-exit', 'fullscreen');
    if (!keepOpen) el.floorOverlay.classList.remove('open');
    // Restore close button, hide back button
    if (el.floorBackBtn)  el.floorBackBtn.style.display  = 'none';
    if (el.closeFloorBtn) el.closeFloorBtn.style.display = '';
    if (el.floorPhaseIndicator) el.floorPhaseIndicator.classList.add('hidden');
    updateFloorIndicatorBadge();
  }, { once: true });
}

// Phase C: update the breadcrumb text inside the floor overlay header
function updateFloorPhaseIndicator() {
  if (!el.floorPhaseIndicator || !el.floorPhaseLabel) return;
  if (!fullscreenFloor) {
    el.floorPhaseIndicator.classList.add('hidden');
    return;
  }
  el.floorPhaseIndicator.classList.remove('hidden');
  // Count remaining unvisited floor steps for this building
  const path = activeRoute?.path || [];
  const remaining = path.filter(id => {
    const fn = floorNodeMap[id];
    return fn && fn.building === floorOverlayBuilding && !visitedSteps.has(id);
  }).length;
  const total = path.filter(id => {
    const fn = floorNodeMap[id];
    return fn && fn.building === floorOverlayBuilding;
  }).length;
  el.floorPhaseLabel.textContent = total > 0
    ? `${floorOverlayBuilding} · ${floorOverlayFloor} · ${remaining}/${total} steps remaining`
    : `${floorOverlayBuilding} · ${floorOverlayFloor}`;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 17 — Option B: Resume navigation banner
// ══════════════════════════════════════════════════════════════════════════════

// Show the resume banner with route details from a saved state.
// Called from events.js init sequence after loadState + renderAll.
function showResumeBanner(state) {
  if (!el.resumeBanner || !el.resumeBannerLabel) return;
  const toLabel = floorNodeMap[state.to]
    ? `${floorNodeMap[state.to].label || state.to} (${floorNodeMap[state.to].floor})`
    : (nodeMap[state.to] ? state.to : state.to);
  el.resumeBannerLabel.textContent =
    `Resume: ${escapeHtml(state.from)} → ${escapeHtml(toLabel)}`;
  el.resumeBanner.classList.remove('hidden');
}

function hideResumeBanner() {
  if (el.resumeBanner) el.resumeBanner.classList.add('hidden');
}
