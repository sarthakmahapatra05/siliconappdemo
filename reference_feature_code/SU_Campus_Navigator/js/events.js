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


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 2 — Map pointer handlers
// ══════════════════════════════════════════════════════════════════════════════

function onMapPointerDown(evt) {
  if (el.floorOverlay.classList.contains('open')) return;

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
  draggingNode = null;
  draggingBend = null;
  panning      = null;
  if (shouldSaveBend || shouldSaveNode) saveAll();
  clearTimeout(zoomIdleTimer);
  el.mapArea.classList.remove('panning');
  if (shouldSaveBend) renderMap();
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 3 — Floor overlay pointer handler
// ══════════════════════════════════════════════════════════════════════════════

function onFloorPointerDown(evt) {
  if (!el.floorOverlay.classList.contains('open')) return;
  if (evt.button !== 0) return;
  if (evt.target.closest('button, [data-floor-tab], [data-floor-delete]')) return;

  // Gap 1: track pointer for floor pinch-to-zoom
  floorPointers.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
  if (floorPointers.size === 2) {
    floorPanning = null;
    floorDraggingNode = null;
    const pts = Array.from(floorPointers.values());
    floorPinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    evt.preventDefault();
    return;
  }

  // Phase A-coord Decision 8: floor node drag — intercept before pan
  if (currentView === 'admin' && mode !== 'floor-add-node' && mode !== 'floor-connection') {
    const g = evt.target.closest('[data-floor-node-id]');
    if (g && startFloorNodeDrag(g.dataset.floorNodeId, evt)) return;
  }

  // In floor-add-node mode, place a node at the clicked SVG coordinate
  if (mode === 'floor-add-node') {
    const rect = el.floorCanvas.getBoundingClientRect();
    const pt   = {
      x: (evt.clientX - rect.left - floorPanX) / floorZoom,
      y: (evt.clientY - rect.top  - floorPanY) / floorZoom
    };
    addFloorNodeAt(pt);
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
  el.floorCanvas.setPointerCapture?.(evt.pointerId);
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

  // D1 + D3: floor node → Phase C enter fullscreen, then focus node
  if (floorNodeMap[id]) {
    const fn = floorNodeMap[id];
    if (currentView === 'graph' && fn && FLOOR_SVGS[fn.building]) {
      if (!fullscreenFloor) {
        enterFloorFullscreen(fn.building, fn.floor);
      } else if (floorOverlayFloor !== fn.floor) {
        // D3: already fullscreen but different floor — switch tab
        renderFloorSvg(fn.building, fn.floor);
      }
    }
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
  if (el.adminNodeSearch) {
    el.adminNodeSearch.addEventListener('input', filterAdminNodeSelect);
  }
  // POT-01: toggle floor-transition fields + Structure Groups: refresh building link
  if (el.adminNodeType) {
    el.adminNodeType.addEventListener('change', () => {
      const n        = nodeMap[selectedNodeId];
      const fakeNode = {
        type:           el.adminNodeType.value,
        parent_building: el.adminParentBuilding?.value || '',
        ...(n || {})
      };
      refreshFloorTransitionFields(fakeNode);
    });
  }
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

  // Floor SVG panel
  el.floorBuildingSelect.addEventListener('change', () => {
    renderFloorAssetList();
    updateFloorPermissionBtn(el.floorBuildingSelect.value);
  });
  el.uploadFloorBtn.addEventListener('click',  uploadFloorSvg);
  el.floorFileInput.addEventListener('change', evt => {
    onFloorFile(evt).then(() => {
      // Structure Groups: refresh building link dropdown when a new floor SVG is uploaded
      if (selectedNodeId && nodeMap[selectedNodeId]) {
        refreshFloorTransitionFields(nodeMap[selectedNodeId]);
      }
    });
  });
  el.openFloorBtn.addEventListener('click', () =>
    openFloorOverlay(el.floorBuildingSelect.value)
  );
  // Phase B: permission toggle button
  if (el.floorPermissionBtn) {
    el.floorPermissionBtn.addEventListener('click', toggleFloorPermission);
  }
  el.floorAssetList.addEventListener('click', evt => {
    const openBtn = evt.target.closest('[data-floor-open]');
    if (openBtn) openFloorOverlay(el.floorBuildingSelect.value, openBtn.dataset.floorOpen);
    const delBtn = evt.target.closest('[data-floor-delete]');
    if (delBtn) deleteFloorSvg(el.floorBuildingSelect.value, delBtn.dataset.floorDelete);
  });
  el.floorTabs.addEventListener('click', evt => {
    const tab = evt.target.closest('[data-floor-tab]');
    if (tab) return renderFloorTabs(
      floorOverlayBuilding || el.floorBuildingSelect.value, tab.dataset.floorTab
    );
    const del = evt.target.closest('[data-floor-delete]');
    if (del) deleteFloorSvg(
      floorOverlayBuilding || el.floorBuildingSelect.value, del.dataset.floorDelete
    );
  });
  el.closeFloorBtn.addEventListener('click', () => {
    if (fullscreenFloor) {
      // In fullscreen mode, close button exits fullscreen and closes overlay
      exitFloorFullscreen(false);
    } else {
      el.floorOverlay.classList.remove('open');
    }
    if (mode === 'floor-add-node' || mode === 'floor-connection') setMode('idle');
    if (el.floorModeBadge) el.floorModeBadge.style.display = 'none';
    updateFloorIndicatorBadge();
  });

  // Phase C: back button — exits fullscreen, returns to campus map
  if (el.floorBackBtn) {
    el.floorBackBtn.addEventListener('click', () => {
      exitFloorFullscreen(false);
    });
  }

  // Phase D: clicking floor indicator badge re-opens overlay for current building/floor
  if (el.floorIndicatorBadge) {
    el.floorIndicatorBadge.addEventListener('click', () => {
      if (floorOverlayBuilding) openFloorOverlay(floorOverlayBuilding, floorOverlayFloor);
    });
  }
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
  if (el.floorDeleteNodeBtn) {
    el.floorDeleteNodeBtn.addEventListener('click', deleteFloorNode);
  }

  // Floor node click — select or connect
  if (el.floorNodeOverlay) {
    el.floorNodeOverlay.addEventListener('click', evt => {
      const g = evt.target.closest('[data-floor-node-id]');
      if (!g) return;
      const id = g.dataset.floorNodeId;
      if (mode === 'floor-connection') {
        toggleFloorConnection(id);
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

  // Phase A-coord: edge cost save/reset buttons
  if (el.floorEdgeCostSaveBtn) {
    el.floorEdgeCostSaveBtn.addEventListener('click', () => {
      const targetId = el.floorEdgeCostEditor?.dataset.targetId;
      const seconds  = Number(el.floorEdgeCostInput?.value);
      if (targetId && Number.isFinite(seconds)) setFloorEdgeCost(targetId, seconds);
    });
  }
  if (el.floorEdgeCostResetBtn) {
    el.floorEdgeCostResetBtn.addEventListener('click', () => {
      const targetId = el.floorEdgeCostEditor?.dataset.targetId;
      if (targetId) resetFloorEdgeCost(targetId);
      if (el.floorEdgeCostEditor) el.floorEdgeCostEditor.classList.add('hidden');
    });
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

  // Map wheel zoom
  el.mapArea.addEventListener('wheel', evt => {
    if (el.floorOverlay.classList.contains('open')) return;
    evt.preventDefault();
    beginZoomSession();
    const rect = el.mapArea.getBoundingClientRect();
    zoomAt(evt.deltaY < 0 ? 1.13 : 0.88, evt.clientX - rect.left, evt.clientY - rect.top);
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
    zoomAt(1.2, rect.width / 2, rect.height / 2);
  });
  el.zoomOutBtn.addEventListener('click', () => {
    beginZoomSession();
    const rect = el.mapArea.getBoundingClientRect();
    zoomAt(0.82, rect.width / 2, rect.height / 2);
  });
  el.fitBtn.addEventListener('click', fitMap);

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
    if (mode === 'add-node' || mode === 'place-selected') setMode('idle');
  });

  // UX-06 FIX: ArrowLeft/ArrowRight cycles floors in the overlay (RE-map style)
  document.addEventListener('keydown', evt => {
    if (!el.floorOverlay.classList.contains('open')) return;
    if (evt.key !== 'ArrowLeft' && evt.key !== 'ArrowRight') return;
    const keys = Object.keys(FLOOR_SVGS[floorOverlayBuilding] || {}).sort();
    if (keys.length < 2) return;
    const idx     = keys.indexOf(floorOverlayFloor);
    const nextIdx = evt.key === 'ArrowRight'
      ? Math.min(idx + 1, keys.length - 1)
      : Math.max(idx - 1, 0);
    if (nextIdx !== idx) { evt.preventDefault(); renderFloorSvg(floorOverlayBuilding, keys[nextIdx]); }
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
renderAll();
fitMap();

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
