// ─────────────────────────────────────────────────────────────────────────────
// events.js — Event wiring, pointer handlers, init sequence
//
// Dependencies : data.js, engine.js, state.js, render.js, admin.js, route.js
// This file loads last. It wires all DOM events then runs the init sequence.
//
// RULES FOR THIS FILE:
//   • The only code that runs at module level is wireEvents() and the init call
//   • All DOM interaction flows through functions defined in earlier modules
//   • screenToMap, eventTargetNode, zoomAt live here — called only from handlers
// ─────────────────────────────────────────────────────────────────────────────


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 1 — Coordinate and hit-test helpers
// ══════════════════════════════════════════════════════════════════════════════

function screenToMap(evt) {
  const rect = el.mapArea.getBoundingClientRect();
  return {
    x: (evt.clientX - rect.left - panX) / scale,
    y: (evt.clientY - rect.top  - panY) / scale
  };
}

function eventTargetNode(evt) {
  const g = evt.target.closest?.('.node-hit');
  return g ? g.dataset.nodeId : '';
}

function zoomAt(factor, sx, sy) {
  const old  = scale;
  const next = Math.max(0.25, Math.min(5, scale * factor));
  const mx   = (sx - panX) / old;
  const my   = (sy - panY) / old;
  scale = next;
  panX  = sx - mx * scale;
  panY  = sy - my * scale;
  applyTransform();
}

