// ─────────────────────────────────────────────────────────────────────────────
// route.js — Route calculation, optimizer, lock/change/finalize
//
// Dependencies : data.js, engine.js, state.js, render.js, admin.js
// Consumed by  : events.js
//
// RULES FOR THIS FILE:
//   • Owns activeRoute, routeResolved, routeChangeDraft, LOCKED_ROUTE_CONSTRAINTS
//   • Calls saveAll() after committing changes
//   • Calls renderAll() / renderRouteResult() for display updates
//   • No direct DOM manipulation except via render.js helpers
// ─────────────────────────────────────────────────────────────────────────────


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 1 — Route calculation
// ══════════════════════════════════════════════════════════════════════════════

function findRoute(announce = true) {
  if (routeChangeDraft) cancelRouteChange({ silent: true });
  const fromValue = el.fromSelect.value;
  const toValue   = el.toSelect.value;
  if (!fromValue || !toValue) {
    if (announce) showToast('Select start and destination');
    return;
  }
  if (fromValue === toValue) {
    showPopup('Same Source and Destination', 'Choose two different locations to calculate a route.');
    return;
  }
  const resolved = resolveEndpoints(fromValue, toValue, el.accessibleOnly.checked);
  if (!resolved) {
    showRouteEmpty('No path found between those endpoints', true);
    return;
  }
  activeRoute   = resolved.result;
  routeResolved = resolved;
  renderRouteResult(resolved);
  renderMap();
  updateRouteFinalizerPanel();
  // Option B: persist route for resume on next session
  saveResumeState();
}

function resolveEndpoints(fromValue, toValue, accessibleOnly) {
  // Phase B: endpoints may be campus nodes or floor nodes
  const fromNode = nodeMap[fromValue] || floorNodeMap[fromValue];
  const toNode   = nodeMap[toValue]   || floorNodeMap[toValue];
  if (!hasPosition(fromNode) || !hasPosition(toNode)) return null;
  if (accessibleOnly && (
    fromNode?.is_accessible === false ||
    toNode?.is_accessible   === false
  )) return null;
  const result = dijkstra(fromValue, toValue, { accessibleOnly });
  return result
    ? { from: fromValue, to: toValue, result, fromValue, toValue, accessibleOnly }
    : null;
}

function isRouteChangeMode() {
  return mode === 'route-change-start' || mode === 'route-change-build';
}

