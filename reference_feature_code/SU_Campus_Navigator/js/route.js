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
  // A tour from the previous route must not keep advancing into this one;
  // renderRouteResult() starts a fresh one if this route has floor legs.
  stopRouteFloorTour();
  if (routeChangeDraft) cancelRouteChange({ silent: true });
  const fromValue = el.fromSelect.value;
  const toValue   = el.toSelect.value;
  if (!fromValue || !toValue) {
    if (announce) {
      const missing = !fromValue && !toValue ? 'a start and a destination'
                    : !fromValue             ? 'a start'
                    : 'a destination';
      // setFloorRouteNote as well as the toast: with a plan open the toast is
      // the only visible surface, and with the plan closed the note is.
      showToast(`Select ${missing}`);
      setFloorRouteNote(`Select ${missing} in the Route Planner.`);
    }
    return;
  }
  if (fromValue === toValue) {
    showPopup('Same Source and Destination', 'Choose two different locations to calculate a route.');
    setFloorRouteNote(
      `${endpointLabel(fromValue)} is both the start and the destination — pick two different places.`,
      'error'
    );
    return;
  }
  const resolved = resolveEndpoints(fromValue, toValue, el.accessibleOnly.checked);
  if (!resolved) {
    // One specific reason, not "no path found": the fix is different for an
    // unplaced node, an unlinked floor plan and a genuinely severed graph.
    const reason = diagnoseRouteFailure(fromValue, toValue, el.accessibleOnly.checked);
    showRouteEmpty(reason.message, true);
    showPopup(reason.title, reason.message, ROUTE_FAILURE_POPUP_MS);
    return;
  }
  activeRoute   = resolved.result;
  routeResolved = resolved;
  renderRouteResult(resolved);
  renderMap();
  // renderRouteResult() may have started the map tour, whose first leg framed
  // the campus stretch the person actually walks first. Re-framing the whole
  // route here would immediately undo that, so the tour keeps its own framing.
  if (!isRouteTourActive()) fitMapToRoute(resolved.result.path);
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


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 1b — Endpoint resolver diagnostics
//
// resolveEndpoints() answers "can this route be built", and nothing more. Every
// caller used to turn its null into the same sentence — "No path found between
// those endpoints" — for four unrelated causes with four different fixes: a node
// that was never placed, an accessibility filter excluding an endpoint, a floor
// plan with no link to the campus map, and a genuinely severed graph. The
// functions below name the cause and the fix, and are written to be safe to call
// from any view: they read the graph, never the DOM.
// ══════════════════════════════════════════════════════════════════════════════

// Human name for an endpoint id, whichever graph owns it. A floor node's id is
// the "Building / Floor / Label" composite, which reads badly in a sentence.
function endpointLabel(id) {
  const fn = floorNodeMap[id];
  if (fn) return `"${fn.label || fn.id}" (${fn.building} · ${fn.floor})`;
  return `"${id}"`;
}

// Every id reachable from start over the unified graph, ignoring cost. Used to
// tell "these two are in separate components" apart from "the accessibility
// filter cut the only path", which read identically before.
function reachableFrom(start, options = {}) {
  const accessibleOnly = options.accessibleOnly === true;
  const seen  = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const u = queue.shift();
    Object.entries(graph[u] || {}).forEach(([v, w]) => {
      if (seen.has(v) || !Number.isFinite(w)) return;
      const node = graphNode(v);
      if (!hasPosition(node)) return;
      if (accessibleOnly && node?.is_accessible === false) return;
      seen.add(v);
      queue.push(v);
    });
  }
  return seen;
}

// Why a single endpoint cannot take part in a route, or null if it can.
// Ordered cheapest-and-most-specific first: a node that does not exist makes
// every later test meaningless.
function describeEndpointProblem(id, role, accessibleOnly) {
  const node    = nodeMap[id] || floorNodeMap[id];
  const isFloor = Boolean(floorNodeMap[id]);
  const label   = endpointLabel(id);
  const which   = role === 'from' ? 'start' : 'destination';

  if (!node) {
    return {
      title: 'Location Not Found',
      message: `The ${which} ${label} is no longer on the map — it was renamed or deleted. ` +
               `Pick another location.`
    };
  }
  if (!hasPosition(node)) {
    return {
      title: 'Location Not Placed',
      message: isFloor
        ? `The ${which} ${label} has no position on its floor plan. ` +
          `Place it in Admin → Floor Plan Editor.`
        : `The ${which} ${label} has not been placed on the campus map yet. ` +
          `Place it in Admin → Node Editor, or drag it onto the map.`
    };
  }
  if (accessibleOnly && node.is_accessible === false) {
    return {
      title: 'Limited Access Endpoint',
      message: `The ${which} ${label} is marked limited access, so no step-free route can use it. ` +
               `Turn off "Accessible routes only" to route through it.`
    };
  }
  if (!Object.keys(graph[id] || {}).length) {
    return {
      title: 'Location Not Connected',
      message: isFloor
        ? `The ${which} ${label} has no connections yet. ` +
          `Wire it up in Admin → Floor Plan Editor → Edit Connections.`
        : `The ${which} ${label} has no connections yet. ` +
          `Add one in Admin → Connections.`
    };
  }
  return null;
}

// Does anything on the campus map sit in this id's component? A floor plan
// nobody has linked to a campus node is an island: every room on it routes to
// every other room and to nothing else, which is the single most common reason
// a cross-floor route fails right after a plan is drawn.
function componentHasCampusNode(id, reached = reachableFrom(id)) {
  for (const other of reached) {
    if (other !== id && nodeMap[other]) return true;
  }
  return false;
}

