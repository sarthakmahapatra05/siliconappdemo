'use strict';

module.exports = function registerStudentRoutes(app, deps) {
  const {
    auth, role, authAny,
    noCache, sanitise,
    activeSessions, nonceStore,
    sseEmit, sseEmitToStudent,
    ensureDeviceCookie, deviceBindingKey,
    parseToken, getStmts, nowTs,
    genFallbackCode,
  } = deps;

  // ── D-007: Session feedback ──────────────────────────────────
  app.post('/api/sessions/:id/feedback', auth, role('student'), (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const sid   = req.params.id;
    const s     = stmts.getSessionById.get(sid);
    if (!s || s.status === 'closed') return res.status(409).json({ error: 'Session closed or not found' });

    const roll = req.user.roll;
    if (stmts.getFeedbackByRoll.get(sid, roll)) return res.json({ ok: true, existing: true });

    const { rating, comment } = req.body;
    const parsedRating = parseInt(rating, 10);
    if (!Number.isFinite(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      return res.status(400).json({ error: 'rating must be an integer between 1 and 5' });
    }
    stmts.addFeedback.run(sid, roll, parsedRating, comment ? sanitise(comment, 500) : null);
    res.json({ ok: true });
  });

  app.get('/api/sessions/:id/feedback/mine', auth, role('student'), (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const row   = stmts.getFeedbackByRoll.get(req.params.id, req.user.roll);
    res.json({ submitted: !!row, feedback: row || null });
  });

  // ── Disputes ─────────────────────────────────────────────────
  app.post('/api/sessions/:id/dispute', auth, role('student'), (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const s     = stmts.getSessionById.get(req.params.id);
    if (!s || s.status === 'closed') return res.status(409).json({ error: 'Session closed or not found' });

    const roll      = req.user.roll;
    const deviceKey = deviceBindingKey(req);

    if (stmts.isPresent.get(req.params.id, roll)) {
      return res.status(409).json({ error: 'already_present', message: 'You are already marked present.' });
    }

    const st = activeSessions.get(req.params.id);
    if (st?._deviceMap) {
      const bound = st._deviceMap.get(deviceKey);
      if (bound !== undefined && bound !== roll) {
        stmts.logScan.run(req.params.id, roll, 'dispute_blocked_device_conflict', 0, 0, deviceKey);
        return res.status(403).json({
          error: 'device_conflict',
          message: `This device was used to mark attendance for Roll #${bound}. Disputes cannot be raised from a shared device.`,
        });
      }
    }

    const studentReason = sanitise(req.body.reason || '', 500) || null;
    stmts.addDispute.run(req.params.id, roll, studentReason);
    sseEmit(req.params.id, 'dispute_raised', { roll, name: req.user.name, reason: studentReason });
    res.json({ ok: true });
  });

  // ── Fallback code request ────────────────────────────────────
  app.post('/api/sessions/:id/fallback/request', auth, role('student'), (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const sid   = req.params.id;
    const s     = stmts.getSessionById.get(sid);
    if (!s || s.status === 'closed') return res.status(409).json({ error: 'Session closed or not found' });

    const roll = req.user.roll;
    if (stmts.isPresent.get(sid, roll)) {
      return res.status(409).json({ error: 'already_present', message: 'You are already marked present.' });
    }

    const deviceKey = deviceBindingKey(req);
    const st        = activeSessions.get(sid);
    if (st?._deviceMap) {
      const bound = st._deviceMap.get(deviceKey);
      if (bound !== undefined && bound !== roll) {
        return res.status(403).json({ error: 'device_conflict', message: 'This device is already bound to another roll.' });
      }
    }

    const tsNow = nowTs();
    stmts.expireFallbackByRoll.run(sid, roll, tsNow);

    const failedRecent = stmts.countFailedScansRecent.get(sid, roll, tsNow - 600);
    if (Number(failedRecent?.cnt || 0) < 3) {
      return res.status(429).json({
        error: 'insufficient_failures',
        message: 'Fallback code is available after 3 or more scan failures.',
      });
    }

    const existing = stmts.getActiveFallbackByRoll.get(sid, roll, tsNow);
    if (existing) {
      return res.json({ ok: true, code: existing.code, expiresIn: Math.max(1, existing.expires_at - tsNow) });
    }

    const code      = genFallbackCode();
    const expiresAt = tsNow + 120;
    stmts.invalidatePendingFallbackByRoll.run(sid, roll, tsNow);
    stmts.addFallbackChallenge.run(sid, roll, code, expiresAt);
    sseEmit(sid, 'fallback_requested', { roll, name: req.user.name, code, expiresAt });
    return res.json({ ok: true, code, expiresIn: 120 });
  });

  // ── QR Scan ──────────────────────────────────────────────────
  app.post('/api/attendance/scan', auth, role('student'), async (req, res) => {
    noCache(res);
    const t0        = Date.now();
    const { token: tokenStr, sessionId } = req.body;
    if (!tokenStr) return res.status(400).json({ ok: false, reason: 'missing_token' });

    const deviceKey = deviceBindingKey(req);
    const roll      = req.user.roll;

    // 1. Verify HMAC
    const payload = parseToken(tokenStr);
    if (!payload) {
      getStmts().logScan.run(sessionId || 'unknown', roll, 'hmac_invalid', 0, Date.now() - t0, deviceKey);
      return res.status(400).json({ ok: false, reason: 'hmac_invalid',
        message: 'QR code invalid — scan the live QR, not a screenshot.' });
    }

    const { s: pSessId, n: nonce, t: ts, g: gen } = payload;
    const sid    = sessionId || pSessId;
    const stmts  = getStmts();

    // 2. Session exists?
    const dbSess = stmts.getSessionById.get(sid);
    if (!dbSess) {
      stmts.logScan.run(sid, roll, 'session_not_found', gen, Date.now() - t0, deviceKey);
      return res.status(404).json({ ok: false, reason: 'session_not_found', message: 'Session not found.' });
    }
    const memSess = activeSessions.get(sid);
    // A-5: teacher name from in-memory — no DB lookup
    const teacherName = memSess?.teacherName || 'your teacher';

    // 3. Token age
    const age    = nowTs() - ts;
    const maxAge = dbSess.refresh_rate + dbSess.grace_period + 3;
    if (age > maxAge) {
      stmts.logScan.run(sid, roll, 'qr_expired', gen, Date.now() - t0, deviceKey);
      return res.json({ ok: false, reason: 'qr_expired',
        message: `QR expired (${age}s old, max ${maxAge}s). Scan the current code shown by ${teacherName}.` });
    }

    // 4. Nonce — consume atomically (JS single-threaded, no race possible)
    const entry = nonceStore.get(nonce);
    if (!entry) {
      if (stmts.isPresent.get(sid, roll)) {
        return res.json({ ok: false, reason: 'already_present', message: 'You are already marked present.' });
      }
      stmts.logScan.run(sid, roll, 'nonce_invalid', gen, Date.now() - t0, deviceKey);
      return res.json({ ok: false, reason: 'nonce_invalid',
        message: `QR code already used or expired — scan the current code shown by ${teacherName}.` });
    }
    if (entry.sessionId !== sid) {
      nonceStore.delete(nonce);
      stmts.logScan.run(sid, roll, 'session_mismatch', gen, Date.now() - t0, deviceKey);
      return res.json({ ok: false, reason: 'session_mismatch', message: 'QR belongs to a different session.' });
    }
    nonceStore.delete(nonce);
    const grace = entry.grace || false;

    // 5. Session active?
    if (dbSess.status !== 'active') {
      stmts.logScan.run(sid, roll, 'window_closed', gen, Date.now() - t0, deviceKey);
      return res.json({ ok: false, reason: 'window_closed',
        message: `Attendance window closed for ${teacherName}'s class — raise a dispute or ask the teacher.` });
    }

    // 6. Device binding
    if (memSess) {
      const bound = memSess._deviceMap.get(deviceKey);
      if (bound !== undefined && bound !== roll) {
        stmts.logScan.run(sid, roll, 'device_conflict', gen, Date.now() - t0, deviceKey);
        return res.json({ ok: false, reason: 'device_conflict',
          message: `This device already marked attendance for Roll #${bound} in ${teacherName}'s class.` });
      }
      memSess._deviceMap.set(deviceKey, roll);
    }

    // 7. Duplicate guard
    if (stmts.isPresent.get(sid, roll)) {
      return res.json({ ok: false, reason: 'already_present', message: 'You are already marked present.' });
    }

    // 8. D-007: Feedback gate (only if session requires it)
    if (dbSess.feedback_enabled !== 0) {
      const feedbackRow = stmts.getFeedbackByRoll.get(sid, roll);
      if (!feedbackRow) {
        stmts.logScan.run(sid, roll, 'feedback_required', gen, Date.now() - t0, deviceKey);
        return res.json({ ok: false, reason: 'feedback_required',
          message: 'Please rate this session before marking attendance.' });
      }
    }

    // 9. Mark present
    const feedbackRow = stmts.getFeedbackByRoll.get(sid, roll);
    stmts.markAttendance.run(sid, roll, req.user.name, 'qr_scan', null, feedbackRow?.id || null);
    stmts.logScan.run(sid, roll, 'success', gen, Date.now() - t0, deviceKey);
    stmts.upsertKnownDevice.run(deviceKey, roll, nowTs());

    sseEmit(sid, 'attendance_update', {
      roll, name: req.user.name, method: 'qr_scan', grace, responseMs: Date.now() - t0,
    });

    const remaining = memSess?.endsAt
      ? Math.max(0, Math.floor((memSess.endsAt - Date.now()) / 1000))
      : 0;

    return res.json({
      ok: true,
      message: `Welcome, ${req.user.name}! Attendance marked.`,
      roll, name: req.user.name, sessionId: sid, grace,
      responseMs: Date.now() - t0,
      // A-3: include timer metadata for accurate client-side countdown in confirmed state
      session: {
        id: sid,
        class_name:      dbSess.class_name,
        subject:         dbSess.subject,
        status:          dbSess.status,
        teacherName,
        remaining,
        window_duration: dbSess.window_duration,
        warn_threshold:  dbSess.warn_threshold ?? 10,
      },
    });
  });

  // ── A-1: Current session for student — multi-session support ──
  app.get('/api/sessions/current/student', auth, role('student'), (req, res) => {
    noCache(res);
    ensureDeviceCookie(req, res);
    const stmts     = getStmts();
    const roll      = req.user.roll;
    const deviceKey = deviceBindingKey(req);

    // A-1: query ALL open sessions (active + dispute), not just the first one.
    // This is the foundation for multi-session support — if there's only one,
    // we return it directly. If there are multiple, we try to pick the right
    // one for this student, or signal ambiguity so the client shows a picker.
    const openSessions = stmts.getOpenSessions.all();

    if (!openSessions.length) return res.json({ session: null, openSessionCount: 0 });

    // Build summary list for client-side picker (returned alongside main session).
    const openSessionSummaries = openSessions.map(candidate => {
      const mem = activeSessions.get(candidate.id);
      return {
        id:          candidate.id,
        class_name:  candidate.class_name,
        subject:     candidate.subject,
        status:      candidate.status,
        teacherName: mem?.teacherName || 'Your teacher',
        remaining:   mem ? Math.max(0, Math.floor((mem.endsAt - Date.now()) / 1000)) : 0,
      };
    });

    // Priority order for auto-selection:
    // 1. Client's explicitly preferred session (sticky selection from picker)
    // 2. Session where this device is already bound to this roll
    // 3. Session where this student has a pending dispute
    // 4. The only session (if exactly one open)
    // 5. Ambiguous — signal client to show picker
    const preferredId = typeof req.query.preferredSessionId === 'string'
      ? req.query.preferredSessionId.trim() : '';

    let resolved = null;

    if (preferredId) {
      resolved = openSessions.find(c => c.id === preferredId) || null;
    }

    if (!resolved) {
      for (const candidate of openSessions) {
        const mem = activeSessions.get(candidate.id);
        const bound = mem?._deviceMap?.get(deviceKey);
        if (bound === roll) { resolved = candidate; break; }
      }
    }

    if (!resolved) {
      for (const candidate of openSessions) {
        const dRow = stmts.getDisputeByRoll.get(candidate.id, roll);
        if (dRow?.status === 'pending') { resolved = candidate; break; }
      }
    }

    if (!resolved && openSessions.length === 1) {
      resolved = openSessions[0];
    }

    // Also auto-resolve if student is already present in exactly one session.
    if (!resolved) {
      for (const candidate of openSessions) {
        if (stmts.isPresent.get(candidate.id, roll)) { resolved = candidate; break; }
      }
    }

    if (!resolved) {
      // Multiple open sessions and no clear match — signal ambiguity.
      // Client shows session picker; student explicitly selects one.
      return res.json({
        session: null,
        ambiguous: true,
        openSessionCount: openSessions.length,
        openSessions: openSessionSummaries,
      });
    }

    // We have a resolved session — build the full response.
    const st             = activeSessions.get(resolved.id);
    const remaining      = st ? Math.max(0, Math.floor((st.endsAt - Date.now()) / 1000)) : 0;
    const alreadyPresent = !!stmts.isPresent.get(resolved.id, roll);
    const dRow           = stmts.getDisputeByRoll.get(resolved.id, roll);
    const disputeStatus  = dRow ? dRow.status : null;
    const bound          = st?._deviceMap?.get(deviceKey);
    const deviceBlocked  = bound !== undefined && bound !== roll;
    const feedbackRow    = stmts.getFeedbackByRoll.get(resolved.id, roll);
    const alreadyFeedback = !!feedbackRow;
    const teacherName    = st?.teacherName || 'Your teacher';

    res.json({
      session: { ...resolved, remaining, teacherName },
      alreadyPresent, alreadyFeedback,
      disputeStatus, deviceBlocked,
      openSessions: openSessionSummaries,
      openSessionCount: openSessions.length,
      ambiguous: false,
    });
  });

  // ── D-009: Display QR for grantees ──────────────────────────
  app.get('/api/sessions/:id/display-qr', authAny, (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const sid   = req.params.id;
    const s     = stmts.getSessionById.get(sid);
    if (!s || s.status === 'closed') return res.status(410).json({ error: 'Session is not available' });

    if (req.user.role !== 'teacher' || s.teacher_id !== req.user.id) {
      const grant = stmts.getActiveDisplayGrant.get(sid, req.user.id);
      if (!grant) return res.status(403).json({ error: 'No display grant for this session' });
    }

    const st = activeSessions.get(sid);
    if (!st) return res.status(404).json({ error: 'Session not active in memory' });

    const cd = st.qrGeneratedAt
      ? Math.max(0, st.refreshRate - Math.floor((Date.now() - st.qrGeneratedAt) / 1000))
      : 0;
    res.json({
      gen: st.gen, qrDataUrl: st.qrDataUrl, countdown: cd,
      sessionId: sid, className: s.class_name, subject: s.subject,
    });
  });
};