function canFinalizeCurrentRoute() {
  return currentView === 'admin' && Boolean(routeResolved && activeRoute?.path?.length > 1);
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 2 — Path scoring helpers
// ══════════════════════════════════════════════════════════════════════════════

function weightedPathScore(path) {
  if (!pathHasValidEdges(path)) return Infinity;
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const a    = nodeMap[path[i - 1]];
    const b    = nodeMap[path[i]];
    const cost = routeCost(a, b);
    if (!Number.isFinite(cost)) return Infinity;
    total += cost;
  }
  return total;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 3 — Route tuner state management
// ══════════════════════════════════════════════════════════════════════════════

function routeTuneState(desiredPath, from, to, accessibleOnly) {
  buildUnifiedGraph();
  const resolved        = resolveEndpoints(from, to, accessibleOnly);
  const desiredScore    = weightedPathScore(desiredPath);
  const selectedMatches = Boolean(resolved && pathsEqual(resolved.result.path, desiredPath));
  const competitor      = resolved?.result;
  const competitorScore = competitor?.score ?? Infinity;
  return {
    resolved,
    desiredScore,
    competitorScore,
    gap:         desiredScore - competitorScore,
    matched:     selectedMatches,
    sharedEdges: competitor ? sharedRouteEdgeCount(desiredPath, competitor.path) : 0
  };
}

function snapshotFinalizerState() {
  return {
    edgePrefs:   JSON.parse(JSON.stringify(EDGE_PREFERENCES         || {})),
    constraints: JSON.parse(JSON.stringify(LOCKED_ROUTE_CONSTRAINTS || []))
  };
}

function restoreFinalizerState(snapshot) {
  EDGE_PREFERENCES         = JSON.parse(JSON.stringify(snapshot.edgePrefs   || {}));
  LOCKED_ROUTE_CONSTRAINTS = JSON.parse(JSON.stringify(snapshot.constraints || []));
  normalizeEdgePreferences();
  normalizeLockedRouteConstraints();
  buildUnifiedGraph();
}

function lockedRouteStates() {
  return LOCKED_ROUTE_CONSTRAINTS.map(item => ({
    constraint: item,
    state: routeTuneState(item.path, item.from, item.to, item.accessibleOnly)
  }));
}

function lockedRouteScore(states = lockedRouteStates()) {
  const satisfied = states.filter(item => item.state.matched).length;
  const totalGap  = states.reduce((sum, item) => {
    const gap = Number(item.state.gap);
    return sum + (Number.isFinite(gap) ? Math.max(0, gap) : 999999);
  }, 0);
  const shared = states.reduce((sum, item) => sum + item.state.sharedEdges, 0);
  return satisfied * 1000000 - totalGap * 1000 + shared;
}

function allLockedRoutesSatisfied(states = lockedRouteStates()) {
  return states.length > 0 && states.every(item => item.state.matched);
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 4 — Edge tune candidates
// ══════════════════════════════════════════════════════════════════════════════

function canTuneEdge(key, direction) {
  const pref = edgePreferenceValue(key);
  if (direction > 0) return pref < EDGE_PREFERENCE_MAX - ROUTE_SCORE_EPSILON;
  return pref > edgePreferenceFloor(key) + ROUTE_SCORE_EPSILON;
}

function makeEdgeTuneCandidate(key, direction, role) {
  if (!canTuneEdge(key, direction)) return null;
  const pref     = edgePreferenceValue(key);
  const limit    = direction > 0 ? EDGE_PREFERENCE_MAX : edgePreferenceFloor(key);
  const baseStep = direction > 0 ? EDGE_PREFERENCE_STEP : EDGE_ALTERNATE_STEP;
  const delta    = Math.min(baseStep, Math.abs(limit - pref));
  if (delta <= ROUTE_SCORE_EPSILON) return null;
  return { key, direction, delta, role };
}

function buildConstraintTuneCandidates(constraint, state) {
  const desiredEdges = new Set(pathEdgeKeys(constraint.path));
  const activeEdges  = new Set(pathEdgeKeys(state.resolved?.result?.path || []));
  const candidates   = [];
  desiredEdges.forEach(key => {
    const candidate = makeEdgeTuneCandidate(key, 1, 'preferred');
    if (candidate) candidates.push(candidate);
  });
  activeEdges.forEach(key => {
    if (desiredEdges.has(key)) return;
    const candidate = makeEdgeTuneCandidate(key, -1, 'alternate');
    if (candidate) candidates.push(candidate);
  });
  return candidates;
}

function applyEdgeTuneCandidate(candidate) {
  const before = edgePreferenceValue(candidate.key);
  return setEdgePreference(candidate.key, before + candidate.delta * candidate.direction);
}

function evaluateEdgeTuneCandidate(candidate, baselineScore) {
  const before = edgePreferenceValue(candidate.key);
  applyEdgeTuneCandidate(candidate);
  // lockedRouteStates() → routeTuneState() calls buildUnifiedGraph() internally,
  // syncing the graph with the applied candidate preference.
  const states = lockedRouteStates();
  const score  = lockedRouteScore(states);
  // Revert
  setEdgePreference(candidate.key, before);
  // LOGIC-01 FIX: only re-weight this one edge after revert — not full buildUnifiedGraph()
  rebuildEdge(candidate.key);
  return { ...candidate, states, score, gain: score - baselineScore };
}

function chooseEdgeTuneCandidate(candidates, baselineScore) {
  let best = null;
  candidates.forEach(candidate => {
    const evaluated = evaluateEdgeTuneCandidate(candidate, baselineScore);
    if (!evaluated) return;
    if (!best || evaluated.score > best.score) best = evaluated;
  });
  if (!best) return null;
  return best.gain > ROUTE_SCORE_EPSILON || allLockedRoutesSatisfied(best.states) ? best : null;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 5 — Optimizer
// ══════════════════════════════════════════════════════════════════════════════

function optimizeLockedRouteConstraints() {
  const report = {
    matched:     false,
    adjusted:    0,
    steps:       0,
    reverted:    false,
    timedOut:    false,
    constraints: LOCKED_ROUTE_CONSTRAINTS.length
  };
  if (!LOCKED_ROUTE_CONSTRAINTS.length) return report;

  // POT-03 FIX: wall-clock deadline prevents UI freeze as node count grows
  const deadline = Date.now() + ROUTE_TUNE_TIME_BUDGET_MS;

  for (let i = 0; i < ROUTE_TUNE_MAX_STEPS; i++) {
    if (Date.now() > deadline) { report.timedOut = true; break; }

    const states = lockedRouteStates();
    if (allLockedRoutesSatisfied(states)) { report.matched = true; break; }

    const baselineScore    = lockedRouteScore(states);
    const candidatesByKey  = new Map();
    states
      .filter(item => !item.state.matched)
      .forEach(item => {
        buildConstraintTuneCandidates(item.constraint, item.state).forEach(candidate => {
          candidatesByKey.set(`${candidate.key}|${candidate.direction}`, candidate);
        });
      });

    const selected = chooseEdgeTuneCandidate(Array.from(candidatesByKey.values()), baselineScore);
    if (!selected) break;
    if (applyEdgeTuneCandidate(selected)) report.adjusted++;
    report.steps++;
  }

  report.matched = allLockedRoutesSatisfied();
  if (report.matched) syncEdgePreferenceFloorsFromConstraints(true);
  return report;
}

function tunePreferencesForRoute(desiredPath, options = {}) {
  if (!pathHasValidEdges(desiredPath)) {
    return {
      matched: false, adjusted: 0, steps: 0, reverted: true,
      constraints: LOCKED_ROUTE_CONSTRAINTS.length
    };
  }
  const snapshot = snapshotFinalizerState();
  upsertLockedRouteConstraint(
    options.from || desiredPath[0],
    options.to   || desiredPath[desiredPath.length - 1],
    options.accessibleOnly === true,
    desiredPath
  );
  syncEdgePreferenceFloorsFromConstraints(false);
  const report = optimizeLockedRouteConstraints();
  if (!report.matched) {
    restoreFinalizerState(snapshot);
    report.reverted = true;
  }
  return report;
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 6 — Lock current route
// ══════════════════════════════════════════════════════════════════════════════

function lockCurrentRoute() {
  if (!canFinalizeCurrentRoute()) { showToast('Calculate a route in Admin first'); return; }
  const path   = activeRoute.path.slice();
  const report = tunePreferencesForRoute(path, {
    from:          routeResolved.from,
    to:            routeResolved.to,
    accessibleOnly: routeResolved.accessibleOnly === true,
    previousPath:  path,
    lock:          true
  });
  saveAll();
  const resolved = resolveEndpoints(
    routeResolved.from, routeResolved.to, routeResolved.accessibleOnly === true
  );
  if (resolved) { activeRoute = resolved.result; routeResolved = resolved; }
  renderAll();
  if (routeResolved) renderRouteResult(routeResolved);
  showPopup(
    report.matched  ? 'Route Locked'
    : report.timedOut ? 'Optimizer Timed Out'
    : 'Route Lock Failed',
    report.matched
      ? `${report.constraints} constraint(s), ${report.adjusted} edge change(s)`
      : report.timedOut
        ? `Optimizer exceeded ${ROUTE_TUNE_TIME_BUDGET_MS}ms after ${report.steps} steps. ` +
          `Try with fewer locked routes.`
        : 'Could not satisfy all locked route constraints'
  );
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 7 — Route change mode
// ══════════════════════════════════════════════════════════════════════════════

function startRouteChangeMode() {
  if (!canFinalizeCurrentRoute()) { showToast('Calculate a route in Admin first'); return; }
  // LOGIC-03: previewPath and basePath MUST be independent copies of activeRoute.path.
  // handleRouteChangeNodeClick mutates previewPath via .concat() reassignment;
  // if it were a reference, activeRoute.path would silently corrupt.
  // The .slice() calls here are load-bearing — do not remove them.
  routeChangeDraft = {
    base: {
      from:          routeResolved.from,
      to:            routeResolved.to,
      accessibleOnly: routeResolved.accessibleOnly === true
    },
    basePath:    activeRoute.path.slice(),   // independent copy — must stay .slice()
    pivot:       '',
    manualPath:  [],
    previewPath: activeRoute.path.slice()    // independent copy — must stay .slice()
  };
  setMode('route-change-start');
  updateRouteFinalizerPanel();
  showToast('Click the route node where the change starts');
}

function cancelRouteChange(options = {}) {
  const wasChanging = isRouteChangeMode();
  routeChangeDraft  = null;
  if (wasChanging) setMode('idle');
  else renderMap();
  updateRouteFinalizerPanel();
  if (!options.silent) showToast('Route change cancelled');
}

function handleRouteChangeNodeClick(nodeId) {
  if (!routeChangeDraft || !nodeMap[nodeId]) return false;
  const basePath    = routeChangeDraft.basePath;
  const destination = routeChangeDraft.base.to;

  if (!routeChangeDraft.pivot) {
    if (!basePath.includes(nodeId)) {
      showToast('Choose a node from the current route');
      return true;
    }
    if (nodeId === destination) {
      showToast('Choose a node before the destination');
      return true;
    }
    const pivotIndex = basePath.indexOf(nodeId);
    routeChangeDraft.pivot       = nodeId;
    routeChangeDraft.manualPath  = [nodeId];
    routeChangeDraft.previewPath = basePath.slice(0, pivotIndex + 1);
    selectedNodeId = nodeId;
    loadAdminNode(nodeId);
    setMode('route-change-build');
    if (routeResolved) renderRouteResult(routeResolved);
    updateRouteFinalizerPanel();
    showToast(`Pivot set. Click connected nodes toward ${destination}`);
    return true;
  }

  const last = routeChangeDraft.manualPath[routeChangeDraft.manualPath.length - 1];
  if (nodeId === last) return true;
  if (!hasEdge(last, nodeId)) {
    showToast(`No direct connection from ${last} to ${nodeId}`);
    return true;
  }
  if (routeChangeDraft.manualPath.includes(nodeId)) {
    showToast('That route segment already includes this node');
    return true;
  }

  routeChangeDraft.manualPath.push(nodeId);
  const pivotIndex = basePath.indexOf(routeChangeDraft.pivot);
  routeChangeDraft.previewPath = basePath
    .slice(0, pivotIndex + 1)
    .concat(routeChangeDraft.manualPath.slice(1));
  selectedNodeId = nodeId;
  loadAdminNode(nodeId);
  if (routeResolved) renderRouteResult(routeResolved);
  updateRouteFinalizerPanel();

  if (nodeId === destination) {
    finalizeRouteChange();
  } else {
    renderMap();
    showToast(`Added ${nodeId}. Continue to ${destination}`);
  }
  return true;
}

function undoRouteChangeStep() {
  if (!routeChangeDraft || !routeChangeDraft.pivot) {
    showToast('No route change step to undo');
    return;
  }
  const basePath   = routeChangeDraft.basePath;
  const pivotIndex = basePath.indexOf(routeChangeDraft.pivot);

  if (routeChangeDraft.manualPath.length > 1) {
    const removed = routeChangeDraft.manualPath.pop();
    routeChangeDraft.previewPath = basePath
      .slice(0, pivotIndex + 1)
      .concat(routeChangeDraft.manualPath.slice(1));
    selectedNodeId = routeChangeDraft.manualPath[routeChangeDraft.manualPath.length - 1];
    loadAdminNode(selectedNodeId);
    if (routeResolved) renderRouteResult(routeResolved);
    updateRouteFinalizerPanel();
    renderMap();
    showToast(`Removed ${removed}`);
    return;
  }

  const oldPivot = routeChangeDraft.pivot;
  routeChangeDraft.pivot       = '';
  routeChangeDraft.manualPath  = [];
  routeChangeDraft.previewPath = basePath.slice();
  setMode('route-change-start');
  if (routeResolved) renderRouteResult(routeResolved);
  updateRouteFinalizerPanel();
  showToast(`Pivot ${oldPivot} cleared`);
}

function finalizeRouteChange() {
  if (!routeChangeDraft) return;
  // LOGIC-03: defensive .slice() — previewPath is already independent but we copy
  // again before passing into tunePreferencesForRoute so the optimizer loop cannot
  // mutate the draft's path reference mid-run.
  const desiredPath  = routeChangeDraft.previewPath.slice();
  const base         = routeChangeDraft.base;
  const previousPath = routeChangeDraft.basePath.slice();

  if (desiredPath[desiredPath.length - 1] !== base.to) {
    showToast(`Finish by clicking ${base.to}`);
    return;
  }
  if (!pathHasValidEdges(desiredPath)) {
    showToast('Changed route has a missing connection');
    return;
  }

  routeChangeDraft = null;
  setMode('idle');
  const report = tunePreferencesForRoute(desiredPath, {
    from:          base.from,
    to:            base.to,
    accessibleOnly: base.accessibleOnly,
    previousPath,
    lock:          true
  });
  saveAll();
  const resolved = resolveEndpoints(base.from, base.to, base.accessibleOnly);
  if (resolved) { activeRoute = resolved.result; routeResolved = resolved; }
  renderAll();
  if (routeResolved) renderRouteResult(routeResolved);
  showPopup(
    report.matched  ? 'Route Changed'
    : report.timedOut ? 'Optimizer Timed Out'
    : 'Route Change Failed',
    report.matched
      ? `${report.constraints} constraint(s), ${report.adjusted} edge change(s)`
      : report.timedOut
        ? `Optimizer exceeded ${ROUTE_TUNE_TIME_BUDGET_MS}ms budget after ${report.steps} steps. ` +
          `Try with fewer locked routes.`
        : 'Could not satisfy all locked route constraints'
  );
}
