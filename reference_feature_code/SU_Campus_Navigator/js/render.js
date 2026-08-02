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
  refreshNodeTypeSelects();
  renderNodeTypePanel();
  populateRouteSelects();
  populateSearchList();
  populateAdminNodeSelect();
  populateEdgeSelect();
  populateStructureControls();
  renderFloorRegistryPanel();
  renderFloorEditorPickers();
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

// Legend entries are whatever the registry flags with legend:true, so a custom
// type shows up here the moment the admin ticks the box.
function renderLegend() {
  const items = nodeTypeIds()
    .map(id => [id, nodeTypeSpec(id)])
    .filter(([, spec]) => spec && spec.legend === true);
  el.legendGrid.innerHTML = items.map(([id, spec]) =>
    `<div class="legend-item">` +
    `<span class="legend-swatch" style="background:${escapeAttr(spec.color)}"></span>` +
    `${escapeHtml(spec.label || id)}</div>`
  ).join('');
}

// ── Node type dropdowns ───────────────────────────────────────────────────────
// Three selects offer the same list (Node Editor, floor new-node, floor node
// editor). They were three hardcoded copies in index.html that had already
// drifted out of order; now they are filled from the registry.
function nodeTypeOptionsHtml(selected) {
  return nodeTypeIds().map(id => {
    const spec = nodeTypeSpec(id);
    const mark = id === selected ? ' selected' : '';
    const name = spec?.label && spec.label.toLowerCase() !== id
      ? `${id} — ${spec.label}`
      : id;
    return `<option value="${escapeAttr(id)}"${mark}>${escapeHtml(name)}</option>`;
  }).join('');
}