// Eases discrete zoom steps (wheel ticks, +/- buttons, fit) via CSS transition.
// Not used for drag-pan or pinch, which need instant 1:1 pointer tracking.
let _zoomAnimTimer = null;
function animateZoomStep(applyFn) {
  el.mapStage.classList.add('zoom-anim');
  applyFn();
  clearTimeout(_zoomAnimTimer);
  _zoomAnimTimer = setTimeout(() => el.mapStage.classList.remove('zoom-anim'), 180);
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 2 — Map pointer handlers
// ══════════════════════════════════════════════════════════════════════════════

function onMapPointerDown(evt) {
  if (el.floorOverlay.classList.contains('open')) return;

  // Drag-pan and pinch need instant 1:1 tracking — never ease these.
  el.mapStage.classList.remove('zoom-anim');

  // Gap 1: track pointer for pinch-to-zoom
  mapPointers.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
  if (mapPointers.size === 2) {
    // Second finger — cancel single-finger actions, init pinch
    panning      = null;
    draggingNode = null;
    draggingBend = null;
    const pts = Array.from(mapPointers.values());
    pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    evt.preventDefault();
    return;
  }

  const bend = evt.target.closest?.('.bend-handle');
  if (bend && mode === 'edit-path') {
    draggingBend = { index: Number(bend.dataset.bendIndex), dirty: false };
    evt.preventDefault();
    return;
  }

  const nodeId = eventTargetNode(evt);
  if (nodeId) {
    if (isRouteChangeMode()) {
      handleRouteChangeNodeClick(nodeId);
      evt.preventDefault();
      return;
    }
    if (mode === 'connection') {
      handleConnectionTarget(nodeId);
      evt.preventDefault();
      return;
    }
    selectedNodeId = nodeId;
    loadAdminNode(nodeId);
    // Structure Groups: in Graph view, tapping a building-entry node opens its floor overlay
    tryOpenBuildingLink(nodeId);
    const canDragNode = currentView === 'admin' && el.allowNodeMoveToggle?.checked;
    if (canDragNode) draggingNode = { id: nodeId, dirty: false };
    evt.preventDefault();
    return;
  }

  const pt = screenToMap(evt);
  if (mode === 'place-selected') { placeSelectedNodeAt(pt); evt.preventDefault(); return; }
  if (mode === 'add-node')       { addNodeAt(pt);           evt.preventDefault(); return; }
  if (mode === 'edit-path')      { addBendPoint(pt);        evt.preventDefault(); return; }

  panning = { x: evt.clientX, y: evt.clientY, panX, panY };
  evt.preventDefault();
}

function onMapPointerMove(evt) {
  // Gap 1: update pointer position
  if (mapPointers.has(evt.pointerId)) {
    mapPointers.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
  }
  // Gap 1: two-finger pinch-to-zoom on campus map
  if (mapPointers.size === 2 && pinchStartDist > 0) {
    const pts     = Array.from(mapPointers.values());
    const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    if (newDist > 0) {
      const factor = newDist / pinchStartDist;
      const midX   = (pts[0].x + pts[1].x) / 2;
      const midY   = (pts[0].y + pts[1].y) / 2;
      const rect   = el.mapArea.getBoundingClientRect();
      beginZoomSession();
      zoomAt(factor, midX - rect.left, midY - rect.top);
      pinchStartDist = newDist;
    }
    evt.preventDefault();
    return;
  }

  // Phase A-coord: floor node drag (handled by window-level move like campus drag)
  if (floorDraggingNode) {
    onFloorNodeDragMove(evt);
    return;
  }

  // Gap 1: update floor pointer position
  if (floorPointers.has(evt.pointerId)) {
    floorPointers.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
  }
  // Gap 1: two-finger pinch-to-zoom on floor overlay
  if (floorPointers.size === 2 && floorPinchStartDist > 0) {
    const pts     = Array.from(floorPointers.values());
    const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    if (newDist > 0) {
      const factor = newDist / floorPinchStartDist;
      const rect   = el.floorCanvas.getBoundingClientRect();
      const midX   = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY   = (pts[0].y + pts[1].y) / 2 - rect.top;
      zoomFloor(factor, midX, midY);
      floorPinchStartDist = newDist;
    }
    evt.preventDefault();
    return;
  }

  // Floor bend drag. Handled here rather than in onFloorPointerDown's own move
  // handler because the pointer routinely leaves the canvas mid-drag, and this
  // window-level listener is the one that still sees it.
  if (floorDraggingBend && selectedFloorEdgeKey) {
    const bends = FLOOR_EDGE_SHAPES_FLOOR[selectedFloorEdgeKey] || [];
    if (bends[floorDraggingBend.index]) {
      const { w, h } = floorViewSize(floorOverlayBuilding, floorOverlayFloor);
      const p = floorClientToSvg(evt.clientX, evt.clientY);
      bends[floorDraggingBend.index] = {
        x: Math.round(clamp(p.x, 0, w)),
        y: Math.round(clamp(p.y, 0, h))
      };
      FLOOR_EDGE_SHAPES_FLOOR[selectedFloorEdgeKey] = bends;
      floorDraggingBend.dirty = true;
      scheduleFloorPathShapePreview();
    }
    evt.preventDefault();
    return;
  }

  if (floorPanning) {
    floorPanX = floorPanning.panX + (evt.clientX - floorPanning.x);
    floorPanY = floorPanning.panY + (evt.clientY - floorPanning.y);
    applyFloorTransform();
    return;
  }
  if (el.floorOverlay.classList.contains('open')) return;

  const pt = screenToMap(evt);
  el.coordsBar.textContent = `X:${Math.round(pt.x)} Y:${Math.round(pt.y)}`;

  if (draggingBend || draggingNode || panning) {
    cancelHoverReveal(true);
  } else {
    scheduleHoverReveal(pt);
  }

  if (draggingBend && selectedEdgeKey) {
    const bends = EDGE_SHAPES[selectedEdgeKey] || [];
    if (bends[draggingBend.index]) {
      bends[draggingBend.index] = { x: clamp(pt.x, 0, 800), y: clamp(pt.y, 0, 600) };
      EDGE_SHAPES[selectedEdgeKey] = bends;
      draggingBend.dirty = true;
      schedulePathShapePreview();
    }
    return;
  }

  if (draggingNode) {
    const node = nodeMap[draggingNode.id];
    if (node) {
      placeNodeAt(node, pt.x, pt.y);
      draggingNode.dirty = true;
      if (node.id === selectedNodeId) {
        el.adminNodeX.value = Math.round(node.x);
        el.adminNodeY.value = Math.round(node.y);
      }
      scheduleDraggedNodePreview();
    }
    return;
  }

  if (panning) {
    beginPanSession();
    panX = panning.panX + evt.clientX - panning.x;
    panY = panning.panY + evt.clientY - panning.y;
    applyTransform();
    return;
  }

  const nodeId = eventTargetNode(evt);
  if (nodeId && nodeId !== lastHoverNode) showTooltip(nodeId, evt);
  if (!nodeId) hideTooltip();
}

function onMapPointerUp(evt) {
  // Gap 1: remove pointer from map tracking
  if (evt) {
    mapPointers.delete(evt.pointerId);
    floorPointers.delete(evt.pointerId);
  }
  if (mapPointers.size   < 2) pinchStartDist      = 0;
  if (floorPointers.size < 2) floorPinchStartDist  = 0;

  // Commit a floor bend drag. One history entry per drag, holding where the
  // bend started and where it ended — not one per pointermove frame.
  if (floorDraggingBend) {
    const drag = floorDraggingBend;
    floorDraggingBend = null;
    if (floorPathShapeFrame) {
      cancelAnimationFrame(floorPathShapeFrame);
      floorPathShapeFrame = 0;
    }
    if (drag.dirty) commitFloorBendDrag(drag);
    else renderFloorBends();
    return;
  }

  // Phase A-coord: commit floor node drag
  if (floorDraggingNode) {
    onFloorNodeDragEnd();
    return;
  }

  if (floorPanning) {
    floorPanning = null;
    el.floorCanvas.classList.remove('dragging');
    return;
  }
  const shouldSaveBend = draggingBend?.dirty === true;
  const shouldSaveNode = draggingNode?.dirty === true;
  if (shouldSaveBend && pathShapeFrame) {
    cancelAnimationFrame(pathShapeFrame);
    pathShapeFrame = 0;
    renderSelectedEdgePreview();
  }
  if (shouldSaveNode && dragNodeFrame) {
    cancelAnimationFrame(dragNodeFrame);
    dragNodeFrame = 0;
  }
  draggingNode = null;
  draggingBend = null;
  panning      = null;
  // The per-frame preview during a node drag skips buildUnifiedGraph() for
  // speed (see scheduleDraggedNodePreview) — bring the graph model back in
  // sync now that the drag is finished, once, instead of every frame.
  if (shouldSaveNode) buildUnifiedGraph();
  if (shouldSaveBend || shouldSaveNode) saveAll();
  clearTimeout(zoomIdleTimer);
  el.mapArea.classList.remove('panning');
  if (shouldSaveBend || shouldSaveNode) renderMap();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 3 — Floor overlay pointer handler
// ══════════════════════════════════════════════════════════════════════════════

// The node/bend overlay is a *sibling* of floorCanvas with pointer-events:none,
// and its markers re-enable pointer events on themselves. So a press on a marker
// targets the overlay subtree and never bubbles to floorCanvas — grabbing a node
// or a bend handle has to be listened for here, on the overlay itself.
// onFloorPointerDown below still owns presses that land on the bare plan.
function onFloorOverlayPointerDown(evt) {
  if (!el.floorOverlay.classList.contains('open')) return;
  if (evt.button !== 0) return;

  // Grabbing a bend handle beats grabbing a node: a handle dragged on top of a
  // node must still be the thing that moves.
  if (mode === 'floor-edit-path' && selectedFloorEdgeKey) {
    const handle = evt.target.closest?.('[data-floor-bend-index]');
    if (handle) {
      const index = Number(handle.dataset.floorBendIndex);
      const orig  = (FLOOR_EDGE_SHAPES_FLOOR[selectedFloorEdgeKey] || [])[index];
      if (orig) {
        // The drag mutates the point in place, so undo has nothing to restore
        // from unless the start position is captured now.
        floorDraggingBend = { index, dirty: false, origX: orig.x, origY: orig.y };
        evt.preventDefault();
        evt.stopPropagation();
      }
      return;
    }
    // While reshaping, a press on a node is not a node drag.
    return;
  }

  // Phase A-coord Decision 8: floor node drag.
  // Gated by its own toggle, same as the campus map above — see the press
  // handler at the top of this file. Without it every pan that started on a
  // marker moved that marker instead.
  if (currentView === 'admin' && el.allowFloorNodeMoveToggle?.checked &&
      mode !== 'floor-add-node' && mode !== 'floor-connection') {
    const g = evt.target.closest('[data-floor-node-id]');
    if (g && startFloorNodeDrag(g.dataset.floorNodeId, evt)) {
      evt.preventDefault();
      evt.stopPropagation();
      return;
    }
  }

  // The press was not a drag. Markers live in an overlay floorCanvas never sees
  // events from, so leaving it here makes every marker a dead spot: no drag and
  // no pan either. Hand it to the plan's own handler so the plan still pans from
  // on top of a node. Skipped in floor-add-node, where that handler would place
  // a node under the cursor rather than pan.
  //
  // capture:false is load-bearing. Pointer capture retargets the compatibility
  // mouse events that follow — including `click` — to the capture element, so
  // capturing to floorCanvas here swallowed the click that selects a node: the
  // delegated handler never saw a target inside [data-floor-node-id] and
  // clicking a marker silently did nothing. Panning does not need the capture
  // anyway; its move and up handlers are bound to window.
  if (mode !== 'floor-add-node') onFloorPointerDown(evt, { capture: false });
}

// opts.capture — pass false when the press started on a node marker rather than
// the bare plan. See the note in onFloorOverlayPointerDown: capturing there
// retargets the following click and kills node selection.
function onFloorPointerDown(evt, opts = {}) {
  if (!el.floorOverlay.classList.contains('open')) return;
  if (evt.button !== 0) return;
  if (evt.target.closest('button, [data-floor-tab], [data-floor-delete]')) return;

  // Gap 1: track pointer for floor pinch-to-zoom
  floorPointers.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
  if (floorPointers.size === 2) {
    floorPanning = null;
    floorDraggingNode = null;
    floorDraggingBend = null;
    const pts = Array.from(floorPointers.values());
    floorPinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    evt.preventDefault();
    return;
  }

  // In floor-add-node mode, place a node at the clicked SVG coordinate
  if (mode === 'floor-add-node') {
    addFloorNodeAt(floorClientToSvg(evt.clientX, evt.clientY));
    evt.preventDefault();
    return;
  }

  // In floor-edit-path mode, a click on empty plan adds a bend to the open edge
  if (mode === 'floor-edit-path' && selectedFloorEdgeKey) {
    addFloorBendPoint(floorClientToSvg(evt.clientX, evt.clientY));
    evt.preventDefault();
    return;
  }

  // Normal pan behaviour
  floorPanning = {
    x:          evt.clientX,
    y:          evt.clientY,
    panX:       floorPanX,
    panY:       floorPanY,
    pointerId:  evt.pointerId
  };
  el.floorCanvas.classList.add('dragging');
  if (opts.capture !== false) el.floorCanvas.setPointerCapture?.(evt.pointerId);
  evt.preventDefault();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 4 — Event wiring
// ══════════════════════════════════════════════════════════════════════════════

// ── Phase D: unified route step click handler ─────────────────────────────────
// Handles three distinct interactions in one listener:
//   1. Check button click  → D4 mark step visited / unvisited
//   2. Route change mode   → existing handleRouteChangeNodeClick
//   3. Floor node step     → D1/D3 focusFloorNode (open/switch floor + zoom + pulse)
//   4. Campus node step    → D1 centerOnNode (campus map pan)
function routeStepClick(evt) {
  // Any deliberate step interaction ends the automatic tour — from here the
  // person is driving.
  stopRouteFloorTour();
  // D4: check button — toggle visited state
  const checkBtn = evt.target.closest('[data-step-check]');
  if (checkBtn) {
    const id = checkBtn.dataset.stepCheck;
    if (visitedSteps.has(id)) visitedSteps.delete(id);
    else visitedSteps.add(id);
    updateVisitedSteps();
    return;
  }

  const stepEl = evt.target.closest('[data-route-node]');
  if (!stepEl) return;
  const id = stepEl.dataset.routeNode;

  // Route change mode takes priority
  if (isRouteChangeMode()) {
    handleRouteChangeNodeClick(id);
    return;
  }

  // Set as active step
  activeStepId = id;
  updateVisitedSteps();
  // Picking a step by hand takes the sequence off its timer and parks it on the
  // map that step is on, so the view stays where it was put.
  syncRouteTourToStep(id);

  // D1 + D3: floor node → Phase C enter fullscreen, then focus node
  if (floorNodeMap[id]) {
    const fn = floorNodeMap[id];
    if (currentView === 'graph' && fn && FLOOR_SVGS[fn.building] && !fullscreenFloor) {
      enterFloorFullscreen(fn.building, fn.floor);
    }
    // Handles the "already open on another floor" case itself — switching here
    // too would start a second fetch of the same plan.
    focusFloorNode(id);
    return;
  }

  // D1: campus node → center on campus map + Structure Groups: open building overlay
  if (nodeMap[id]) {
    // Phase C: tapping a campus step while in fullscreen exits floor view (Decision 4)
    if (fullscreenFloor) exitFloorFullscreen(false);
    centerOnNode(id);
    tryOpenBuildingLink(id);
    return;
  }
}

function wireEvents() {
  // UI scale
  if (el.uiScaleSelect) {
    el.uiScaleSelect.addEventListener('change', () =>
      applyUiScale(el.uiScaleSelect.value, { persist: true, refit: true })
    );
  }

  // Option B: resume navigation banner buttons
  if (el.resumeAcceptBtn) {
    el.resumeAcceptBtn.addEventListener('click', () => {
      const state = loadResumeState();
      hideResumeBanner();
      if (!state) return;
      // Restore from/to selects — add dynamic options for floor nodes if needed
      [{ select: el.fromSelect, id: state.from },
       { select: el.toSelect,   id: state.to   }].forEach(({ select, id }) => {
        if (![...select.options].some(o => o.value === id)) {
          const fn  = floorNodeMap[id];
          const opt = document.createElement('option');
          opt.value       = id;
          opt.textContent = fn
            ? `${fn.label || id} (${fn.building} · ${fn.floor})`
            : id;
          select.appendChild(opt);
        }
        select.value = id;
      });
      if (el.accessibleOnly) el.accessibleOnly.checked = state.accessibleOnly === true;
      findRoute();
    });
  }
  if (el.resumeDismissBtn) {
    el.resumeDismissBtn.addEventListener('click', () => {
      clearResumeState();
      hideResumeBanner();
    });
  }
  el.findRouteBtn.addEventListener('click', () => findRoute());
  el.clearRouteBtn.addEventListener('click', clearRoute);

  // Route finalizer
  el.lockRouteBtn.addEventListener('click',         lockCurrentRoute);
  el.changeRouteBtn.addEventListener('click',       startRouteChangeMode);
  el.undoRouteChangeBtn.addEventListener('click',   undoRouteChangeStep);
  el.cancelRouteChangeBtn.addEventListener('click', () => cancelRouteChange());
  el.routeSteps.addEventListener('click', evt => routeStepClick(evt));

  // Search
  el.searchInput.addEventListener('input', populateSearchList);
  el.locationList.addEventListener('click', evt => {
    const item = evt.target.closest('.location-item');
    if (item) selectLocationItem(item);
  });

  // Node editor
  el.adminNodeSelect.addEventListener('change', () => loadAdminNode(el.adminNodeSelect.value));
  // "N unplaced" chip → Admin, with the node list narrowed to those nodes.
  if (el.unplacedChip) {
    el.unplacedChip.addEventListener('click', showUnplacedNodes);
    el.unplacedChip.addEventListener('keydown', evt => {
      if (evt.key === 'Enter' || evt.key === ' ') { evt.preventDefault(); showUnplacedNodes(); }
    });
  }
  // The note's "Show all" button is re-rendered on every filter pass, so the
  // listener is delegated to the container rather than bound to the button.
  if (el.adminUnplacedNote) {
    el.adminUnplacedNote.addEventListener('click', evt => {
      if (evt.target.closest('#adminShowAllNodesBtn')) clearUnplacedFilter();
    });
  }

  if (el.adminNodeSearch) {
    // Typing means the admin wants to search everything, so the unplaced
    // restriction lifts rather than silently intersecting with the query.
    el.adminNodeSearch.addEventListener('input', () => {
      if (el.adminNodeSearch.value.trim()) adminUnplacedOnly = false;
      filterAdminNodeSelect();
    });
  }
  // POT-01: toggle floor-transition fields + Structure Groups: refresh building link
  // The Building Link panel previews what the node WOULD look like with the
  // form's current values, so the spread of the saved node has to come first —
  // otherwise the saved type wins and the panel never reacts to the dropdowns.
  const previewBuildingLink = () => {
    const n = nodeMap[selectedNodeId];
    refreshFloorTransitionFields({
      ...(n || {}),
      type:            el.adminNodeType?.value || (n && n.type) || '',
      parent_building: el.adminParentBuilding?.value || ''
    });
  };
  if (el.adminNodeType)       el.adminNodeType.addEventListener('change', previewBuildingLink);
  // Repopulates From/To Floor from the newly chosen building's floor list
  if (el.adminParentBuilding) el.adminParentBuilding.addEventListener('change', previewBuildingLink);
  el.saveNodeBtn.addEventListener('click',      saveNode);
  el.placeNodeBtn.addEventListener('click',     startPlaceSelectedMode);
  el.clearPositionBtn.addEventListener('click', clearSelectedPosition);
  el.startAddNodeBtn.addEventListener('click',  startAddNodeMode);
  el.connectionModeBtn.addEventListener('click', startConnectionMode);
  if (el.deleteNodeBtn) el.deleteNodeBtn.addEventListener('click', deleteNode);

  // Path shape editor
  el.edgeSelect.addEventListener('change', () => {
    selectedEdgeKey = el.edgeSelect.value;
    renderMap();
  });
  el.editPathBtn.addEventListener('click',   startPathMode);
  el.undoBendBtn.addEventListener('click',   undoBend);
  el.clearShapeBtn.addEventListener('click', clearShape);

  // Floor tabs switch the visible floor. There is no add/replace/remove flow in
  // this build — floor plans are not linked to buildings by anything yet.
  el.floorTabs.addEventListener('click', evt => {
    const tab = evt.target.closest('[data-floor-tab]');
    if (tab) renderFloorTabs(floorOverlayBuilding, tab.dataset.floorTab);
  });
  el.closeFloorBtn.addEventListener('click', () => {
    if (fullscreenFloor) {
      // In fullscreen mode, close button exits fullscreen and closes overlay
      exitFloorFullscreen(false);
    } else {
      el.floorOverlay.classList.remove('open');
    }
    if (mode === 'floor-add-node' || mode === 'floor-connection' || mode === 'floor-edit-path') {
      setMode('idle');
    }
    // A drag left mid-gesture must not survive the overlay closing.
    floorDraggingNode = null;
    floorDraggingBend = null;
    if (el.floorModeBadge) el.floorModeBadge.style.display = 'none';
    updateFloorIndicatorBadge();
  });

  // Phase C: back button — exits fullscreen, returns to campus map
  if (el.floorBackBtn) {
    el.floorBackBtn.addEventListener('click', () => {
      exitFloorFullscreen(false);
    });
  }

  // Route map tour controls. The bar is fixed above the floor overlay, so these
  // are the same buttons whether a campus leg or a floor plan is on screen.
  if (el.routeTourPrevBtn) el.routeTourPrevBtn.addEventListener('click', () => stepRouteTour(-1));
  if (el.routeTourNextBtn) el.routeTourNextBtn.addEventListener('click', () => stepRouteTour(1));
  if (el.routeTourPlayBtn) el.routeTourPlayBtn.addEventListener('click', toggleRouteTourPause);
  if (el.routeTourDoneBtn) {
    el.routeTourDoneBtn.addEventListener('click', () => {
      // Ends the sequence and leaves the map where it is — the person has
      // arrived at the one they wanted.
      stopRouteFloorTour();
      showToast('Map tour ended');
    });
  }
  if (el.routeTourDots) {
    el.routeTourDots.addEventListener('click', evt => {
      const dot = evt.target.closest('[data-tour-index]');
      if (dot) jumpRouteTour(Number(dot.dataset.tourIndex));
    });
  }

  // Phase D: clicking floor indicator badge re-opens overlay for current building/floor
  if (el.floorIndicatorBadge) {
    el.floorIndicatorBadge.addEventListener('click', () => {
      if (floorOverlayBuilding) openFloorOverlay(floorOverlayBuilding, floorOverlayFloor);
    });
  }
  // ── Node Types panel ────────────────────────────────────────────────────────
  if (el.nodeTypeList) {
    // Delegated: the rows are re-rendered on every registry change.
    el.nodeTypeList.addEventListener('click', evt => {
      const btn = evt.target.closest('button[data-type-edit], button[data-type-del]');
      if (!btn || btn.disabled) return;
      if (btn.dataset.typeEdit != null) {
        nodeTypeDeleting = '';
        loadNodeTypeForm(btn.dataset.typeEdit);
      } else {
        startDeleteNodeType(btn.dataset.typeDel);
      }
    });
  }
  if (el.nodeTypeSaveBtn)   el.nodeTypeSaveBtn.addEventListener('click', saveNodeType);
  if (el.nodeTypeCancelBtn) el.nodeTypeCancelBtn.addEventListener('click', () => loadNodeTypeForm(''));
  if (el.nodeTypeDeleteConfirmBtn) {
    el.nodeTypeDeleteConfirmBtn.addEventListener('click', confirmDeleteNodeType);
  }
  if (el.nodeTypeDeleteCancelBtn) {
    el.nodeTypeDeleteCancelBtn.addEventListener('click', cancelDeleteNodeType);
  }
  if (el.nodeTypeTransition) {
    // A floor transition is a connector by definition — show that in the form
    // rather than silently correcting it on save.
    el.nodeTypeTransition.addEventListener('change', () => {
      if (el.nodeTypeTransition.checked && el.nodeTypeConnector) {
        el.nodeTypeConnector.checked = true;
      }
    });
  }
  if (el.nodeTypeId) {
    // Type ids are stored on nodes and exported — normalise as it is typed so
    // what the field shows is what gets saved.
    el.nodeTypeId.addEventListener('blur', () => {
      el.nodeTypeId.value = normalizeNodeTypeId(el.nodeTypeId.value);
    });
  }

  // ── Floor Plan Mapping panel ────────────────────────────────────────────────
  if (el.regBuildingSelect) {
    el.regBuildingSelect.addEventListener('change', () =>
      selectRegistryBuilding(el.regBuildingSelect.value));
  }
  if (el.regAddBuildingBtn) el.regAddBuildingBtn.addEventListener('click', addRegistryBuilding);
  if (el.regAddNodeSelect) {
    el.regAddNodeSelect.addEventListener('change', () => {
      linkRegistryNode(el.regAddNodeSelect.value);
      el.regAddNodeSelect.value = '';
    });
  }
  if (el.regNodeList) {
    el.regNodeList.addEventListener('click', evt => {
      const btn = evt.target.closest('[data-reg-unlink]');
      if (btn) unlinkRegistryNode(btn.dataset.regUnlink);
    });
  }
  if (el.regAddFloorBtn) el.regAddFloorBtn.addEventListener('click', addRegistryFloor);
  if (el.regFloorList) {
    // Delegated: the floor rows are re-rendered on every edit, so per-element
    // listeners would be rebound constantly.
    el.regFloorList.addEventListener('click', evt => {
      const btn = evt.target.closest('button[data-reg-floor-up], button[data-reg-floor-down], ' +
                                     'button[data-reg-floor-del], button[data-reg-wing-add], ' +
                                     'button[data-reg-wing-del]');
      if (!btn) return;
      const d = btn.dataset;
      if (d.regFloorUp   != null) moveRegistryFloor(Number(d.regFloorUp), -1);
      else if (d.regFloorDown != null) moveRegistryFloor(Number(d.regFloorDown), 1);
      else if (d.regFloorDel  != null) removeRegistryFloor(Number(d.regFloorDel));
      else if (d.regWingAdd   != null) addRegistryWing(Number(d.regWingAdd));
      else if (d.regWingDel   != null) {
        const [f, w] = d.regWingDel.split(':').map(Number);
        removeRegistryWing(f, w);
      }
    });
    // 'change' not 'input': re-rendering on every keystroke would steal focus
    el.regFloorList.addEventListener('change', evt => {
      const t = evt.target;
      if (t.dataset.regFloorId != null) {
        renameRegistryFloor(Number(t.dataset.regFloorId), t.value);
        renderFloorRegistryPanel();
      } else if (t.dataset.regWingPath != null) {
        const [f, w] = t.dataset.regWingPath.split(':').map(Number);
        setRegistryWingPath(f, w, t.value);
        renderFloorRegistryPanel();
      }
    });
  }
  if (el.regPublicToggle) {
    el.regPublicToggle.addEventListener('change', () =>
      setFloorPermission(registrySelected, el.regPublicToggle.checked));
  }
  if (el.regSaveBtn)  el.regSaveBtn.addEventListener('click',  saveFloorRegistry);
  if (el.regResetBtn) el.regResetBtn.addEventListener('click', resetFloorRegistry);

  // Phase A: floor admin panel buttons
  if (el.floorAddNodeBtn) {
    el.floorAddNodeBtn.addEventListener('click', startFloorAddNodeMode);
  }
  if (el.floorConnectionModeBtn) {
    el.floorConnectionModeBtn.addEventListener('click', startFloorConnectionMode);
  }
  if (el.floorSaveNodeBtn) {
    el.floorSaveNodeBtn.addEventListener('click', saveFloorNode);
  }
  if (el.floorCrossFloorSelect) {
    // Changing the floor refills the node list for that floor.
    el.floorCrossFloorSelect.addEventListener('change', () => {
      const n = floorNodeMap[selectedFloorNodeId];
      if (n) populateFloorCrossSelects(n.building, n.floor);
    });
  }
  if (el.floorCrossLinkBtn) el.floorCrossLinkBtn.addEventListener('click', toggleFloorCrossLink);
  if (el.floorNodeEntrySelect) {
    // Show or hide the walk-time field as soon as a link is picked, not only
    // after a save — an inert seconds box reads as broken.
    el.floorNodeEntrySelect.addEventListener('change', () =>
      refreshFloorEntryFields(el.floorNodeEntrySelect.value));
  }
  if (el.floorDeleteNodeBtn) {
    el.floorDeleteNodeBtn.addEventListener('click', deleteFloorNode);
  }

  // Floor node click — select or connect
  if (el.floorNodeOverlay) {
    el.floorNodeOverlay.addEventListener('click', evt => {
      const g = evt.target.closest('[data-floor-node-id]');
      if (!g) return;
      // While reshaping a path, clicks belong to the bend editor, not selection.
      if (mode === 'floor-edit-path') return;
      const id = g.dataset.floorNodeId;
      if (mode === 'floor-connection') {
        handleFloorConnectionTarget(id);
      } else {
        loadFloorNodeEditor(id);
        renderFloorNodeLayer();
      }
    });
  }

  // Phase A-coord: floor connection pill click → open edge cost editor
  if (el.floorConnectionList) {
    el.floorConnectionList.addEventListener('click', evt => {
      const pill = evt.target.closest('[data-floor-edge-target]');
      if (pill) openFloorEdgeCostEditor(pill.dataset.floorEdgeTarget);
    });
  }

  // Floor Plan Editor opener — the Admin-view way into the floor overlay
  if (el.floorEditBuildingSelect) {
    el.floorEditBuildingSelect.addEventListener('change', renderFloorEditorFloorOptions);
  }
  if (el.openFloorEditorBtn) {
    el.openFloorEditorBtn.addEventListener('click', () => {
      const building = el.floorEditBuildingSelect?.value || '';
      const floor    = el.floorEditFloorSelect?.value    || '';
      if (!building) { showToast('Map a building to its plans in Floor Plan Mapping first'); return; }
      if (!floor)    { showToast(`"${building}" has no floors mapped yet`); return; }
      openFloorOverlay(building, floor);
    });
  }

  // Floor path shape editor
  if (el.floorEdgeSelect) {
    el.floorEdgeSelect.addEventListener('change', () => {
      selectedFloorEdgeKey = el.floorEdgeSelect.value || '';
      // Switching edges mid-edit should follow the new selection, not silently
      // keep pointing bends at the old one.
      renderFloorNodeLayer();
    });
  }
  if (el.floorEditPathBtn)   el.floorEditPathBtn.addEventListener('click', startFloorPathMode);
  if (el.floorUndoBendBtn)   el.floorUndoBendBtn.addEventListener('click', historyUndo);
  if (el.floorClearShapeBtn) el.floorClearShapeBtn.addEventListener('click', clearFloorShape);

  // Phase A-coord: edge cost save/reset buttons
  if (el.floorEdgeCostSaveBtn) {
    // The guards moved into setFloorEdgeCost so a press always says something —
    // filtering them out here is what made the button look dead.
    el.floorEdgeCostSaveBtn.addEventListener('click', () =>
      setFloorEdgeCost(el.floorEdgeCostEditor?.dataset.targetId, el.floorEdgeCostInput?.value));
  }
  if (el.floorEdgeCostResetBtn) {
    el.floorEdgeCostResetBtn.addEventListener('click', () => {
      resetFloorEdgeCost(el.floorEdgeCostEditor?.dataset.targetId);
      if (el.floorEdgeCostEditor) el.floorEdgeCostEditor.classList.add('hidden');
    });
  }
  if (el.allowFloorNodeMoveToggle) {
    el.allowFloorNodeMoveToggle.addEventListener('change', () =>
      showToast(el.allowFloorNodeMoveToggle.checked
        ? 'Drag reposition on — press and drag a node to move it'
        : 'Drag reposition off — a press on a node pans the plan'));
  }

  // Import / export
  el.importXlsxBtn.addEventListener('click',   importXlsx);
  el.exportXlsxBtn.addEventListener('click',   exportToXlsx);
  el.importXlsxInput.addEventListener('change', onImportXlsx);
  el.exportJsonBtn.addEventListener('click',   exportProjectJson);
  el.importJsonBtn.addEventListener('click',   importProjectJson);
  el.importJsonInput.addEventListener('change', onImportJson);
  el.resetLocalBtn.addEventListener('click',   resetLocalEdits);

  // Map pointer events
  el.mapArea.addEventListener('pointerdown', onMapPointerDown);
  window.addEventListener('pointermove',    onMapPointerMove);
  window.addEventListener('pointerup',      evt => onMapPointerUp(evt));
  // Gap 1: pointercancel fires when the browser interrupts a gesture (e.g. scroll takeover)
  // Must clean up pointer tracking to prevent stuck pinch state
  window.addEventListener('pointercancel', evt => {
    mapPointers.delete(evt.pointerId);
    floorPointers.delete(evt.pointerId);
    if (mapPointers.size   < 2) pinchStartDist      = 0;
    if (floorPointers.size < 2) floorPinchStartDist = 0;
    panning = null; floorPanning = null;
  });
  el.floorCanvas.addEventListener('pointerdown', onFloorPointerDown);
  // Markers live in the overlay, which floorCanvas never sees events from.
  if (el.floorNodeOverlay) {
    el.floorNodeOverlay.addEventListener('pointerdown', onFloorOverlayPointerDown);
  }

  // Map wheel zoom
  el.mapArea.addEventListener('wheel', evt => {
    if (el.floorOverlay.classList.contains('open')) return;
    evt.preventDefault();
    beginZoomSession();
    const rect = el.mapArea.getBoundingClientRect();
    animateZoomStep(() =>
      zoomAt(evt.deltaY < 0 ? 1.13 : 0.88, evt.clientX - rect.left, evt.clientY - rect.top)
    );
  }, { passive: false });

  // Floor overlay wheel zoom
  el.floorOverlay.addEventListener('wheel', evt => {
    if (!el.floorOverlay.classList.contains('open')) return;
    evt.preventDefault();
    evt.stopPropagation();
    if (!evt.target.closest('.floor-canvas')) return;
    const rect = el.floorCanvas.getBoundingClientRect();
    zoomFloor(evt.deltaY < 0 ? 1.08 : 0.92, evt.clientX - rect.left, evt.clientY - rect.top);
  }, { passive: false });

  // Hover / tooltip cleanup
  el.mapArea.addEventListener('pointerleave', () => {
    cancelHoverReveal(true);
    hideTooltip();
  });

  // UX-03 FIX: track last click position so dblclick can detect drag/zoom gestures
  let _lastClickPos = null;
  el.mapArea.addEventListener('click', evt => {
    _lastClickPos = { x: evt.clientX, y: evt.clientY };
  });
  el.mapArea.addEventListener('dblclick', evt => {
    const nodeId = eventTargetNode(evt);
    if (!nodeId || !Object.keys(FLOOR_SVGS[nodeId] || {}).length) return;
    const dist = _lastClickPos
      ? Math.hypot(evt.clientX - _lastClickPos.x, evt.clientY - _lastClickPos.y)
      : 0;
    if (dist <= 4) openFloorOverlay(nodeId);
  });

  // UI-04 FIX: map click dismisses visible popup (capture fires before node-select)
  el.mapArea.addEventListener('click', () => {
    if (el.popup.classList.contains('show')) hidePopup();
  }, { capture: true });

  // Zoom buttons
  el.zoomInBtn.addEventListener('click', () => {
    beginZoomSession();
    const rect = el.mapArea.getBoundingClientRect();
    animateZoomStep(() => zoomAt(1.2, rect.width / 2, rect.height / 2));
  });
  el.zoomOutBtn.addEventListener('click', () => {
    beginZoomSession();
    const rect = el.mapArea.getBoundingClientRect();
    animateZoomStep(() => zoomAt(0.82, rect.width / 2, rect.height / 2));
  });
  el.fitBtn.addEventListener('click', () => animateZoomStep(fitMap));

  // POT-05 FIX: debounced resize — prevents fitMap firing 30-60× per second
  let _resizeDebounceTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(_resizeDebounceTimer);
    _resizeDebounceTimer = setTimeout(fitMap, 80);
  });

  // Universal undo / redo buttons
  if (el.undoBtn) el.undoBtn.addEventListener('click', historyUndo);
  if (el.redoBtn) el.redoBtn.addEventListener('click', historyRedo);

  // Ctrl+Z / Ctrl+Shift+Z — universal keyboard undo/redo
  document.addEventListener('keydown', evt => {
    if (!evt.ctrlKey && !evt.metaKey) return;
    if (evt.key === 'z' || evt.key === 'Z') {
      // Don't fire inside text inputs
      if (['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)) return;
      evt.preventDefault();
      if (evt.shiftKey) historyRedo();
      else historyUndo();
    }
  });

  // UX-02 FIX: Escape cancels active mode
  document.addEventListener('keydown', evt => {
    if (evt.key !== 'Escape') return;
    if (el.popup.classList.contains('show')) { hidePopup(); return; }
    if (isRouteChangeMode())         { cancelRouteChange(); return; }
    if (mode === 'connection')        { setMode('idle'); showToast('Connection editing stopped'); return; }
    if (mode === 'edit-path')         { setMode('idle'); showToast('Path editing stopped'); return; }
    // Floor modes clear the overlay's own badge as well as the mode.
    if (mode === 'floor-edit-path' || mode === 'floor-connection' || mode === 'floor-add-node') {
      setMode('idle');
      if (el.floorModeBadge) el.floorModeBadge.style.display = 'none';
      renderFloorNodeLayer();
      showToast('Floor editing stopped');
      return;
    }
    if (mode === 'add-node' || mode === 'place-selected') setMode('idle');
  });

  // UX-06 FIX: ArrowLeft/ArrowRight cycles floors in the overlay (RE-map style)
  document.addEventListener('keydown', evt => {
    if (!el.floorOverlay.classList.contains('open')) return;
    if (evt.key !== 'ArrowLeft' && evt.key !== 'ArrowRight') return;
    // Registry order, not alphabetical — arrows should walk the tabs as shown
    const keys = floorKeysInOrder(floorOverlayBuilding);
    if (keys.length < 2) return;
    const idx     = keys.indexOf(floorOverlayFloor);
    const nextIdx = evt.key === 'ArrowRight'
      ? Math.min(idx + 1, keys.length - 1)
      : Math.max(idx - 1, 0);
    // renderFloorTabs, not renderFloorSvg — the latter draws the plan but
    // leaves the tab strip highlighting the floor we just left.
    if (nextIdx !== idx) { evt.preventDefault(); renderFloorTabs(floorOverlayBuilding, keys[nextIdx]); }
  });

  // Intermediate node visibility toggle
  if (el.showIntermediateToggle) {
    el.showIntermediateToggle.addEventListener('change', () => {
      document.body.classList.toggle('hide-intermediate', !el.showIntermediateToggle.checked);
    });
  }

  // View tabs
  document.querySelectorAll('.area-tab').forEach(btn => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 5 — Initialisation sequence
// Runs once at page load. Order is critical.
// ══════════════════════════════════════════════════════════════════════════════

loadState();
applyUiScale(uiScale, { persist: false, refit: false });
wireEvents();
// Puts the Node Types form in Add mode with valid defaults. Must follow
// loadState() — the form reads the registry it seeds.
loadNodeTypeForm('');
renderAll();
fitMap();
loadCampusMapSvg();

// Option B: check for saved resume state after init
// Must run after loadState (so nodeMap/floorNodeMap are populated) and
// after renderAll (so the banner element is visible in the DOM).
(function checkResumeState() {
  const state = loadResumeState();
  if (state) showResumeBanner(state);
})();

// FIX 9: apply initial tab filter
(function applyInitialTab() {
  const activeTab = document.querySelector('.area-tab.active');
  if (activeTab) setView(activeTab.dataset.view);
})();