// The one sentence to show when resolveEndpoints() returns null.
// Always returns something — an unexplained failure is the thing being fixed.
function diagnoseRouteFailure(fromValue, toValue, accessibleOnly) {
  const fromProblem = describeEndpointProblem(fromValue, 'from', accessibleOnly);
  if (fromProblem) return fromProblem;
  const toProblem = describeEndpointProblem(toValue, 'to', accessibleOnly);
  if (toProblem) return toProblem;

  const fromLabel = endpointLabel(fromValue);
  const toLabel   = endpointLabel(toValue);

  // Both endpoints are sound, so the break is between them. Reachability
  // ignoring the accessibility filter separates "no step-free way" from
  // "no way at all" — the first has an answer the person can act on now.
  const openReach = reachableFrom(fromValue);
  if (accessibleOnly && openReach.has(toValue)) {
    return {
      title: 'No Step-Free Route',
      message: `A route from ${fromLabel} to ${toLabel} exists, but every version of it ` +
               `passes through a limited-access point. Turn off "Accessible routes only" to see it.`
    };
  }

  // Disconnected. If either side is a floor plan with no campus node in its
  // component, that missing link is the fix — say so instead of "no path".
  const strandedFloor = [
    { id: fromValue, label: fromLabel },
    { id: toValue,   label: toLabel   }
  ].find(end => floorNodeMap[end.id] && !componentHasCampusNode(end.id));

  if (strandedFloor) {
    const building = floorNodeMap[strandedFloor.id].building;
    return {
      title: 'Floor Plan Not Linked',
      message: `${building} is not joined to the campus map yet, so ${strandedFloor.label} ` +
               `can only be reached from inside that plan. Open Admin → Floor Plan Editor, ` +
               `select a floor node by an entrance and set its Campus link.`
    };
  }

  return {
    title: 'No Route Available',
    message: `${fromLabel} and ${toLabel} are in separate parts of the map — no chain of ` +
             `connections joins them. Add the missing connection in Admin.`
  };
}


// ══════════════════════════════════════════════════════════════════════════════
// SECTION 1c — Keeping a live route in step with the graph
// ══════════════════════════════════════════════════════════════════════════════

// Re-resolve the route currently on screen against the graph as it stands now.
//
// Floor node edits used to reach the routing graph (commitFloorChange calls
// buildUnifiedGraph) without ever reaching the Route Planner: the dropdowns kept
// listing deleted nodes and missing new ones, and a displayed route kept drawing
// a path whose nodes had moved or gone. This is the other half of that commit.
//
// Silent by design — it fires while an admin is drawing a floor, where a toast
// per placed node would be noise. A route that can no longer resolve is the
// exception: that gets said out loud, through the resolver's own diagnosis.
function refreshActiveRoute() {
  if (!routeResolved || !activeRoute) return false;
  const from           = routeResolved.from;
  const to             = routeResolved.to;
  const accessibleOnly = routeResolved.accessibleOnly === true;

  const resolved = resolveEndpoints(from, to, accessibleOnly);
  if (!resolved) {
    const reason = diagnoseRouteFailure(from, to, accessibleOnly);
    showRouteEmpty(`Route no longer available — ${reason.message}`, true);
    return false;
  }
  activeRoute   = resolved.result;
  routeResolved = resolved;
  renderRouteResult(resolved, { preserveProgress: true });
  renderMap();
  return true;
}

// A floor node rename gives it a new id, and the id is what the Route Planner
// stores. Carrying the selection across keeps a rename cosmetic; without it the
// endpoint silently empties on the next rebuild and the route breaks.
//
// Called before populateRouteSelects(), so the new id is injected as an option
// first — assigning a select a value it has no option for just blanks it.
function retargetRouteEndpoint(oldId, newId) {
  if (!oldId || !newId || oldId === newId) return;

  [el.fromSelect, el.toSelect].forEach(select => {
    if (!select || select.value !== oldId) return;
    if (![...select.options].some(o => o.value === newId)) {
      const opt = document.createElement('option');
      opt.value       = newId;
      opt.textContent = newId;
      select.appendChild(opt);
    }
    select.value = newId;
  });

  if (routeResolved) {
    if (routeResolved.from      === oldId) routeResolved.from      = newId;
    if (routeResolved.to        === oldId) routeResolved.to        = newId;
    if (routeResolved.fromValue === oldId) routeResolved.fromValue = newId;
    if (routeResolved.toValue   === oldId) routeResolved.toValue   = newId;
  }
  if (activeRoute?.path) {
    activeRoute.path = activeRoute.path.map(id => (id === oldId ? newId : id));
  }
  if (visitedSteps?.has(oldId)) {
    visitedSteps.delete(oldId);
    visitedSteps.add(newId);
  }
  if (activeStepId === oldId) activeStepId = newId;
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
  // preserveProgress: these are re-renders of a route already on screen during
  // an admin tuning pass, not a new route to present — the map tour must not
  // restart on every pivot click or lock.
  if (routeResolved) renderRouteResult(routeResolved, { preserveProgress: true });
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
    // A re-render of the draft, not a new route — see lockCurrentRoute.
    if (routeResolved) renderRouteResult(routeResolved, { preserveProgress: true });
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
  // A re-render of the draft, not a new route — see lockCurrentRoute.
  if (routeResolved) renderRouteResult(routeResolved, { preserveProgress: true });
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
    // A re-render of the draft, not a new route — see lockCurrentRoute.
    if (routeResolved) renderRouteResult(routeResolved, { preserveProgress: true });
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
  // A re-render of the draft, not a new route — see lockCurrentRoute.
  if (routeResolved) renderRouteResult(routeResolved, { preserveProgress: true });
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
  // A re-render of the committed route — see lockCurrentRoute.
  if (routeResolved) renderRouteResult(routeResolved, { preserveProgress: true });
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