// Repopulates every type select, keeping the current choice where it still
// exists. Called from renderAll(), so any type edit propagates on the next render.
function refreshNodeTypeSelects() {
  [el.adminNodeType, el.floorNewNodeType, el.floorNodeType].forEach(select => {
    if (!select) return;
    const keep = select.value;
    select.innerHTML = nodeTypeOptionsHtml(keep);
    // A type that was just deleted leaves the select on its first entry rather
    // than on a value normalizeType() would reject at save time.
    if (VALID_TYPES.has(keep)) select.value = keep;
  });
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 3 — Sidebar selects and lists
// ══════════════════════════════════════════════════════════════════════════════

function optionLabelForNode(n) {
  const access    = n.is_accessible === false ? ' [limited]'  : '';
  const position  = hasPosition(n)            ? ''            : ' [unplaced]';
  return `${n.id} (${n.type})${position}${access}`;
}

// optionLabelForNode() is campus-shaped — `id (type)` — which reads badly for a
// floor node whose id is the long "Building / Floor / Label" composite. Inside a
// building optgroup the label and floor are what identify it.
function floorOptionLabel(n) {
  const access = n.is_accessible === false ? ' [limited]' : '';
  return `${n.label || n.id} (${n.floor})${access}`;
}

// Floor nodes as route endpoints, grouped per building.
//
// Two filters, the same ones the campus list applies: connectors are wiring
// rather than destinations, and dijkstra() returns null for an endpoint without
// a position — listing an unplaced node would offer a route that can never
// resolve.
//
// Floor plan *view* permission is deliberately not consulted. canViewFloorPlan()
// gates seeing a plan, not routing to a room, and populateSearchList() already
// lists floor nodes regardless — filtering here would let a guest find a
// destination in search that is missing from the dropdown.
function floorRouteOptionsHtml() {
  const usable = FLOOR_NODES.filter(n => !isConnectorType(n.type) && hasPosition(n));
  if (!usable.length) return '';

  const byBuilding = {};
  usable.forEach(n => {
    if (!byBuilding[n.building]) byBuilding[n.building] = [];
    byBuilding[n.building].push(n);
  });

  return Object.keys(byBuilding).sort().map(building => {
    // Registry order, not alphabetical: floorKeysInOrder() exists precisely
    // because sorting produced "1F, 2F, BASEMENT, GF". A floor dropped from the
    // registry can still hold nodes, so its floors are appended rather than
    // ranked last-and-forgotten — losing them here would hide real destinations.
    const known = floorKeysInOrder(building);
    const extra = [...new Set(byBuilding[building].map(n => n.floor))]
      .filter(f => !known.includes(f)).sort();
    const order = [...known, ...extra];
    const rank  = f => {
      const i = order.indexOf(f);
      return i < 0 ? order.length : i;
    };

    const opts = byBuilding[building].slice()
      .sort((a, b) =>
        rank(a.floor) - rank(b.floor) ||
        (a.label || a.id).localeCompare(b.label || b.id))
      .map(n => `<option value="${escapeAttr(n.id)}">${escapeHtml(floorOptionLabel(n))}</option>`)
      .join('');
    return `<optgroup label="${escapeAttr(building)}">${opts}</optgroup>`;
  }).join('');
}

function populateRouteSelects() {
  const selectedFrom = el.fromSelect.value;
  const selectedTo   = el.toSelect.value;
  // Connector types (intermediate, stairwell, elevator, any custom one flagged
  // as such) are wiring — users never navigate *to* one.
  const nodeOptions = NODES
    .filter(n => !isConnectorType(n.type))
    .slice().sort(byId)
    .map(n => `<option value="${escapeAttr(n.id)}">${escapeHtml(optionLabelForNode(n))}</option>`)
    .join('');
  const html = `<option value="">Select location</option>` +
    `<optgroup label="Campus">${nodeOptions}</optgroup>` +
    floorRouteOptionsHtml();
  el.fromSelect.innerHTML = html;
  el.toSelect.innerHTML   = html;
  // Listing floor nodes is also what keeps a floor destination selected across a
  // re-render: this restore only re-applies a value that still has an option,
  // and a floor node picked from search used to have one injected ad hoc — which
  // this rebuild then wiped, silently emptying the destination.
  if ([...el.fromSelect.options].some(o => o.value === selectedFrom)) el.fromSelect.value = selectedFrom;
  if ([...el.toSelect.options].some(o => o.value === selectedTo))     el.toSelect.value   = selectedTo;
}

function populateSearchList() {
  const q = (el.searchInput.value || '').trim().toLowerCase();

  // Campus nodes
  const campusItems = NODES
    // Matches renderNodes(): connectors are not drawn in Graph view, so
    // searching one there would scroll to a marker that is not on screen.
    .filter(n => currentView !== 'graph' || !isConnectorType(n.type))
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
  // optionLabelForNode marks [unplaced] / [limited]. This is the one list an
  // admin uses to fix an unplaced node, so it is the one list that most needs to
  // say which nodes those are. Only .value is ever read off these options, so
  // the label is free to carry the annotation.
  el.adminNodeSelect.innerHTML = NODES.slice().sort(byId)
    .map(n => `<option value="${escapeAttr(n.id)}">${escapeHtml(optionLabelForNode(n))}</option>`)
    .join('');
  selectedNodeId = nodeMap[old] ? old : (NODES[0]?.id || '');
  el.adminNodeSelect.value = selectedNodeId;
  // FIX 3: clear search filter on every rebuild so renamed nodes are always visible
  if (el.adminNodeSearch) el.adminNodeSearch.value = '';
  adminUnplacedOnly = false;
  loadAdminNode(selectedNodeId);
}

// BUG-05 FIX: rebuilds <select> options on each keystroke instead of using
// style.display='none' on <option> (unreliable in Safari + mobile browsers).
function filterAdminNodeSelect() {
  const q        = (el.adminNodeSearch?.value || '').trim().toLowerCase();
  const oldValue = el.adminNodeSelect.value || selectedNodeId;
  const filtered = NODES.slice().sort(byId).filter(n =>
    (!q || n.id.toLowerCase().includes(q)) &&
    (!adminUnplacedOnly || !hasPosition(n))
  );
  el.adminNodeSelect.innerHTML = filtered
    .map(n => `<option value="${escapeAttr(n.id)}">${escapeHtml(optionLabelForNode(n))}</option>`)
    .join('');
  if (filtered.find(n => n.id === oldValue)) {
    el.adminNodeSelect.value = oldValue;
  } else if (filtered.length) {
    el.adminNodeSelect.value = filtered[0].id;
    loadAdminNode(filtered[0].id);
  }
  updateUnplacedFilterNote(filtered.length);
}

// Shows what the list is currently restricted to, and offers the way out. A
// filtered <select> that does not say it is filtered reads as data loss.
function updateUnplacedFilterNote(count) {
  const note = el.adminUnplacedNote;
  if (!note) return;
  note.classList.toggle('hidden', !adminUnplacedOnly);
  if (adminUnplacedOnly) {
    note.innerHTML =
      `Showing <b>${count}</b> unplaced node${count === 1 ? '' : 's'}. ` +
      `Select one, then <b>Place Selected On Map</b>. ` +
      `<button class="btn small" type="button" id="adminShowAllNodesBtn">Show all</button>`;
  }
}

// Entry point for the "N unplaced" chip in the map header.
function showUnplacedNodes() {
  const unplaced = NODES.filter(n => !hasPosition(n));
  if (!unplaced.length) { showToast('Every node is placed'); return; }
  if (currentView !== 'admin') setView('admin');
  adminUnplacedOnly = true;
  if (el.adminNodeSearch) el.adminNodeSearch.value = '';
  filterAdminNodeSelect();
  // The select lives inside a <details>; a filtered list behind a closed
  // summary would look like the click did nothing.
  el.adminNodeSelect?.closest('details')?.setAttribute('open', '');
  el.adminNodeSelect?.scrollIntoView({ block: 'center' });
  showToast(`${unplaced.length} unplaced node${unplaced.length === 1 ? '' : 's'}`);
}

function clearUnplacedFilter() {
  adminUnplacedOnly = false;
  filterAdminNodeSelect();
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
function refreshFloorTransitionFields(n) {
  const isTransition = !!n && isFloorTransitionType(n.type);
  const building     = (n && n.parent_building) || '';

  // Buildings that have at least one mapped floor plan
  if (el.adminParentBuilding) {
    const buildings = Object.keys(FLOOR_SVGS).sort();
    el.adminParentBuilding.innerHTML =
      `<option value="">(none)</option>` +
      buildings.map(b => `<option value="${escapeAttr(b)}">${escapeHtml(b)}</option>`).join('');
    el.adminParentBuilding.value = building;
  }

  // Summary line: how much is already wired to the chosen building. Makes it
  // obvious whether a building is set up before hunting for its overlay.
  if (el.buildingLinkSummary) {
    if (!building) {
      el.buildingLinkSummary.textContent = '';
    } else {
      const linked = NODES.filter(x => x.parent_building === building).length;
      const floors = floorKeysInOrder(building);
      el.buildingLinkSummary.textContent =
        `${linked} campus node${linked === 1 ? '' : 's'} linked · ` +
        `${floors.length} floor${floors.length === 1 ? '' : 's'}: ${floors.join(', ') || 'none'}`;
    }
  }

  // floor_from / floor_to only for stairwell / elevator
  if (el.floorTransitionExtra) {
    el.floorTransitionExtra.classList.toggle('hidden', !isTransition);
  }

  // Floor selects are driven by the building's real floor list. These were free
  // text before, and buildUnifiedGraph() matches floor_from / floor_to against
  // a floor node's `floor` by exact string — so "gf" instead of "GF" silently
  // dropped the transition edge and the route simply never crossed floors.
  const floorKeys = building ? floorKeysInOrder(building) : [];
  const fillFloorSelect = (select, value) => {
    if (!select) return;
    const known = floorKeys.map(f =>
      `<option value="${escapeAttr(f)}">${escapeHtml(f)}</option>`).join('');
    // A value saved before this select existed, or from an edited registry,
    // would otherwise vanish silently on the next save.
    const orphan = value && !floorKeys.includes(value)
      ? `<option value="${escapeAttr(value)}">${escapeHtml(value)} (not in this building)</option>`
      : '';
    select.innerHTML = `<option value="">(none)</option>${known}${orphan}`;
    select.value     = value || '';
  };
  fillFloorSelect(el.adminFloorFrom, (isTransition && n?.floor_from) ? n.floor_from : '');
  fillFloorSelect(el.adminFloorTo,   (isTransition && n?.floor_to)   ? n.floor_to   : '');
}

// ── Node Types panel ─────────────────────────────────────────────────────────
// Lists the live registry with a usage count per type, and drives the add/edit
// form. Unlike the Floor Plan Mapping panel there is no draft copy: a type edit
// is a single small commit, and the form fields are the draft.

function renderNodeTypePanel() {
  if (!el.nodeTypeList) return;

  el.nodeTypeList.innerHTML = nodeTypeIds().map(id => {
    const spec  = nodeTypeSpec(id);
    const use   = nodeTypeUsage(id);
    const total = use.campus + use.floor;
    // Flags worth seeing at a glance — the two that change how a type behaves,
    // plus whether it can be deleted at all.
    const tags = [
      spec.floorTransition ? 'floor transition' : (spec.connector ? 'connector' : ''),
      spec.locked  ? 'fixed'  : '',
      spec.builtin ? '' : 'custom'
    ].filter(Boolean).join(' · ');
    const editing = id === nodeTypeEditing ? ' type-row-editing' : '';
    const meta    = `${id} · pref ${spec.preference.toFixed(2)}${tags ? ' · ' + tags : ''}`;
    return `
      <div class="type-row${editing}">
        <span class="legend-swatch" style="background:${escapeAttr(spec.color)}"></span>
        <span class="type-row-main">
          <span class="type-row-label">${escapeHtml(spec.label)}</span>
          <span class="type-row-meta">${escapeHtml(meta)}</span>
        </span>
        <span class="type-row-count" title="${total} node${total === 1 ? '' : 's'} use this type">${total}</span>
        <button class="btn small" type="button" data-type-edit="${escapeAttr(id)}"
                title="Edit this type">Edit</button>
        <button class="btn small warn" type="button" data-type-del="${escapeAttr(id)}"
                ${spec.locked ? 'disabled title="Routing depends on this type"' : 'title="Delete this type"'}>×</button>
      </div>`;
  }).join('');

  // Reassignment targets: any other type that still exists.
  if (el.nodeTypeReassign) {
    const options = nodeTypeIds().filter(id => id !== nodeTypeDeleting)
      .map(id => `<option value="${escapeAttr(id)}">${escapeHtml(nodeTypeSpec(id).label)} (${escapeHtml(id)})</option>`)
      .join('');
    el.nodeTypeReassign.innerHTML = options;
    // intermediate is locked, so it is always a valid landing spot.
    if (VALID_TYPES.has('intermediate')) el.nodeTypeReassign.value = 'intermediate';
  }

  const deleting = !!nodeTypeDeleting;
  if (el.nodeTypeDeleteRow) el.nodeTypeDeleteRow.classList.toggle('hidden', !deleting);
  if (el.nodeTypeDeleteNote && deleting) {
    const use   = nodeTypeUsage(nodeTypeDeleting);
    const total = use.campus + use.floor;
    el.nodeTypeDeleteNote.textContent = total
      ? `"${nodeTypeDeleting}" is used by ${use.campus} campus node${use.campus === 1 ? '' : 's'} ` +
        `and ${use.floor} floor node${use.floor === 1 ? '' : 's'}. They move to the type below.`
      : `"${nodeTypeDeleting}" is not used by any node.`;
  }

  const editing = !!nodeTypeEditing;
  if (el.nodeTypeFormTitle) {
    el.nodeTypeFormTitle.textContent = editing ? `Edit Type — ${nodeTypeEditing}` : 'Add Type';
  }
  if (el.nodeTypeSaveBtn) el.nodeTypeSaveBtn.textContent = editing ? 'Save Type' : 'Add Type';
  // The id is what every node stores, so it is fixed once the type exists —
  // renaming it would orphan every node carrying it.
  if (el.nodeTypeId) {
    el.nodeTypeId.disabled = editing;
    el.nodeTypeId.title    = editing
      ? 'A type id cannot change — nodes are stored with it. Delete and re-add to rename.'
      : 'Stored on every node of this type. Lowercase letters, digits, underscore.';
  }
  // Behaviour flags of a locked built-in are fixed; its styling is not.
  const lockedSpec = editing ? nodeTypeSpec(nodeTypeEditing) : null;
  const flagsLocked = lockedSpec?.locked === true;
  if (el.nodeTypeConnector)  el.nodeTypeConnector.disabled  = flagsLocked;
  if (el.nodeTypeTransition) el.nodeTypeTransition.disabled = flagsLocked;

  if (el.nodeTypeStatusNote) {
    const custom = Object.keys(NODE_TYPES).filter(id => !NODE_TYPES[id].builtin).length;
    el.nodeTypeStatusNote.textContent = flagsLocked
      ? 'Routing depends on this type — colour, name and preference only.'
      : (custom ? `${custom} custom type${custom === 1 ? '' : 's'}.` : '');
  }
}

// Loads a type into the form for editing, or resets the form to Add mode.
function loadNodeTypeForm(id) {
  nodeTypeEditing = id && VALID_TYPES.has(id) ? id : '';
  const spec = nodeTypeEditing ? nodeTypeSpec(nodeTypeEditing) : null;
  if (el.nodeTypeId)         el.nodeTypeId.value         = nodeTypeEditing;
  if (el.nodeTypeLabel)      el.nodeTypeLabel.value      = spec ? spec.label : '';
  if (el.nodeTypeColor)      el.nodeTypeColor.value      = spec ? spec.color : '#8e44ad';
  if (el.nodeTypePreference) el.nodeTypePreference.value = spec
    ? Number(spec.preference).toFixed(2)
    : String(NODE_TYPE_PREFERENCE_FALLBACK);
  if (el.nodeTypeConnector)  el.nodeTypeConnector.checked  = spec ? spec.connector === true : false;
  if (el.nodeTypeTransition) el.nodeTypeTransition.checked = spec ? spec.floorTransition === true : false;
  if (el.nodeTypeLegend)     el.nodeTypeLegend.checked     = spec ? spec.legend === true : true;
  renderNodeTypePanel();
}

// ── Floor Plan Mapping panel ─────────────────────────────────────────────────
// Edits a working copy (registryDraft) rather than the live registry, so a
// half-finished mapping never reaches FLOOR_SVGS. Save commits it.

function renderFloorRegistryPanel() {
  if (!el.regBuildingSelect) return;
  const registry = registryDraft || effectiveBuildingRegistry();
  const names    = Object.keys(registry).sort();

  if (!names.length) {
    el.regBuildingSelect.innerHTML = '<option value="">(no buildings)</option>';
    el.regNodeList.innerHTML  = '';
    el.regFloorList.innerHTML = '';
    return;
  }
  if (!registrySelected || !registry[registrySelected]) registrySelected = names[0];

  el.regBuildingSelect.innerHTML = names
    .map(b => `<option value="${escapeAttr(b)}">${escapeHtml(b)}</option>`).join('');
  el.regBuildingSelect.value = registrySelected;

  const spec = registry[registrySelected] || {};

  if (el.regPublicToggle) {
    // Matches canViewFloorPlan: unset means visible
    el.regPublicToggle.checked = FLOOR_PERMISSIONS[registrySelected]?.public !== false;
  }

  // Plan file picker options — shared by every wing input
  if (el.regPlanFileList) {
    el.regPlanFileList.innerHTML = FLOOR_PLAN_FILES
      .map(p => `<option value="${escapeAttr(p)}"></option>`).join('');
  }

  // Linked campus nodes
  const linked = Array.isArray(spec.nodes) ? spec.nodes : [];
  el.regNodeList.innerHTML = linked.length
    ? linked.map(id => {
        // A linked name with no campus node behind it is dead weight — usually
        // a node that was renamed or deleted after the mapping was written.
        const missing = nodeMap[id] ? '' : ' reg-missing';
        const title   = nodeMap[id] ? '' : ' title="No campus node has this name"';
        return `<span class="pill${missing}"${title}>${escapeHtml(id)}` +
               `<button type="button" class="reg-x" data-reg-unlink="${escapeAttr(id)}" ` +
               `aria-label="Unlink ${escapeAttr(id)}">×</button></span>`;
      }).join('')
    : '<span class="pill">No campus nodes linked</span>';

  // Candidates: any placed campus node not already linked here
  if (el.regAddNodeSelect) {
    const taken = new Set(linked);
    const opts  = NODES.filter(n => !taken.has(n.id)).sort(byId)
      .map(n => `<option value="${escapeAttr(n.id)}">${escapeHtml(n.id)}</option>`).join('');
    el.regAddNodeSelect.innerHTML = `<option value="">(pick a node to link)</option>${opts}`;
  }

  // Floors, in registry order
  const floors = Array.isArray(spec.floors) ? spec.floors : [];
  el.regFloorList.innerHTML = floors.length
    ? floors.map((f, i) => {
        const wings = Array.isArray(f.wings) ? f.wings : [];
        const rows  = wings.map((w, wi) => `
          <div class="field-row wide reg-wing-row">
            <input class="input" type="text" list="regPlanFileList"
                   value="${escapeAttr(w.path || '')}"
                   data-reg-wing-path="${i}:${wi}" placeholder="maps/…svg"
                   aria-label="Wing ${wi + 1} plan file">
            <button class="btn small warn" type="button" data-reg-wing-del="${i}:${wi}"
                    title="Remove this wing">−</button>
          </div>`).join('');
        return `
          <div class="reg-floor">
            <div class="reg-floor-head">
              <input class="input reg-floor-id" type="text" value="${escapeAttr(f.id || '')}"
                     data-reg-floor-id="${i}" maxlength="12" aria-label="Floor name">
              <button class="btn small" type="button" data-reg-floor-up="${i}"
                      ${i === 0 ? 'disabled' : ''} title="Move up">↑</button>
              <button class="btn small" type="button" data-reg-floor-down="${i}"
                      ${i === floors.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
              <button class="btn small warn" type="button" data-reg-floor-del="${i}"
                      title="Remove this floor">×</button>
            </div>
            ${rows}
            <div class="btn-row">
              <button class="btn small" type="button" data-reg-wing-add="${i}">+ Wing</button>
              ${wings.length > 1
                ? `<span class="admin-note">${escapeHtml(String(wings.length))} wings · ` +
                  `${compositeFloorWidth(wings)} × ${FLOOR_WING_H}</span>`
                : ''}
            </div>
          </div>`;
      }).join('')
    : '<span class="admin-note">No floors yet.</span>';

  if (el.regStatusNote) {
    const dirty = registryDraft !== null;
    el.regStatusNote.textContent = dirty
      ? 'Unsaved changes — click Save Mapping to apply.'
      : (FLOOR_REGISTRY_OVERRIDES[registrySelected]
          ? 'This building uses a custom mapping.'
          : 'This building uses the default mapping.');
    el.regStatusNote.classList.toggle('reg-dirty', dirty);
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

function populateStructureControls() { /* no-op — see tryOpenBuildingLink */ }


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
  // Connector types are wiring, not places — hidden in Graph view.
  const nodesToShow = NODES.filter(hasPosition)
    .filter(n => !(currentView === 'graph' && isConnectorType(n.type)));

  el.nodeLayer.innerHTML = nodesToShow.map(n => {
    const color      = typeColor(n.type);
    const selected   = n.id === selectedNodeId              ? ' selected'          : '';
    const draft      = routeChangeDraft?.manualPath?.includes(n.id) ? ' route-draft' : '';
    const pivot      = routeChangeDraft?.pivot === n.id     ? ' route-pivot'       : '';
    const locked     = n.preference_locked === true         ? ' preference-locked' : '';
    const limited    = n.is_accessible === false            ? ' stroke-dasharray="2 2"' : '';
    const labelClass = isConnectorType(n.type)              ? 'intermediate'       : '';

    // POT-01: floor-transition nodes render as a diamond for instant RE-map recognition
    if (isFloorTransitionType(n.type)) {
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

    // Connectors draw smaller than destinations — they are scaffolding.
    const r = isConnectorType(n.type) ? 4.2 : 7.5;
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

// Surgical per-frame update for a plain node drag (no active route): moves
// only the dragged node's own dot/label and the handful of edges touching it,
// instead of rebuilding every node/edge in the layer via innerHTML — same
// approach as renderSelectedEdgePreview for bend dragging, and the reason
// that drag feels smooth. buildUnifiedGraph()/renderMap() are still used for
// the initial position commit (see onMapPointerUp) so nothing here needs to
// touch the graph model, only visuals.
function renderDraggedNodePreview(nodeId) {
  const n = nodeMap[nodeId];
  if (!n) return;
  const g = el.nodeLayer.querySelector(`.node-hit[data-node-id="${CSS.escape(nodeId)}"]`);
  if (!g) {
    renderNodes();
  } else {
    const dot   = g.querySelector('.node-dot');
    const label = g.querySelector('.node-label');
    const isDiamond = dot && dot.tagName.toLowerCase() === 'polygon';
    if (isDiamond) {
      const s = 5.5;
      dot.setAttribute('points',
        `${n.x.toFixed(1)},${(n.y - s).toFixed(1)} ` +
        `${(n.x + s).toFixed(1)},${n.y.toFixed(1)} ` +
        `${n.x.toFixed(1)},${(n.y + s).toFixed(1)} ` +
        `${(n.x - s).toFixed(1)},${n.y.toFixed(1)}`);
    } else if (dot) {
      dot.setAttribute('cx', n.x.toFixed(1));
      dot.setAttribute('cy', n.y.toFixed(1));
    }
    if (label) {
      const off = isDiamond ? 8 : 9;
      label.setAttribute('x', (n.x + off).toFixed(1));
      label.setAttribute('y', (n.y - off).toFixed(1));
    }
  }

  Array.from(el.edgeLayer.querySelectorAll('.edge-line')).forEach(pathEl => {
    const key = pathEl.dataset.edgeKey;
    if (!key || !key.split('||').includes(nodeId)) return;
    const [a, b] = key.split('||');
    pathEl.setAttribute('d', pathD(edgePoints(a, b)));
  });
}

function scheduleDraggedNodePreview() {
  if (dragNodeFrame) return;
  dragNodeFrame = requestAnimationFrame(() => {
    dragNodeFrame = 0;
    if (!draggingNode) return;
    if (activeRoute) {
      // Must use buildUnifiedGraph not rebuildGraph — preserves floor transition edges.
      // Recomputing the route live while dragging is inherently heavier than a plain
      // reposition, so this path is intentionally left as a full rebuild.
      buildUnifiedGraph();
      findRoute(false);
    } else {
      renderDraggedNodePreview(draggingNode.id);
    }
  });
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 8 — Transform helpers
// ══════════════════════════════════════════════════════════════════════════════

function applyTransform() {
  el.mapStage.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
}

// Fetches the campus base map and injects it as real inline <svg> (same
// pattern as legacy floor-plan assets) instead of an <img src>. An <img>
// rasterizes the SVG once at its CSS size and the browser just stretches
// that fixed bitmap on zoom — inline SVG stays part of the live render
// tree, so it redraws crisply at every zoom level instead of blurring.
async function loadCampusMapSvg() {
  if (!el.campusMapStage) return;
  try {
    const res = await fetch('maps/Silicon_Campus.svg');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    el.campusMapStage.innerHTML = sanitizeSvg(text);
    // Recolor filter lives on the svg itself (native SVG filter), not as a CSS
    // filter on #campusMapStage — see the comment on .campus-map > svg in
    // nav.css for why that keeps the map crisp while zoomed.
    el.campusMapStage.querySelector(':scope > svg')?.setAttribute('filter', 'url(#campusColorFx)');
  } catch (err) {
    console.warn('[SU Nav] Campus map SVG failed to load:', err);
    el.campusMapStage.innerHTML = '';
  }
}

function fitMap() {
  const rect  = el.mapArea.getBoundingClientRect();
  const nextScale = Math.min(rect.width / 840, rect.height / 640);
  scale = Math.max(0.2, Math.min(3, nextScale));
  panX  = (rect.width  - 800 * scale) / 2;
  panY  = (rect.height - 600 * scale) / 2;
  applyTransform();
}

// Zooms/pans the map to frame the campus-space portion of a route (floor
// segments live in the separate floor overlay coordinate space, so they're
// excluded from the bounding box).
function fitMapToRoute(path) {
  const points = (path || [])
    .map(id => nodeMap[id])
    .filter(n => n && hasPosition(n));
  if (points.length < 1) { fitMap(); return; }

  const rect = el.mapArea.getBoundingClientRect();
  const xs = points.map(n => n.x);
  const ys = points.map(n => n.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);

  const PAD = 60; // map units of breathing room around the route
  const boxW = Math.max(maxX - minX, 1) + PAD * 2;
  const boxH = Math.max(maxY - minY, 1) + PAD * 2;

  const nextScale = Math.min(rect.width / boxW, rect.height / boxH);
  scale = Math.max(0.2, Math.min(3, nextScale));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  panX = rect.width  / 2 - cx * scale;
  panY = rect.height / 2 - cy * scale;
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
  if (isFloorTransitionType(n.type) && (n.floor_from || n.floor_to)) {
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

// ── One route message, both surfaces ─────────────────────────────────────────
// The sidebar's route panel and the floor overlay are never visible at the same
// time: .floor-overlay is fixed to the whole viewport, so a message written only
// into el.routeSteps disappears the moment a plan opens — which is exactly when
// a cross-floor route fails and the person most needs to read it. Every route
// outcome goes through here so campus mode and floor mode say the same thing.
//
// kind: 'info' (neutral guidance) · 'ok' (route found) · 'error' (why it failed)
function setRouteMessage(message, kind = 'info') {
  const text = String(message || '');
  lastRouteMessage = { text, kind };
  if (el.routeSteps) {
    const cls = kind === 'error' ? ' route-error-msg' : '';
    el.routeSteps.innerHTML = `<div class="admin-note${cls}">${escapeHtml(text)}</div>`;
  }
  if (el.routeFieldStack) el.routeFieldStack.classList.toggle('route-error', kind === 'error');
  setFloorRouteNote(text, kind);
}

// The floor overlay's copy of the current route message. Hidden when there is
// nothing to say or no plan open, so it never sits there as stale furniture.
function setFloorRouteNote(message, kind = 'info') {
  const box = el.floorRouteNote;
  if (!box) return;
  const open = el.floorOverlay?.classList.contains('open');
  const text = String(message || '');
  box.classList.toggle('hidden', !open || !text);
  if (!open || !text) { box.textContent = ''; return; }
  box.textContent = text;
  box.classList.toggle('route-note-ok',    kind === 'ok');
  box.classList.toggle('route-note-error', kind === 'error');
}

// What the open plan should say about the active route. Called whenever the
// route layer is drawn, so switching floors mid-route re-answers the only
// question that matters there: does this route go through the floor I am
// looking at, and if not, which one does it use?
function updateFloorRouteNote() {
  if (!el.floorRouteNote) return;
  const building = floorOverlayBuilding;
  const floor    = floorOverlayFloor;
  const path     = activeRoute?.path;
  if (!building || !floor) { setFloorRouteNote(''); return; }

  if (!path?.length) {
    // A failure explained a moment ago in the sidebar is the most useful thing
    // this box can hold — the plan is often opened straight after it.
    if (lastRouteMessage?.kind === 'error' && lastRouteMessage.text) {
      setFloorRouteNote(lastRouteMessage.text, 'error');
    } else {
      setFloorRouteNote('No route calculated — pick a start and destination in the Route Planner.');
    }
    return;
  }

  const onThisFloor = path.filter(id => {
    const fn = floorNodeMap[id];
    return fn && fn.building === building && fn.floor === floor;
  }).length;

  if (onThisFloor) {
    const remaining = path.filter(id => {
      const fn = floorNodeMap[id];
      return fn && fn.building === building && fn.floor === floor && !visitedSteps.has(id);
    }).length;
    setFloorRouteNote(
      `Route passes through ${floor} · ${onThisFloor} stop${onThisFloor === 1 ? '' : 's'}` +
      (remaining ? ` · ${remaining} left` : ' · all visited'),
      'ok'
    );
    return;
  }

  // The route exists but not here. Naming the plans it does use beats an empty
  // floor that looks like a broken route.
  const elsewhere = routeFloorSegments(path)
    .map(seg => seg.building === building ? seg.floor : `${seg.building} ${seg.floor}`);
  const unique = [...new Set(elsewhere)];
  setFloorRouteNote(unique.length
    ? `This route does not pass through ${floor} — it uses ${unique.join(' → ')}.`
    : `This route stays on the campus map — no floor plan leg to show.`);
}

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

// Admin sees every routing node including intermediates (useful for tuning);
// Graph/guest view only sees named, meaningful stops. Floor transitions are
// connectors but stay in the list — "take the stairs" is a step worth reading.
function computeDisplayPath(path) {
  if (currentView === 'admin') return path;
  return path.filter(id => {
    const n = nodeMap[id] || floorNodeMap[id];
    return !n || !isConnectorType(n.type) || isFloorTransitionType(n.type);
  });
}

// Builds the Stops chip + step list HTML for the currently active route,
// filtered per computeDisplayPath. Does not touch visitedSteps/activeStepId —
// callers that start a brand-new route reset those separately.
function renderRouteStepsList(result) {
  const displayPath = computeDisplayPath(result.path);
  el.routeStops.textContent = String(displayPath.length);
  el.routeSteps.innerHTML = displayPath.map((id, i) => {
    const n   = nodeMap[id] || floorNodeMap[id];
    const isFloorNode = Boolean(floorNodeMap[id]);
    let sub   = n
      ? `${isFloorNode ? n.building + ' · ' + n.floor : n.type} | ${n.is_accessible === false ? 'limited access' : 'accessible'}`
      : '';
    if (n && isFloorTransitionType(n.type) && (n.floor_from || n.floor_to)) {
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
  return displayPath;
}

// options.preserveProgress — re-render an already-displayed route rather than
// present a new one. refreshActiveRoute() uses it after an edit changes the
// graph under a live route: the numbers and the step list must follow the new
// path, but the walker's checked-off steps are theirs to keep, and throwing the
// floor tour open again mid-edit would yank the view around for no reason.
function renderRouteResult(resolved, options = {}) {
  const { result } = resolved;
  const preserveProgress = options.preserveProgress === true;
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
  el.routeTime.textContent     = `~${walkMinutes} min`;

  const displayPath = renderRouteStepsList(result);

  // Phase D: reset navigation state for new route. A preserved re-render keeps
  // what the walker has already ticked off, minus any step the new path dropped.
  if (preserveProgress) {
    const live   = new Set(result.path);
    visitedSteps = new Set([...visitedSteps].filter(id => live.has(id)));
    if (!live.has(activeStepId)) activeStepId = displayPath[0] || result.path[0] || '';
  } else {
    visitedSteps = new Set();
    activeStepId = displayPath[0] || result.path[0] || '';
  }
  renderStepProgress();
  updateVisitedSteps();

  updateRouteFinalizerPanel();
  checkActiveRouteForInaccessibleNodes(resolved);
  updateObjectiveBox('done', `Route found · ${result.path.length} stops · ~${walkMinutes} min`);
  // Clears any stale failure text and refreshes the floor overlay's own copy,
  // which reports this route against whichever plan happens to be open.
  lastRouteMessage = {
    text: `Route found · ${result.path.length} stops · ~${walkMinutes} min`,
    kind: 'ok'
  };
  updateFloorRouteNote();

  // Phase B/C: a route with floor segments used to throw the overlay open the
  // instant it was found, covering the campus leg the person still has to walk
  // and showing only the first of possibly several floors. Both views now get
  // the map tour instead — every map the route crosses, in path order — which
  // is the same answer to the same question whether you are being guided or
  // checking your own wiring. startRouteFloorTour() is where the two views
  // differ: Graph is guided full-screen, Admin keeps the editor's chrome and
  // holds the timer whenever an edit is in progress.
  //
  // A preserved re-render is a refresh of a route already on screen: redraw the
  // plan layer where it is, but never reopen the overlay or restart the tour.
  if (preserveProgress) {
    if (hasFloor && el.floorOverlay?.classList.contains('open')) {
      renderFloorRouteLayer();
      if (fullscreenFloor) updateFloorPhaseIndicator();
    }
  } else if (hasFloor) {
    startRouteFloorTour(result.path);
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
  // UX-01 FIX: pulse amber dots on genuine no-path errors.
  // setRouteMessage also mirrors the text into the floor overlay, which covers
  // the sidebar whole — a failure explained only there would go unread.
  setRouteMessage(message, isError ? 'error' : 'info');
  // Phase D: reset navigation state
  visitedSteps = new Set();
  activeStepId = '';
  if (el.routeProgressWrap) el.routeProgressWrap.classList.add('hidden');
  // Phase C: exit fullscreen when route is cleared
  stopRouteFloorTour();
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
  // A node advertised as a building entrance that opens nothing reads as a dead
  // tap. Say which building has no plans rather than doing nothing at all.
  if (!FLOOR_SVGS[n.parent_building]) {
    showToast(`"${n.parent_building}" has no floor plans mapped yet`);
    return false;
  }
  openFloorOverlay(n.parent_building);
  return true;
}

function selectLocationItem(item) {
  const id   = item.dataset.id;
  const kind = item.dataset.kind;

  if (kind === 'floor-node') {
    const fn = floorNodeMap[id];
    // The list is rebuilt from FLOOR_NODES, so a miss means the node went away
    // between the render and the tap — a silent return looks like a dead row.
    if (!fn) {
      showToast('That room is no longer on the floor plan');
      populateSearchList();
      return;
    }
    const activeSelect = el.fromSelect.value ? el.toSelect : el.fromSelect;
    // populateRouteSelects() now lists every placed, non-connector floor node,
    // so this is a fallback for the ones it deliberately leaves out (an
    // unplaced node reachable only by search). Such a pick will not survive a
    // re-render — but it could not resolve a route either, so nothing is lost.
    if (![...activeSelect.options].some(o => o.value === id)) {
      const opt = document.createElement('option');
      opt.value       = id;
      opt.textContent = `${fn.label || fn.id} (${fn.building} · ${fn.floor})`;
      activeSelect.appendChild(opt);
    }
    activeSelect.value = id;
    const which    = activeSelect === el.fromSelect ? 'start' : 'destination';
    const hasPlan  = Boolean(FLOOR_SVGS[fn.building]);
    // Selectable as an endpoint even with no plan mapped — routing to a room
    // does not need its drawing — but silence there looks like a failed tap.
    showToast(hasPlan
      ? `${fn.label || fn.id} set as ${which}`
      : `${fn.label || fn.id} set as ${which} · ${fn.building} has no plan to show`);
    if (hasPlan) openFloorOverlay(fn.building, fn.floor);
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

// Async because the plan SVG is fetched on demand. Most callers fire and
// forget; focusFloorNode awaits it so it can highlight a marker that only
// exists once the plan and node layer are on screen.
async function openFloorOverlay(building, floor = null) {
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
    ? `${Object.keys(floors).length} floors`
    : 'No floor plans mapped to this building';
  floorZoom = 1;
  floorPanX = 0;
  floorPanY = 0;
  el.floorOverlay.classList.add('open');
  await renderFloorTabs(building, floor);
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

// Ordered floor keys for a building. Sorting alphabetically gave
// "1F, 2F, BASEMENT, GF"; seedFloorAssets() stamps an `order` from the
// registry's floor array so tabs run in real building order instead.
function floorKeysInOrder(building) {
  const floors = FLOOR_SVGS[building] || {};
  return Object.keys(floors).sort((a, b) => (floors[a].order ?? 0) - (floors[b].order ?? 0));
}

// ── Floor Plan Editor opener (Admin sidebar) ─────────────────────────────────
// Fills the building/floor pickers from the live registry. Called on load and
// whenever the registry is saved, so a floor added in Floor Plan Mapping is
// immediately openable here.
function renderFloorEditorPickers() {
  const bSel = el.floorEditBuildingSelect;
  const fSel = el.floorEditFloorSelect;
  if (!bSel || !fSel) return;

  const buildings = Object.keys(FLOOR_SVGS).sort((a, b) => a.localeCompare(b));
  const prevB = bSel.value;
  bSel.innerHTML = buildings.length
    ? buildings.map(b =>
        `<option value="${escapeAttr(b)}">${escapeHtml(b)}</option>`).join('')
    : `<option value="">(no buildings mapped)</option>`;
  // Keep the admin's selection across a re-render where it still exists.
  if (buildings.includes(prevB)) bSel.value = prevB;
  else if (buildings.includes(floorOverlayBuilding)) bSel.value = floorOverlayBuilding;

  renderFloorEditorFloorOptions();
}

function renderFloorEditorFloorOptions() {
  const bSel = el.floorEditBuildingSelect;
  const fSel = el.floorEditFloorSelect;
  if (!bSel || !fSel) return;
  const keys  = floorKeysInOrder(bSel.value);
  const prevF = fSel.value;
  fSel.innerHTML = keys.length
    ? keys.map(k => `<option value="${escapeAttr(k)}">${escapeHtml(k)}</option>`).join('')
    : `<option value="">(no floors)</option>`;
  if (keys.includes(prevF)) fSel.value = prevF;
  else if (keys.includes(floorOverlayFloor)) fSel.value = floorOverlayFloor;
}

function renderFloorTabs(building, activeFloor = null) {
  const floors = FLOOR_SVGS[building] || {};
  const keys   = floorKeysInOrder(building);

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
    // Tabs switch floors only. Adding, replacing and removing plans is not part
    // of this build — see the floor plan section of the README.
    return `<button class="btn small${f === (activeFloor || floorOverlayFloor) ? ' primary' : ''}" ` +
      `type="button" data-floor-tab="${escapeAttr(f)}">${escapeHtml(f)}${badge}</button>`;
  }).join('');

  if (!keys.length) {
    el.floorCanvas.innerHTML =
      `<div class="floor-empty">No floor plan linked to ${escapeHtml(building || 'this building')}.</div>`;
    return;
  }
  // Land on the registry's defaultFloor (the ground floor) rather than
  // whichever tab happens to be first — in Academic Block that is the basement.
  const preferred = effectiveBuildingRegistry()[building]?.defaultFloor;
  const nextFloor = activeFloor && floors[activeFloor]
    ? activeFloor
    : (floorOverlayFloor && floors[floorOverlayFloor]
        ? floorOverlayFloor
        : (preferred && floors[preferred] ? preferred : keys[0]));
  floorOverlayBuilding = building;
  floorOverlayFloor    = nextFloor;
  // Returned so callers that need the plan on screen — focusFloorNode has to
  // highlight a marker that does not exist until then — can await it. Callers
  // that just want the tab switched can ignore it.
  return renderFloorSvg(building, nextFloor);
}

// Floor plan file names are authored by hand and contain spaces and "+"
// ("SILICON ADM BLDG-A+B 1F.svg"). Both are illegal raw in a URL — "+" would be
// read as a space — so each path segment is percent-encoded before it is
// fetched. escapeAttr alone only handles HTML, not URL syntax.
function floorAssetSrc(pathOrItem) {
  const raw = String(typeof pathOrItem === 'string' ? pathOrItem : (pathOrItem?.path || ''));
  if (!raw) return '';
  return raw.split('/').map(seg => encodeURIComponent(seg)).join('/');
}

// Sanitized wing markup keyed by file path. The plans run from 43 KB to 2.7 MB,
// so re-fetching and re-parsing on every tab switch is the difference between
// instant and a visible stall. Cleared only by a reload.
const floorWingCache = new Map();

// Fetches one wing's sanitized inner markup. The id prefix is derived from the
// file path, not the wing's position, so the cache stays correct if the same
// plan is ever mapped to a different slot — and two wings of one floor are
// always different files, so their prefixes always differ.
// The CAD exporter draws these plans for paper: 79% of their strokes are
// stroke-width 0.25 in a 1024-wide viewBox. The campus map, by comparison, is a
// uniform 0.5 in an 800-wide viewBox — 2.6x heavier relative to the drawing —
// and the floor canvas is physically smaller than the map area on top of that.
// The result on screen was sub-pixel lines antialiased down to almost nothing,
// which reads as a blurry plan. Scaling every width here lands them at roughly a
// device pixel; the floor keeps the thinnest hairlines from disappearing while
// FLOOR_STROKE_GAIN preserves the drawing's own weight hierarchy.
// 3.8 puts the lightest plan (LAB-BLOCK-2F, median 0.18) at 1.07x the campus
// map's relative stroke weight and a typical 0.25 stroke at 1.48x. Heavier than
// campus on purpose: the floor canvas shares its width with the editor panel, so
// the plan is drawn smaller than the campus map ever is.
const FLOOR_STROKE_GAIN = 3.8;
const FLOOR_STROKE_MIN  = 0.5;

// ── Plan ink recolor ─────────────────────────────────────────────────────────
// The plans are drawn for white paper, so their ink is black and near-black and
// vanishes on this canvas. The obvious fix is an SVG feColorMatrix, and that is
// what the campus map uses — but it is the wrong tool here. A filter makes the
// browser rasterise the filtered subtree into a pixel buffer sized for the
// element's *current* layout box; .floor-stage then scales that buffer with a
// CSS transform, so every zoom step stretched a fixed-resolution bitmap and the
// linework and text went soft. (The campus map gets away with it because it is
// hidden mid-gesture and is never zoomed as deep.)
//
// Rewriting the colours in the markup instead leaves the plan as pure vector, so
// it re-renders sharp at any zoom, and it drops a full-canvas filter pass per
// frame on plans carrying 20k+ polylines.
//
// Mapping is the same as the filter it replaces: tint * (1 - 0.45 * luminance).
// Dark ink goes fully bright; already-bright layers (cyan, yellow, green) dim
// only to ~0.6 rather than inverting to near-black the way a plain invert would.
const FLOOR_INK_TINT = [0.80, 0.95, 1.00];   // cool white, matches the app's theme
const FLOOR_INK_KEEP = 0.45;                 // how much source luminance darkens the result

// ~50 distinct colours across all the plans but thousands of occurrences, so the
// conversion is memoised across every wing and every load.
const floorInkCache = new Map();
function floorInk(r, g, b) {
  const key = `${r},${g},${b}`;
  const hit = floorInkCache.get(key);
  if (hit) return hit;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const k   = 1 - FLOOR_INK_KEEP * lum;
  const out = `rgb(${FLOOR_INK_TINT
    .map(t => Math.round(Math.min(255, Math.max(0, t * k * 255))))
    .join(',')})`;
  floorInkCache.set(key, out);
  return out;
}

// One pass over a wing's markup: heavier strokes so they clear a device pixel,
// and every ink colour remapped for a dark canvas. fill="none" and other
// non-rgb() values are left alone.
function restyleFloorPlan(markup) {
  return markup
    .replace(/stroke-width="([\d.]+)"/g, (whole, w) => {
      const n = Number(w);
      if (!Number.isFinite(n) || n <= 0) return whole;
      return `stroke-width="${Math.max(FLOOR_STROKE_MIN, n * FLOOR_STROKE_GAIN).toFixed(3)}"`;
    })
    .replace(/\b(stroke|fill)="rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)"/g,
      (_, attr, r, g, b) => `${attr}="${floorInk(Number(r), Number(g), Number(b))}"`);
}

async function loadFloorWingContent(path) {
  if (floorWingCache.has(path)) return floorWingCache.get(path);
  try {
    const res = await fetch(floorAssetSrc(path));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const clean = sanitizeSvg(await res.text(), slug(path));
    // Strip the wing's own root <svg> wrapper — renderFloorSvg supplies a fresh
    // one with the position this floor needs.
    const inner = restyleFloorPlan(
      clean
        .replace(/^[\s\S]*?<svg[^>]*>/i, '')
        .replace(/<\/svg>\s*$/i, '')
    );
    floorWingCache.set(path, inner);
    return inner;
  } catch (err) {
    console.warn('[SU Nav] Floor plan wing failed to load:', path, err);
    return null;
  }
}

// Wraps a wing in a nested <svg> at its slot. Nesting rather than unwrapping
// into a <g> lets each wing keep its own coordinate system, so the crop and
// scale that align it with its neighbours are expressed once, as a viewBox,
// instead of being pushed down into every element.
// Composite width a set of wings would occupy, from their content boxes alone.
// Mirrors the layout seedFloorAssets() performs, so the Floor Plan Mapping panel
// can report the size of a floor the admin is still drafting — its wings have no
// computed geometry yet, only a path.
function compositeFloorWidth(wings) {
  const list = (Array.isArray(wings) ? wings : []).filter(w => w && w.path);
  if (!list.length) return 0;
  const total = list.reduce((sum, w) => {
    const [, , bw, bh] = FLOOR_PLAN_CONTENT_BOXES[w.path] || [0, 0, FLOOR_WING_W, FLOOR_WING_H];
    return sum + Math.max(1, Math.round(bw * (bh > 0 ? FLOOR_WING_H / bh : 1)));
  }, 0);
  return total + FLOOR_WING_GAP * (list.length - 1);
}

function floorWingMarkup(wing, inner) {
  // viewBox is the wing's measured content box, not its whole sheet, so the
  // drawing itself is what gets mapped onto the slot — that is what aligns the
  // wings' borders. Slot and viewBox share an aspect ratio by construction in
  // seedFloorAssets(), so the default xMidYMid meet fits exactly and nothing is
  // stretched.
  const [bx, by, bw, bh] = wing.box || [0, 0, FLOOR_WING_W, FLOOR_WING_H];
  return `<svg x="${wing.dx}" y="0" width="${wing.w}" height="${wing.h}" ` +
         `viewBox="${bx} ${by} ${bw} ${bh}">${inner}</svg>`;
}

// Draws a floor as real inline SVG rather than an <img src>. An <img>
// rasterises the SVG once at its CSS size and the browser stretches that fixed
// bitmap on zoom, so plans went blurry the moment you zoomed in; inline SVG
// stays in the live render tree and redraws crisply at every zoom level. Same
// reasoning as loadCampusMapSvg() — see the comment there.
//
// Async because the plans are fetched on demand. Every caller may safely ignore
// the returned promise: the guard below drops any result the user has already
// navigated away from.
async function renderFloorSvg(building, floor) {
  const item = FLOOR_SVGS[building]?.[floor];
  if (!item) return;
  floorOverlayBuilding = building;
  floorOverlayFloor    = floor;
  floorZoom  = 1;
  floorPanX  = 0;
  floorPanY  = 0;

  const wings    = Array.isArray(item.wings) ? item.wings : [];
  const wingList = wings.map(w => w.name).join(' + ');
  el.floorSubtitle.textContent = `${floor} | ${wingList || item.fileName || 'floor plan'}`;

  const cached = wings.every(w => floorWingCache.has(w.path));
  if (!cached) {
    el.floorCanvas.innerHTML =
      `<div class="floor-stage floor-loading">` +
      `<div class="floor-spinner" role="status" aria-live="polite">` +
      `<span class="floor-spinner-dot"></span>` +
      `<span>Loading ${escapeHtml(floor)}…</span></div></div>`;
  }

  const parts = await Promise.all(wings.map(w => loadFloorWingContent(w.path)));

  // Tab switches are faster than a 2.7 MB fetch. If the user moved on while
  // this was in flight, its markup belongs to a floor no longer on screen.
  if (floorOverlayBuilding !== building || floorOverlayFloor !== floor) return;

  if (!parts.some(inner => inner !== null)) {
    el.floorCanvas.innerHTML =
      `<div class="floor-empty">Could not load the plan for ` +
      `${escapeHtml(building)} ${escapeHtml(floor)}.</div>`;
    return;
  }

  // No filter="" here on purpose. The recolor happens in restyleFloorPlan() when
  // the wing is loaded, so this stays plain vector markup that the browser
  // re-renders at full sharpness on every zoom step — see the comment there.
  el.floorCanvas.innerHTML =
    `<div class="floor-stage">` +
    `<svg class="floor-plan-svg" viewBox="0 0 ${item.view_w} ${item.view_h}" ` +
    `preserveAspectRatio="xMidYMid meet" role="img" ` +
    `aria-label="${escapeAttr(`${building} ${floor} floor plan`)}">` +
    wings.map((w, i) => parts[i] === null ? '' : floorWingMarkup(w, parts[i])).join('') +
    `</svg></div>`;

  applyFloorTransform();
  renderFloorNodeLayer();
  renderFloorRouteLayer();
  // The edge picker lists only this floor's connections, so it has to be rebuilt
  // on every floor change — a key from the previous floor would select nothing.
  renderFloorEdgeSelect();
  updateFloorIndicatorBadge();
}

function applyFloorTransform() {
  const stage = el.floorCanvas.firstElementChild;
  if (!stage) return;
  stage.style.transform = `translate(${floorPanX}px, ${floorPanY}px) scale(${floorZoom})`;
  syncFloorNodeLayerTransform();
  markFloorInteracting();
}

// Why the plan is crisp opened straight from maps/ but soft when zoomed in here.
//
// Opening the .svg directly, zoom is *browser* zoom: no CSS transform is
// involved, so the browser re-runs its vector rasteriser at the new device scale
// and the plan is redrawn from the geometry every time. Always sharp.
//
// In the app, zoom is `transform: scale()` on .floor-stage. A CSS transform does
// not re-run the rasteriser — the compositor scales whatever raster the layer
// already has. Chrome normally notices the scale changed and re-rasterises, but
// `will-change: transform` explicitly tells it not to: the whole point of that
// hint is "this transform is about to keep changing, do not pay to re-raster."
// So the layer stayed pinned at its 1x raster and every zoom step magnified a
// fixed-resolution texture. That is the exact difference.
//
// Keeping the hint only for the duration of a gesture gets both halves: the
// compositor fast path while the view is actually moving, and a real
// re-rasterisation at the final scale once it settles.
function markFloorInteracting() {
  if (!el.floorCanvas) return;
  el.floorCanvas.classList.add('floor-interacting');
  clearTimeout(floorIdleTimer);
  floorIdleTimer = setTimeout(() => {
    el.floorCanvas.classList.remove('floor-interacting');
  }, ZOOM_IDLE_MS);
}


// ══════════════════════════════════════════════════════════════════════════════
// Floor overlay coordinate space
//
// Floor node svg_x / svg_y are stored in the floor plan's own SVG user space
// (0..view_w, 0..view_h), NOT in canvas pixels — otherwise a node placed on a
// desktop window would land somewhere else on a phone.
//
// The plan image is drawn with object-fit: contain inside the canvas, so it is
// letterboxed: scaled by s and offset by (ox, oy). Giving the node overlay the
// same viewBox with preserveAspectRatio="xMidYMid meet" reproduces that mapping
// exactly, which is what keeps markers glued to the rooms underneath them.
// ══════════════════════════════════════════════════════════════════════════════

// The letterbox fit currently applied to the open floor plan.
// px = user * s + offset, for the canvas at its present size.
function floorFitMetrics() {
  const rect     = el.floorCanvas.getBoundingClientRect();
  const { w, h } = floorViewSize(floorOverlayBuilding, floorOverlayFloor);
  const s        = Math.min(rect.width / w, rect.height / h) || 1;
  return { rect, w, h, s, ox: (rect.width - w * s) / 2, oy: (rect.height - h * s) / 2 };
}

function syncFloorOverlayViewBox() {
  const svgEl = el.floorNodeOverlay;
  if (!svgEl) return;
  const { w, h } = floorViewSize(floorOverlayBuilding, floorOverlayFloor);
  svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svgEl.setAttribute('preserveAspectRatio', 'xMidYMid meet');
}

// Pan/zoom is applied to the stage <div> in canvas pixels. The overlay lives in
// SVG user space, so the same visual result needs the pixel transform conjugated
// by the viewBox mapping M: G = M⁻¹ ∘ T ∘ M, which works out to the below.
function floorLayerTransform() {
  const { s, ox, oy } = floorFitMetrics();
  const tx = (floorZoom * ox + floorPanX - ox) / s;
  const ty = (floorZoom * oy + floorPanY - oy) / s;
  return `translate(${tx},${ty}) scale(${floorZoom})`;
}

// Pointer position → floor plan coordinate. Used for placing and dragging.
function floorClientToSvg(clientX, clientY) {
  const { rect, s, ox, oy } = floorFitMetrics();
  const stageX = (clientX - rect.left - floorPanX) / floorZoom;
  const stageY = (clientY - rect.top  - floorPanY) / floorZoom;
  return { x: (stageX - ox) / s, y: (stageY - oy) / s };
}

// Floor plan coordinate → unzoomed canvas pixel. Inverse of floorClientToSvg,
// used when centring the view on a node.
function floorSvgToStagePx(x, y) {
  const { s, ox, oy } = floorFitMetrics();
  return { x: x * s + ox, y: y * s + oy };
}

// Marker radius in SVG user units that renders at a constant on-screen size.
// Without this, a 1024-wide plan on a small canvas would draw pinhead markers.
function floorMarkerScale() {
  const { s } = floorFitMetrics();
  return s > 0 ? 1 / s : 1;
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

// idPrefix namespaces every id and every reference to one. Required when two
// floor plans share a document: every file in maps/ declares id="clipId0" and
// points at it with url(#clipId0) — over 1500 times in the larger plans — so
// inlining two wings side by side would make the second wing's clip paths
// resolve to the first wing's, cropping it away. Prefixing per wing keeps each
// file's internal references pointing at its own definitions.
function sanitizeSvg(svgText, idPrefix = '') {
  // FIX RISK-02: DOM-based sanitizer replaces old regex approach.
  const BLOCKED_TAGS       = /^(script|iframe|object|embed|foreignobject|use)$/i;
  const BLOCKED_ATTR_RE    = /^on\w+/i;
  const BLOCKED_ATTR_NAMES = new Set(['href', 'xlink:href', 'src', 'action', 'formaction']);
  // BUG-04 FIX: allowlist relative and https?:// only; blocks data:, vbscript:, javascript:
  const SAFE_HREF = /^(https?:\/\/|\/[^/]|\.\.?\/|[^:]+$)/i;
  const URL_REF   = /url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/g;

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
          return;
        }
        if (BLOCKED_ATTR_NAMES.has(attr.name.toLowerCase())) {
          if (!SAFE_HREF.test(attr.value)) { node.removeAttribute(attr.name); return; }
        }
        if (!idPrefix) return;
        if (attr.name === 'id') {
          node.setAttribute('id', `${idPrefix}-${attr.value}`);
        } else if (attr.value.includes('url(#')) {
          // Covers clip-path, mask, filter, fill, stroke and the marker-*
          // attributes in one pass rather than allowlisting each.
          node.setAttribute(attr.name, attr.value.replace(URL_REF, `url(#${idPrefix}-$2)`));
        } else if (attr.name === 'href' || attr.name === 'xlink:href') {
          if (attr.value.startsWith('#')) {
            node.setAttribute(attr.name, `#${idPrefix}-${attr.value.slice(1)}`);
          }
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

// Cross-floor link pickers: the other floors of this building, and the nodes on
// whichever of those is chosen. Keeps its own selection across re-renders where
// it still exists, so wiring several nodes to one landing does not mean
// re-picking the floor every time.
function populateFloorCrossSelects(building, floor) {
  const floorSel = el.floorCrossFloorSelect;
  const nodeSel  = el.floorCrossNodeSelect;
  if (!floorSel || !nodeSel) return;

  const floors = floorKeysInOrder(building).filter(f => f !== floor);
  const keep   = floorSel.value;
  floorSel.innerHTML = floors.length
    ? floors.map(f => `<option value="${escapeAttr(f)}">${escapeHtml(f)}</option>`).join('')
    : '<option value="">(no other floor)</option>';
  if (floors.includes(keep)) floorSel.value = keep;

  const target = floorSel.value;
  const nodes  = FLOOR_NODES
    .filter(n => n.building === building && n.floor === target)
    .sort((a, b) => (a.label || a.id).localeCompare(b.label || b.id));
  const keepNode = nodeSel.value;
  nodeSel.innerHTML = nodes.length
    ? nodes.map(n => {
        // Already-linked targets are marked so the button's toggle behaviour is
        // predictable rather than a coin flip.
        const linked = hasFloorEdge(selectedFloorNodeId, n.id) ? ' ✓' : '';
        return `<option value="${escapeAttr(n.id)}">${escapeHtml(n.label || n.id)}${linked}</option>`;
      }).join('')
    : '<option value="">(no nodes on that floor)</option>';
  if (nodes.some(n => n.id === keepNode)) nodeSel.value = keepNode;
}

// Campus link picker. Every campus node is a candidate — the whole point is that
// an entrance is not a stairwell — so the list is grouped to stay readable:
// nodes already tied to this building first, then the rest.
function populateFloorNodeEntrySelect(building, current = '') {
  if (!el.floorNodeEntrySelect) return;
  const sorted = NODES.slice().sort(byId);
  const opt    = n => `<option value="${escapeAttr(n.id)}">${escapeHtml(optionLabelForNode(n))}</option>`;
  const inBuilding = sorted.filter(n => building && n.parent_building === building);
  const others     = sorted.filter(n => !building || n.parent_building !== building);

  const groups =
    (inBuilding.length ? `<optgroup label="Linked to ${escapeAttr(building)}">${inBuilding.map(opt).join('')}</optgroup>` : '') +
    (others.length     ? `<optgroup label="Other campus nodes">${others.map(opt).join('')}</optgroup>` : '');

  // A link to a node that has since been deleted stays selectable so a save
  // does not quietly drop it — same rule as the stairwell picker.
  const orphan = current && !nodeMap[current]
    ? `<option value="${escapeAttr(current)}">${escapeHtml(current)} (missing)</option>`
    : '';

  el.floorNodeEntrySelect.innerHTML =
    `<option value="">(none — no direct campus link)</option>${groups}${orphan}`;
}

function setView(view) {
  // The tour only makes sense in Graph view; switching away cancels it rather
  // than letting a timer reopen an overlay over the admin tools.
  if (view !== 'graph') stopRouteFloorTour();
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
  // Steps list is filtered per view (admin sees intermediates, graph doesn't) —
  // re-render it without wiping visited progress when the tab changes.
  if (routeResolved) {
    renderRouteStepsList(routeResolved.result);
    updateVisitedSteps();
  }
  if (view === 'admin') document.querySelector('details.admin-block')?.scrollIntoView({ block: 'start' });
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 14 — Floor node layer rendering (Phase A)
// ══════════════════════════════════════════════════════════════════════════════

// Floor counterpart of edgePoints(): node → bends → node, in the plan's own SVG
// user space. Bends are stored against the canonical floorEdgeKey ordering, so a
// call made in the other direction has to read them back to front — same rule
// and same reason as the campus edgePoints().
function floorEdgePoints(a, b) {
  const na = floorNodeMap[a];
  const nb = floorNodeMap[b];
  if (!na || !nb) return [];
  const key   = floorEdgeKey(a, b);
  const bends = (key && FLOOR_EDGE_SHAPES_FLOOR[key]) || [];
  const pair  = key ? key.split('||') : [];
  const ordered = (pair.length === 2 && pair[0] === a) ? bends : bends.slice().reverse();
  return [{ x: na.svg_x, y: na.svg_y }, ...ordered, { x: nb.svg_x, y: nb.svg_y }];
}

// Floor-plan counterpart of visibleEdgeKeys(). The campus map settled this
// question long ago and the floor plan was never brought into line, so a guest
// following a route saw the whole corridor graph competing with the route line:
//
//   Graph view       → nothing. The raw graph is authoring scaffolding; a
//                      visitor gets the plan, the destinations and the route.
//   connection mode  → only edges touching the source node, so what a click
//                      will add or remove is unambiguous.
//   edit-path mode   → only the edge being reshaped.
//   Admin otherwise  → everything.
function visibleFloorEdges(edgesOnFloor) {
  if (currentView !== 'admin') return [];
  if (mode === 'floor-connection') {
    const source = floorConnectionSourceId || selectedFloorNodeId;
    if (!source) return [];
    return edgesOnFloor.filter(([a, b]) => a === source || b === source);
  }
  if (mode === 'floor-edit-path' && selectedFloorEdgeKey) {
    return edgesOnFloor.filter(([a, b]) => floorEdgeKey(a, b) === selectedFloorEdgeKey);
  }
  return edgesOnFloor;
}

function renderFloorNodeLayer() {
  const svgEl = el.floorNodeLayerSvg;
  const edgeEl = el.floorEdgeLayerSvg;
  if (!svgEl || !edgeEl) return;

  const building = floorOverlayBuilding;
  const floor    = floorOverlayFloor;
  if (!building || !floor) { svgEl.innerHTML = ''; edgeEl.innerHTML = ''; return; }

  // Filter to nodes on the current building+floor
  const onFloor = FLOOR_NODES.filter(n => n.building === building && n.floor === floor && n.placed);
  const nodeIds = new Set(onFloor.map(n => n.id));

  // Edges — only those where both endpoints are on this floor, then filtered by
  // view and mode exactly as the campus map does.
  const onFloorEdges = FLOOR_EDGES.filter(([a, b]) => nodeIds.has(a) && nodeIds.has(b));
  const edges        = visibleFloorEdges(onFloorEdges);

  // Guests get places, not plumbing. Intermediate corridor markers are routing
  // scaffolding and clutter a plan someone is trying to read — the campus map
  // hides connectors in Graph view for the same reason. Stairs and lifts are the
  // exception: they are connectors, but also things a person has to physically
  // find, and the step list names them (see computeDisplayPath).
  const nodes = currentView === 'admin'
    ? onFloor
    : onFloor.filter(n => !isConnectorType(n.type) || isFloorTransitionType(n.type));

  // Floor nodes are stored in the plan's own SVG user space; the overlay shares
  // that space via its viewBox, so pan/zoom is applied through floorLayerTransform().
  syncFloorOverlayViewBox();
  const tx = floorLayerTransform();
  // Marker geometry is expressed in user units scaled to hold a constant
  // on-screen size, so a 1024-wide plan reads the same on a phone canvas.
  const k  = floorMarkerScale();

  // Render edges. These are <path>, not <line>, so an edge reshaped in the Floor
  // Path Shape editor draws through its bend points.
  edgeEl.innerHTML = `<g transform="${tx}">` +
    edges.map(([a, b]) => {
      const pts = floorEdgePoints(a, b);
      if (!pts.length) return '';
      const key      = floorEdgeKey(a, b);
      const custom   = Array.isArray(FLOOR_EDGE_SHAPES_FLOOR[key]) && FLOOR_EDGE_SHAPES_FLOOR[key].length;
      const selected = key === selectedFloorEdgeKey ? ' selected' : '';
      return `<path class="floor-edge-line${custom ? ' custom' : ''}${selected}" ` +
        `vector-effect="non-scaling-stroke" data-floor-edge-key="${escapeAttr(key)}" ` +
        `data-a="${escapeAttr(a)}" data-b="${escapeAttr(b)}" d="${pathD(pts)}"></path>`;
    }).join('') +
    '</g>';

  // Render nodes
  svgEl.innerHTML = `<g transform="${tx}">` +
    nodes.map(n => {
      const color    = typeColor(n.type);
      const selected = n.id === selectedFloorNodeId ? ' floor-node-selected' : '';
      const limited  = n.is_accessible === false ? ' stroke-dasharray="2 2"' : '';
      return `<g class="floor-node-hit${selected}" data-floor-node-id="${escapeAttr(n.id)}"
                style="pointer-events:all;cursor:pointer;">
        <circle cx="${n.svg_x}" cy="${n.svg_y}" r="${(8 * k).toFixed(2)}" fill="${color}"
          stroke="#fff" stroke-width="1.5" vector-effect="non-scaling-stroke"${limited}></circle>
        <text x="${(n.svg_x + 10 * k).toFixed(1)}" y="${(n.svg_y - 10 * k).toFixed(1)}"
          fill="#fff" font-size="${(11 * k).toFixed(2)}" font-family="Share Tech Mono,monospace"
          paint-order="stroke" stroke="#000a" stroke-width="${(3 * k).toFixed(2)}">${escapeHtml(n.label || n.id)}</text>
      </g>`;
    }).join('') +
    '</g>';
  // Refresh route overlay whenever nodes redraw
  renderFloorRouteLayer();
  renderFloorBends();
  refreshFloorNodeStatus();
}

// ── Floor path shape editing ─────────────────────────────────────────────────
// Mirrors SECTION 7's campus bend rendering. The handles live in the same user
// space as the nodes, so they need the same layer transform and the same
// constant-on-screen sizing via floorMarkerScale().

function renderFloorBends() {
  const layer = el.floorBendLayerSvg;
  if (!layer) return;
  if (mode !== 'floor-edit-path' || !selectedFloorEdgeKey) { layer.innerHTML = ''; return; }
  const bends = FLOOR_EDGE_SHAPES_FLOOR[selectedFloorEdgeKey] || [];
  const k  = floorMarkerScale();
  const tx = floorLayerTransform();
  layer.innerHTML = `<g transform="${tx}">` +
    bends.map((p, i) =>
      `<circle class="bend-handle" data-floor-bend-index="${i}" style="pointer-events:all;cursor:grab;" ` +
      `cx="${p.x}" cy="${p.y}" r="${(6 * k).toFixed(2)}" vector-effect="non-scaling-stroke"></circle>`
    ).join('') +
    '</g>';
}

function updateFloorBendHandle(index, point) {
  const layer = el.floorBendLayerSvg;
  if (!layer) return;
  const handle = Array.from(layer.querySelectorAll('.bend-handle'))
    .find(node => Number(node.dataset.floorBendIndex) === index);
  if (!handle) { renderFloorBends(); return; }
  handle.setAttribute('cx', point.x.toFixed(1));
  handle.setAttribute('cy', point.y.toFixed(1));
}

// Per-frame update while a bend handle is being dragged: move just this edge's
// path and the one handle, instead of rebuilding the whole node/edge layer.
function renderFloorSelectedEdgePreview() {
  if (!selectedFloorEdgeKey || !el.floorEdgeLayerSvg) return;
  const [a, b] = selectedFloorEdgeKey.split('||');
  const pts    = floorEdgePoints(a, b);
  const pathEl = Array.from(el.floorEdgeLayerSvg.querySelectorAll('.floor-edge-line'))
    .find(node => node.dataset.floorEdgeKey === selectedFloorEdgeKey);
  if (!pathEl) { renderFloorNodeLayer(); return; }
  const custom = Array.isArray(FLOOR_EDGE_SHAPES_FLOOR[selectedFloorEdgeKey]) &&
                 FLOOR_EDGE_SHAPES_FLOOR[selectedFloorEdgeKey].length;
  pathEl.setAttribute('d', pathD(pts));
  pathEl.setAttribute('class', `floor-edge-line${custom ? ' custom' : ''} selected`);

  const bend = floorDraggingBend
    ? (FLOOR_EDGE_SHAPES_FLOOR[selectedFloorEdgeKey] || [])[floorDraggingBend.index]
    : null;
  if (bend) updateFloorBendHandle(floorDraggingBend.index, bend);
  if (activeRoute) renderFloorRouteLayer();
}

function scheduleFloorPathShapePreview() {
  if (floorPathShapeFrame) return;
  floorPathShapeFrame = requestAnimationFrame(() => {
    floorPathShapeFrame = 0;
    renderFloorSelectedEdgePreview();
  });
}

// Fills the Floor Path Shape edge picker with the connections on the open floor.
// Rebuilt whenever the floor changes or an edge is added/removed, since an edge
// list from another floor would select a key that does not exist here.
// Status line under the Floor Nodes tools. An empty floor and a floor plan that
// was never opened otherwise look identical — both show nothing at all.
function refreshFloorNodeStatus() {
  const box = el.floorNodeStatus;
  if (!box) return;

  const building = floorOverlayBuilding;
  const floor    = floorOverlayFloor;
  if (!building || !floor) {
    box.textContent = 'No floor plan open. Use Floor Plan Editor → Open Floor Plan.';
    return;
  }

  const onFloor = FLOOR_NODES.filter(n => n.building === building && n.floor === floor);
  const sel     = floorNodeMap[selectedFloorNodeId];
  if (sel && sel.building === building && sel.floor === floor) {
    const links = FLOOR_EDGES.filter(([a, b]) => a === sel.id || b === sel.id).length;
    box.textContent =
      `Editing "${sel.label || sel.id}" · ${links} connection${links === 1 ? '' : 's'} · ` +
      `${onFloor.length} node${onFloor.length === 1 ? '' : 's'} on ${floor}.`;
    return;
  }
  box.textContent = onFloor.length
    ? `${onFloor.length} node${onFloor.length === 1 ? '' : 's'} on ${floor} · click one on the plan to edit it.`
    : `No nodes on ${floor} yet — type a name above and press Add Node.`;
}

function renderFloorEdgeSelect() {
  const sel = el.floorEdgeSelect;
  if (!sel) return;
  const building = floorOverlayBuilding;
  const floor    = floorOverlayFloor;
  const onFloor  = FLOOR_EDGES.filter(([a, b]) => {
    const na = floorNodeMap[a];
    const nb = floorNodeMap[b];
    return na && nb && na.building === building && na.floor === floor &&
           nb.building === building && nb.floor === floor;
  });

  const options = onFloor
    .map(([a, b]) => ({
      key:   floorEdgeKey(a, b),
      label: `${floorNodeMap[a].label || a} ↔ ${floorNodeMap[b].label || b}`
    }))
    .filter(o => o.key)
    .sort((x, y) => x.label.localeCompare(y.label));

  // A key from a previously open floor must not survive into this one.
  if (selectedFloorEdgeKey && !options.some(o => o.key === selectedFloorEdgeKey)) {
    selectedFloorEdgeKey = '';
  }
  sel.innerHTML = `<option value="">(select a connection)</option>` +
    options.map(o => {
      const shaped = FLOOR_EDGE_SHAPES_FLOOR[o.key]?.length ? ' •' : '';
      return `<option value="${escapeAttr(o.key)}"${o.key === selectedFloorEdgeKey ? ' selected' : ''}>` +
             `${escapeHtml(o.label)}${shaped}</option>`;
    }).join('');
  sel.value = selectedFloorEdgeKey;
}

// Surgical per-frame update for a floor node drag — mirrors
// renderDraggedNodePreview: move just the dragged node's own circle/text and
// the floor-edge-lines touching it, instead of rebuilding the whole floor
// node/edge layer via innerHTML on every raw pointermove.
function renderFloorNodeDragPreview(nodeId) {
  const n = floorNodeMap[nodeId];
  if (!n || !el.floorNodeLayerSvg) return;
  const g = el.floorNodeLayerSvg.querySelector(`.floor-node-hit[data-floor-node-id="${CSS.escape(nodeId)}"]`);
  if (!g) {
    renderFloorNodeLayer();
    return;
  }
  const circle = g.querySelector('circle');
  const text   = g.querySelector('text');
  const k      = floorMarkerScale();
  if (circle) { circle.setAttribute('cx', n.svg_x); circle.setAttribute('cy', n.svg_y); }
  if (text)   { text.setAttribute('x', n.svg_x + 10 * k); text.setAttribute('y', n.svg_y - 10 * k); }

  Array.from(el.floorEdgeLayerSvg?.querySelectorAll('.floor-edge-line') || []).forEach(line => {
    if (line.dataset.a !== nodeId && line.dataset.b !== nodeId) return;
    const na = floorNodeMap[line.dataset.a];
    const nb = floorNodeMap[line.dataset.b];
    if (!na || !nb) return;
    line.setAttribute('x1', na.svg_x); line.setAttribute('y1', na.svg_y);
    line.setAttribute('x2', nb.svg_x); line.setAttribute('y2', nb.svg_y);
  });

  renderFloorRouteLayer();
}

function scheduleFloorNodeDragPreview() {
  if (floorDragFrame) return;
  floorDragFrame = requestAnimationFrame(() => {
    floorDragFrame = 0;
    if (!floorDraggingNode) return;
    renderFloorNodeDragPreview(floorDraggingNode.id);
  });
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

  if (!path || !building || !floor) {
    routeEl.innerHTML = '';
    updateFloorRouteNote();
    return;
  }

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

  if (!segments.length) {
    routeEl.innerHTML = '';
    updateFloorRouteNote();
    return;
  }

  const tx = floorLayerTransform();

  // Build a continuous path string for chained segments. Each segment is taken
  // through floorEdgePoints() so a reshaped edge draws the route along the same
  // bends the admin authored, rather than a straight line the walker cannot take.
  const points = [];
  segments.forEach(([na, nb], i) => {
    const pts = floorEdgePoints(na.id, nb.id);
    // Skip this segment's first point after the first segment — it is the
    // previous segment's last point and would emit a zero-length command.
    pts.slice(i === 0 ? 0 : 1).forEach((p, j) => {
      points.push(`${(i === 0 && j === 0) ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
    });
  });
  const d = points.join(' ');

  // Decision 4: reuse campus route CSS classes for consistent animated pulse
  routeEl.innerHTML =
    `<g transform="${tx}">` +
    `<path class="route-glow" vector-effect="non-scaling-stroke" d="${d}"></path>` +
    `<path class="route-line" vector-effect="non-scaling-stroke" d="${d}"></path>` +
    `</g>`;
  updateFloorRouteNote();
}

function syncFloorNodeLayerTransform() {
  const svgEl   = el.floorNodeLayerSvg;
  const edgeEl  = el.floorEdgeLayerSvg;
  const routeEl = el.floorRouteLayerSvg;
  const bendEl  = el.floorBendLayerSvg;
  const tx = floorLayerTransform();
  [svgEl, edgeEl, routeEl, bendEl].forEach(layer => {
    if (layer?.firstElementChild) layer.firstElementChild.setAttribute('transform', tx);
  });
  // Handle radius is expressed in user units scaled to a constant on-screen
  // size, so a zoom changes the radius as well as the transform.
  if (bendEl?.firstElementChild) {
    const r = (6 * floorMarkerScale()).toFixed(2);
    bendEl.querySelectorAll('.bend-handle').forEach(h => h.setAttribute('r', r));
  }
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
  const displayPath = computeDisplayPath(path);
  if (displayPath.length < 1) {
    el.routeProgressWrap.classList.add('hidden');
    return;
  }
  el.routeProgressWrap.classList.remove('hidden');
  const total   = displayPath.length;
  const visited = displayPath.filter(id => visitedSteps.has(id)).length;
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
  // The floor note carries a "steps left" count of its own — keep it honest.
  updateFloorRouteNote();

  // Auto-scroll the next unvisited step into view
  const next = Array.from(el.routeSteps.querySelectorAll('.step[data-route-node]'))
    .find(s => !visitedSteps.has(s.dataset.routeNode));
  next?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// D1 + D3: Focus a floor node — open/switch overlay, pan+zoom to the node,
// and pulse-highlight it.
// Async: the pan target and the marker to highlight only exist once the plan
// has been fetched and the node layer drawn.
async function focusFloorNode(id) {
  const fn = floorNodeMap[id];
  if (!fn || !fn.placed) return;

  // D3: if overlay is already open on same building but different floor, switch tab
  if (el.floorOverlay.classList.contains('open') &&
      floorOverlayBuilding === fn.building &&
      floorOverlayFloor !== fn.floor) {
    // renderFloorTabs, not renderFloorSvg — otherwise the tab strip keeps
    // highlighting the floor we just left.
    await renderFloorTabs(fn.building, fn.floor);
  } else if (!el.floorOverlay.classList.contains('open') ||
             floorOverlayBuilding !== fn.building) {
    // D1: open overlay if not open, or open for correct building
    await openFloorOverlay(fn.building, fn.floor);
  }

  // A slow fetch gives the user time to move on; don't yank the view back.
  if (floorOverlayBuilding !== fn.building || floorOverlayFloor !== fn.floor) return;

  // Pan + zoom so node is centred in the floor canvas at a comfortable zoom
  // svg_x/svg_y are plan coordinates — convert to canvas pixels before panning.
  const rect    = el.floorCanvas.getBoundingClientRect();
  const stagePt = floorSvgToStagePx(fn.svg_x, fn.svg_y);
  floorZoom = Math.max(floorZoom, 1.4);
  floorPanX = rect.width  / 2 - stagePt.x * floorZoom;
  floorPanY = rect.height / 2 - stagePt.y * floorZoom;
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
    renderFloorTabs(building, floor);   // keeps the tab strip in sync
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
  // Leaving fullscreen is a person taking control — a queued tour step must not
  // yank them back into a plan a moment later. Two exceptions: the tour itself
  // is leaving (a campus leg drops out of fullscreen to show the campus map,
  // and cancelling there would end the sequence at its first outdoor stretch),
  // and an already-paused tour, which is under manual control anyway — that one
  // keeps its bar so the remaining maps stay reachable.
  if (!routeTourAdvancing && !routeTourPaused) stopRouteFloorTour();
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

// ── Route map tour ───────────────────────────────────────────────────────────
// A route that enters a building is not drawn on one map. It crosses several:
// the campus map for the walk between buildings, then one floor plan per floor
// it uses. Presenting it means answering three questions in order — how many
// maps are involved, which one comes next, and where on each the route runs.
//
// routeMapItinerary() answers the first: it walks the path from start to
// destination and starts a new leg every time the map changes. Contiguous runs,
// not a unique set — a route that leaves a floor and comes back (GF → 1F → GF)
// visits three maps, and each visit is its own leg to show. The campus map is a
// leg like any other, so a route that crosses campus between two buildings
// pauses there on the way through instead of teleporting between them.
function routeMapItinerary(path) {
  const legs = [];
  (path || []).forEach(id => {
    const fn       = floorNodeMap[id];
    const kind     = fn ? 'floor'      : 'campus';
    const building = fn ? fn.building  : '';
    const floor    = fn ? fn.floor     : '';
    const last     = legs[legs.length - 1];
    if (last && last.kind === kind && last.building === building && last.floor === floor) {
      last.ids.push(id);
      return;
    }
    legs.push({
      kind, building, floor,
      ids:   [id],
      label: fn ? `${building} · ${floor}` : 'Campus map',
      // A plan that was never mapped, or that a guest may not open, cannot be
      // shown. It stays out of the sequence — but it is counted separately
      // rather than silently dropped, so the map count stays honest.
      viewable: kind === 'campus' ||
                Boolean(FLOOR_SVGS[building] && canViewFloorPlan(building))
    });
  });
  return legs;
}

// The floor legs alone — what the overlay's own indicators care about.
function routeFloorSegments(path) {
  return routeMapItinerary(path).filter(leg => leg.kind === 'floor');
}

function stopRouteFloorTour() {
  if (routeTourTimer) clearTimeout(routeTourTimer);
  routeTourTimer     = null;
  routeTourSegments  = [];
  routeTourIndex     = -1;
  routeTourPaused    = false;
  routeTourAdvancing = false;
  renderRouteTourBar();
}

function isRouteTourActive() {
  return routeTourSegments.length > 0 && routeTourIndex >= 0;
}

// Starts the sequence: every map the route crosses, in path order, pausing on
// each before moving to the next.
//
// Runs in both views. Admin used to be excluded on the grounds that a timer
// moving the plan under an editing hand is hostile — which is true of the
// timer, not of the sequence. So Admin gets the same itinerary, and the timer
// is what yields: a tour started mid-edit starts paused, and any edit begun
// during a tour pauses it (setMode / loadFloorNodeEditor). The bar's controls
// still step through every map by hand, which is the part an admin checking a
// cross-building route actually wants.
function startRouteFloorTour(path) {
  stopRouteFloorTour();

  const itinerary = routeMapItinerary(path);
  // A route that never leaves the campus map is already fully on screen —
  // there is no sequence to present.
  if (!itinerary.some(leg => leg.kind === 'floor')) return;

  const legs     = itinerary.filter(leg => leg.viewable);
  const withheld = itinerary.length - legs.length;
  if (!legs.length) return;

  routeTourSegments = legs;
  routeTourIndex    = -1;
  // Calculating a route without leaving an editing mode means the plan on
  // screen is a work surface. Present the first map, then hold — the person
  // presses play when they are ready to be walked through the rest.
  routeTourPaused   = mode !== 'idle';

  // The count first, as the brief asks: how many maps this route involves,
  // before the first one is shown.
  showToast(
    `Route crosses ${legs.length} map${legs.length === 1 ? '' : 's'}` +
    (withheld ? ` (+${withheld} plan${withheld === 1 ? '' : 's'} unavailable)` : '') +
    (routeTourPaused ? ' — paused, press play to step through' : ' — showing each in order')
  );
  showRouteTourLeg(0);
}

// Put one leg of the itinerary on screen. The campus map and a floor plan are
// two different presentations, so this is where they converge: whichever leg it
// is, afterwards the right map is showing, the step list points at its first
// stop, and the bar says which map of how many this is.
function showRouteTourLeg(index) {
  const leg = routeTourSegments[index];
  // A route cleared or replaced mid-tour leaves nothing to advance to.
  if (!leg || !activeRoute?.path?.length) {
    stopRouteFloorTour();
    return;
  }
  if (routeTourTimer) { clearTimeout(routeTourTimer); routeTourTimer = null; }
  routeTourIndex = index;

  // The transitions below tear the overlay down and build it back up, and
  // exitFloorFullscreen() treats that as the person taking control. It is not —
  // it is the tour doing its job, so the cancel is suppressed for the duration.
  routeTourAdvancing = true;
  if (leg.kind === 'campus') {
    if (fullscreenFloor) exitFloorFullscreen(false);
    else el.floorOverlay.classList.remove('open');
    // Frame this leg specifically, not the whole route: the campus stretch
    // between two buildings is what the person is being shown right now.
    fitMapToRoute(leg.ids);
    updateFloorIndicatorBadge();
  } else if (el.floorOverlay.classList.contains('open') &&
             floorOverlayBuilding === leg.building) {
    renderFloorTabs(leg.building, leg.floor);   // same building, next floor
  } else if (currentView === 'graph') {
    enterFloorFullscreen(leg.building, leg.floor);
  } else {
    // Admin keeps its own chrome. Fullscreen swaps Close for "← Campus" and is
    // built for a guest being guided; an admin opening a plan mid-tour still
    // wants the editor's overlay, with its floor tools and its close button.
    openFloorOverlay(leg.building, leg.floor);
  }
  routeTourAdvancing = false;

  // Highlight where this leg starts so the step list follows the map.
  activeStepId = leg.ids[0] || activeStepId;
  updateVisitedSteps();
  updateFloorPhaseIndicator();
  renderRouteTourBar();

  if (!routeTourPaused) scheduleRouteTourStep();
}

// The pause on each map before the next one. The campus leg and a floor leg get
// different dwells — a floor plan is denser and takes longer to read.
function scheduleRouteTourStep() {
  if (routeTourTimer) { clearTimeout(routeTourTimer); routeTourTimer = null; }
  const leg = routeTourSegments[routeTourIndex];
  if (!leg) return;
  // The last map is the destination's own — the tour ends there and stays put,
  // because that is the view the person actually needs.
  if (routeTourIndex + 1 >= routeTourSegments.length) return;
  const dwell = leg.kind === 'campus' ? ROUTE_TOUR_CAMPUS_MS : ROUTE_TOUR_FLOOR_MS;
  routeTourTimer = setTimeout(() => showRouteTourLeg(routeTourIndex + 1), dwell);
}

// Manual step. Driving the sequence by hand implies wanting it to stay where it
// is put, so stepping pauses — the play button resumes the timed run.
function stepRouteTour(delta) {
  if (!isRouteTourActive()) return;
  const next = routeTourIndex + delta;
  if (next < 0 || next >= routeTourSegments.length) return;
  routeTourPaused = true;
  showRouteTourLeg(next);
}

function jumpRouteTour(index) {
  if (!isRouteTourActive() || !routeTourSegments[index]) return;
  routeTourPaused = true;
  showRouteTourLeg(index);
}

// An edit has begun — stop the clock but keep the sequence. Distinct from
// stopRouteFloorTour(): the maps are still listed on the bar and still one
// click away, which is what an admin checking a cross-building route wants
// after they finish the node they were placing.
function pauseRouteTourForEdit() {
  if (!isRouteTourActive() || routeTourPaused) return;
  routeTourPaused = true;
  if (routeTourTimer) { clearTimeout(routeTourTimer); routeTourTimer = null; }
  renderRouteTourBar();
}

// Tapping a step in the route list is the person choosing which map to look at.
// The tour holds where they put it rather than fighting them: the sequence stays
// available — the bar still says which map of how many this is — but nothing
// moves on a timer until they press play again.
function syncRouteTourToStep(id) {
  if (!isRouteTourActive()) return;
  const index = routeTourSegments.findIndex(leg => leg.ids.includes(id));
  if (index < 0) return;
  routeTourPaused = true;
  if (routeTourTimer) { clearTimeout(routeTourTimer); routeTourTimer = null; }
  routeTourIndex = index;
  renderRouteTourBar();
}

function toggleRouteTourPause() {
  if (!isRouteTourActive()) return;
  routeTourPaused = !routeTourPaused;
  if (routeTourPaused) {
    if (routeTourTimer) { clearTimeout(routeTourTimer); routeTourTimer = null; }
  } else {
    scheduleRouteTourStep();
  }
  renderRouteTourBar();
}

// The bar is the answer to "how many maps and where am I": a dot per map, the
// current one filled, and the controls to hold or step. Hidden entirely when no
// tour is running, so it never sits there as dead chrome.
function renderRouteTourBar() {
  const bar = el.routeTourBar;
  if (!bar) return;
  if (!isRouteTourActive()) { bar.classList.add('hidden'); return; }

  const total = routeTourSegments.length;
  const leg   = routeTourSegments[routeTourIndex];
  bar.classList.remove('hidden');

  if (el.routeTourLabel) {
    el.routeTourLabel.textContent =
      `Map ${routeTourIndex + 1} of ${total} · ${leg.label}` +
      (routeTourPaused ? ' · paused' : '');
  }
  if (el.routeTourDots) {
    el.routeTourDots.innerHTML = routeTourSegments.map((item, i) => {
      const state = i === routeTourIndex ? ' current' : (i < routeTourIndex ? ' done' : '');
      return `<button class="route-tour-dot${state}" type="button" data-tour-index="${i}" ` +
             `title="${escapeAttr(`Map ${i + 1} of ${total} — ${item.label}`)}" ` +
             `aria-label="${escapeAttr(`Show map ${i + 1}, ${item.label}`)}"></button>`;
    }).join('');
  }
  if (el.routeTourPlayBtn) {
    el.routeTourPlayBtn.textContent = routeTourPaused ? '▶' : '❙❙';
    el.routeTourPlayBtn.title       = routeTourPaused
      ? 'Resume the sequence'
      : 'Pause on this map';
    el.routeTourPlayBtn.setAttribute('aria-label', routeTourPaused ? 'Resume tour' : 'Pause tour');
  }
  if (el.routeTourPrevBtn) el.routeTourPrevBtn.disabled = routeTourIndex <= 0;
  if (el.routeTourNextBtn) el.routeTourNextBtn.disabled = routeTourIndex >= total - 1;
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
  // While the tour is running, say which leg this is — "1F" alone does not tell
  // you whether more maps are coming. Same numbering as the tour bar: the
  // campus map counts, so this is "map i of n", not "plan i of n".
  const tour = routeTourSegments.length > 1 && routeTourIndex >= 0
    ? ` · map ${routeTourIndex + 1} of ${routeTourSegments.length}`
    : '';
  el.floorPhaseLabel.textContent = total > 0
    ? `${floorOverlayBuilding} · ${floorOverlayFloor} · ${remaining}/${total} steps remaining${tour}`
    : `${floorOverlayBuilding} · ${floorOverlayFloor}${tour}`;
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
