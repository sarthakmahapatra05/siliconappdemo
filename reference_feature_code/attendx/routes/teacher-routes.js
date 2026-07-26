'use strict';

module.exports = function registerTeacherRoutes(app, deps) {
  const {
    auth, role, requireTeacherSessionOwnership,
    noCache, sanitise, escapeHtml, parseBoundedInt,
    activeSessions, sseEmit, sseEmitToStudent,
    closeSession, getStmts, dbRaw,
    allowResets, seedDemoUsers, seedAdvisorAssignments,
    resetDatabase, resetSessionRecords,
    generatePdfReport,
    teachers, students,
  } = deps;

  // ── Session start ───────────────────────────────────────────
  app.post('/api/sessions/start', auth, role('teacher'), async (req, res) => {
    noCache(res);
    const stmts = getStmts();

    // Only block if a session is ACTIVE. Dispute-window sessions don't block new sessions.
    const existing = stmts.getActiveSessionForTeacher.get(req.user.id, 'active');
    if (existing) return res.status(409).json({ error: 'You already have an active session', sessionId: existing.id });

    const {
      className = 'CS-301', subject = 'Data Structures',
      windowDuration = 120, refreshRate = 10, gracePeriod = 3, disputeWindow = 120,
      warnThreshold = 10, feedbackEnabled = true,
    } = req.body;

    const safeClassName = sanitise(className, 40) || 'CS-301';
    const safeSubject   = sanitise(subject,   80) || 'Data Structures';

    const parsedWindowDuration  = parseBoundedInt(windowDuration, 120, 30, 900);
    const parsedRefreshRate     = parseBoundedInt(refreshRate,    10,   3,  30);
    const parsedGracePeriod     = parseBoundedInt(gracePeriod,     3,   0,  15);
    const parsedDisputeWindow   = parseBoundedInt(disputeWindow, 120,   0, 900);
    const parsedWarnThreshold   = parseBoundedInt(warnThreshold,  10,   5,  60);
    const parsedFeedbackEnabled = feedbackEnabled === false ? 0 : 1;

    // Create session via the factory in server.js (passed as dep)
    const { sessionId, endsAt } = await deps.createSession({
      teacherId:       req.user.id,
      teacherName:     req.user.name,
      className:       safeClassName,
      subject:         safeSubject,
      windowDuration:  parsedWindowDuration,
      refreshRate:     parsedRefreshRate,
      gracePeriod:     parsedGracePeriod,
      disputeWindow:   parsedDisputeWindow,
      warnThreshold:   parsedWarnThreshold,
      feedbackEnabled: parsedFeedbackEnabled,
    });

    res.json({ sessionId, endsAt, disputeWindow: parsedDisputeWindow, warnThreshold: parsedWarnThreshold, feedbackEnabled: parsedFeedbackEnabled });
  });

  app.post('/api/sessions/:id/end', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    if (req.sessionRow.status !== 'active') return res.status(409).json({ error: 'Session not active' });
    closeSession(req.params.id, 'manual');
    res.json({ ok: true });
  });

  // Returns active OR dispute-window sessions so teacher can reconnect after page refresh.
  app.get('/api/sessions/my-active', auth, role('teacher'), (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const s = stmts.getActiveSessionForTeacher.get(req.user.id, 'active')
           || stmts.getActiveSessionForTeacher.get(req.user.id, 'dispute');
    if (!s) return res.json({ session: null });
    const st  = activeSessions.get(s.id);
    const rem = st ? Math.max(0, Math.floor((st.endsAt - Date.now()) / 1000)) : 0;
    res.json({ session: { ...s, remaining: rem } });
  });

  app.get('/api/sessions/:id/qr', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const st = activeSessions.get(req.params.id);
    if (!st) return res.status(404).json({ error: 'Session not active in memory' });
    const cd = st.qrGeneratedAt
      ? Math.max(0, st.refreshRate - Math.floor((Date.now() - st.qrGeneratedAt) / 1000))
      : 0;
    res.json({ gen: st.gen, qrDataUrl: st.qrDataUrl, countdown: cd,
      nonce: st.currentNonce ? st.currentNonce.slice(0, 8) + '\u2026' : null });
  });

  app.get('/api/sessions/:id/attendance', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const stmts  = getStmts();
    const sid    = req.params.id;
    const tsNow  = Math.floor(Date.now() / 1000);
    const attendance       = stmts.getAttendance.all(sid);
    const allStudents      = stmts.getEnrolledStudents.all('student');
    const disputes         = stmts.getDisputes.all(sid, 'pending');
    const fallbackRequests = stmts.getPendingFallbacks.all(sid, tsNow);
    const feedbackSummary  = stmts.getFeedbackSummary.get(sid);
    const presentRolls     = attendance.map(a => a.roll);
    const absentStudents   = allStudents.filter(s => !presentRolls.includes(s.roll));

    res.json({
      session: req.sessionRow, present: attendance,
      absent: absentStudents, presentCount: attendance.length,
      absentCount: absentStudents.length, totalEnrolled: allStudents.length,
      disputes, fallbackRequests,
      feedbackSummary: {
        count:     Number(feedbackSummary?.cnt       || 0),
        avgRating: Number(feedbackSummary?.avg_rating || 0).toFixed(1),
      },
    });
  });

  app.get('/api/sessions/:id/export', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const stmts    = getStmts();
    const sid      = req.params.id;
    const attendance  = stmts.getAttendance.all(sid);
    const allStudents = stmts.getEnrolledStudents.all('student');
    const presentRolls = [...new Set(attendance.map(a => a.roll))].sort((a, b) => a - b);
    const absentRolls  = allStudents.map(s => s.roll).filter(r => !presentRolls.includes(r)).sort((a, b) => a - b);

    res.json({
      presentString: presentRolls.join(' '), absentString: absentRolls.join(' '),
      presentRolls, absentRolls,
      presentCount: presentRolls.length, absentCount: absentRolls.length,
      overrides: attendance.filter(a => a.method !== 'qr_scan'),
    });
  });

  // Shared report assembly — used by JSON and PDF routes.
  function assembleReport(sid, year, stmts) {
    const scanLog      = stmts.getScanLog.all(sid);
    const allStudents  = stmts.getEnrolledStudents.all('student');
    const overrides    = stmts.getOverrides.all(sid);
    const multiRoll    = stmts.getMultiRollDevices.all();
    const attendance   = stmts.getAttendance.all(sid);
    const presentRolls = new Set(attendance.map(a => a.roll));
    const successes    = scanLog.filter(l => l.result === 'success');
    const failures     = scanLog.filter(l => l.result !== 'success');
    const total        = scanLog.length;
    const successRate  = total ? Math.round(successes.length / total * 100) : 0;

    const failTypes = {};
    failures.forEach(l => { failTypes[l.result] = (failTypes[l.result] || 0) + 1; });

    const studentMap = {};
    scanLog.forEach(l => {
      if (!studentMap[l.roll]) studentMap[l.roll] = { attempts: 0, success: false, failures: [] };
      studentMap[l.roll].attempts++;
      if (l.result === 'success') studentMap[l.roll].success = true;
      else studentMap[l.roll].failures.push(l.result);
    });

    const fr = total ? failures.length / total : 0;
    const anomalies = [];
    if (fr > 0.2)                                       anomalies.push({ type:'warn', title:'High failure rate',             desc:`${Math.round(fr*100)}% of scans failed.` });
    if ((failTypes.network_timeout  || 0) > 0)          anomalies.push({ type:'warn', title:'Network timeouts',              desc:`${failTypes.network_timeout} timeout(s). Stagger announcements.` });
    if ((failTypes.device_conflict  || 0) > 0)          anomalies.push({ type:'warn', title:'Device conflicts',              desc:`${failTypes.device_conflict} conflict(s) — possible shared-device fraud.` });
    if ((failTypes.qr_expired||0)+(failTypes.nonce_invalid||0) > 2)
                                                        anomalies.push({ type:'warn', title:'QR timing issues',              desc:'Students frequently scanning expired QRs.' });
    if (multiRoll.length > 0)                           anomalies.push({ type:'warn', title:'Cross-session device conflicts',desc:`${multiRoll.length} device(s) used by multiple students.` });
    if (!anomalies.length)                              anomalies.push({ type:'ok',   title:'No anomalies',                 desc:`Clean session — ${successRate}% success rate.` });

    const recs = [];
    if ((failTypes.qr_expired||0) > 2)  recs.push('Increase QR refresh rate to 15s.');
    if ((failTypes.network_timeout||0) > 0) recs.push('Stagger "scan now" announcements.');
    if ((failTypes.device_conflict||0) > 0) recs.push('One device per account — phone sharing is blocked.');
    if (successRate < 80)               recs.push('Success rate below 80% — check network coverage.');
    if (!recs.length)                   recs.push('No changes needed.');

    // D-010: Faculty Advisor grouping for absent students
    const absentByAdvisor = stmts.getAbsentByAdvisor.all(sid, year);
    const advisorMap = {};
    for (const row of absentByAdvisor) {
      if (!advisorMap[row.faculty_id]) {
        advisorMap[row.faculty_id] = { advisorName: escapeHtml(row.advisor_name), absentStudents: [] };
      }
      advisorMap[row.faculty_id].absentStudents.push({
        roll: row.roll, name: escapeHtml(row.student_name), sic: row.sic_number,
      });
    }

    return {
      successRate, totalAttempts: total,
      successes: successes.length, failures: failures.length,
      failTypes, anomalies, recommendations: recs, overrides,
      advisorGroups: Object.values(advisorMap),
      perStudent: allStudents.map(s => ({
        roll: s.roll, name: s.name, sic: s.sic_number,
        present:  presentRolls.has(s.roll),
        attempts: studentMap[s.roll]?.attempts || 0,
        failures: studentMap[s.roll]?.failures || [],
      })),
      scanLog,
    };
  }

  app.get('/api/sessions/:id/report', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const year = Number(req.query.year) || new Date().getFullYear();
    res.json(assembleReport(req.params.id, year, getStmts()));
  });

  // ── B-2: PDF report ─────────────────────────────────────────
  // Streams a formatted A4 PDF directly to the browser.
  // Includes KPI summary, failure breakdown, anomaly flags,
  // Faculty Advisor absent grouping, and per-student table.
  app.get('/api/sessions/:id/report.pdf', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    const year = Number(req.query.year) || new Date().getFullYear();
    const reportData = assembleReport(req.params.id, year, getStmts());
    generatePdfReport(reportData, req.sessionRow, res);
  });

  // ── B-3: Device conflicts endpoint ───────────────────────────
  // Returns the conflict timeline for this session without loading
  // the full report. Used by the teacher dashboard conflict panel.
  app.get('/api/sessions/:id/device-conflicts', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const stmts    = getStmts();
    const sid      = req.params.id;
    const memSess  = activeSessions.get(sid);
    const scanLog  = stmts.getScanLog.all(sid);
    const students = stmts.getEnrolledStudents.all('student');
    const rollToName = Object.fromEntries(students.map(s => [s.roll, s.name]));

    // Per-scan conflict events from the DB log
    const conflicts = scanLog
      .filter(l => l.result === 'device_conflict' || l.result === 'dispute_blocked_device_conflict')
      .map(l => ({
        roll:      l.roll,
        name:      rollToName[l.roll] || `Roll #${l.roll}`,
        deviceKey: l.ip_hash,
        result:    l.result,
        loggedAt:  l.logged_at,
        qrGen:     l.qr_gen,
      }));

    // Cross-session multi-roll devices (from known_devices table)
    const multiRollDevices = stmts.getMultiRollDevices.all();

    // Live in-memory conflict events (session still active)
    const liveConflicts = memSess?._conflictEvents || [];

    res.json({
      sessionId: sid,
      conflicts,
      multiRollDevices,
      liveConflicts,
      total: conflicts.length,
    });
  });

  // ── Manual override ─────────────────────────────────────────
  app.post('/api/sessions/:id/override', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const { roll, reason } = req.body;
    if (!roll || !reason) return res.status(400).json({ error: 'roll and reason required' });

    const s = req.sessionRow;
    if (s.status === 'closed') return res.status(409).json({ error: 'Session already finalised' });

    const student = stmts.getStudentByRoll.get(parseInt(roll, 10), 'student');
    if (!student) return res.status(404).json({ error: `Roll #${roll} not found` });

    if (stmts.isPresent.get(req.params.id, parseInt(roll, 10))) {
      return res.status(409).json({ error: 'already_present', message: `Roll #${roll} is already marked present.` });
    }

    const safeReason = sanitise(reason, 200);
    stmts.markAttendance.run(req.params.id, parseInt(roll, 10), student.name, 'override', safeReason, null);
    const attendRow = stmts.isPresent.get(req.params.id, parseInt(roll, 10));
    stmts.logOverride.run(req.params.id, parseInt(roll, 10), 'manual_override', req.user.id, req.user.name, safeReason, attendRow?.id || null);
    stmts.logScan.run(req.params.id, parseInt(roll, 10), `override:${safeReason}`, 0, 0, '');

    sseEmit(req.params.id, 'attendance_update', { roll: parseInt(roll, 10), name: student.name, method: 'override', reason: safeReason });
    sseEmitToStudent(req.params.id, parseInt(roll, 10), 'attendance_confirmed', {
      method: 'override', message: `Your attendance was manually marked present (reason: ${safeReason}).`,
    });
    res.json({ ok: true });
  });

  // ── Disputes ─────────────────────────────────────────────────
  app.post('/api/sessions/:id/dispute/:roll/approve', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const s = req.sessionRow;
    if (s.status === 'closed') return res.status(409).json({ error: 'Session already finalised' });

    const roll    = parseInt(req.params.roll, 10);
    const student = stmts.getStudentByRoll.get(roll, 'student');
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const teacherNote    = sanitise(req.body.note || '', 500) || null;
    const alreadyPresent = !!stmts.isPresent.get(req.params.id, roll);
    stmts.updateDispute.run('approved', req.params.id, roll, teacherNote, null);

    if (!alreadyPresent) {
      stmts.markAttendance.run(req.params.id, roll, student.name, 'dispute_approved', null, null);
      const attendRow = stmts.isPresent.get(req.params.id, roll);
      stmts.logOverride.run(req.params.id, roll, 'dispute_approved', req.user.id, req.user.name, teacherNote, attendRow?.id || null);
      stmts.logScan.run(req.params.id, roll, 'dispute_approved', 0, 0, '');
      sseEmit(req.params.id, 'attendance_update', { roll, name: student.name, method: 'dispute_approved' });
    }

    sseEmit(req.params.id, 'dispute_resolved', { roll, status: 'approved', name: student.name });
    sseEmitToStudent(req.params.id, roll, 'dispute_resolved', {
      status: 'approved', message: 'Your dispute was approved — you are now marked present!',
    });
    res.json({ ok: true, alreadyPresent, roll, name: student.name });
  });

  app.post('/api/sessions/:id/dispute/:roll/deny', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const s = req.sessionRow;
    if (s.status === 'closed') return res.status(409).json({ error: 'Session already finalised' });

    const roll         = parseInt(req.params.roll, 10);
    const teacherNote  = sanitise(req.body.note         || '', 500) || null;
    const denialReason = sanitise(req.body.denialReason || '', 500) || null;

    stmts.updateDispute.run('denied', req.params.id, roll, teacherNote, denialReason);
    sseEmit(req.params.id, 'dispute_resolved', { roll, status: 'denied' });
    sseEmitToStudent(req.params.id, roll, 'dispute_resolved', {
      status: 'denied',
      message: denialReason ? `Your dispute was denied: ${denialReason}` : 'Your dispute was reviewed and denied.',
    });
    res.json({ ok: true });
  });

  // ── Fallback approve/deny ────────────────────────────────────
  app.post('/api/sessions/:id/fallback/:roll/approve', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const s = req.sessionRow;
    if (s.status === 'closed') return res.status(409).json({ error: 'Session already finalised' });

    const roll    = parseInt(req.params.roll, 10);
    const student = stmts.getStudentByRoll.get(roll, 'student');
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const tsNow = Math.floor(Date.now() / 1000);
    stmts.expireFallbackByRoll.run(req.params.id, roll, tsNow);
    const row = stmts.getActiveFallbackByRoll.get(req.params.id, roll, tsNow);
    if (!row) return res.status(404).json({ error: 'No active fallback request for this roll' });

    const alreadyPresent = !!stmts.isPresent.get(req.params.id, roll);
    stmts.resolveFallbackByRoll.run('approved', req.params.id, roll, tsNow);

    if (!alreadyPresent) {
      stmts.markAttendance.run(req.params.id, roll, student.name, 'fallback_approved', row.code, null);
      const attendRow = stmts.isPresent.get(req.params.id, roll);
      stmts.logOverride.run(req.params.id, roll, 'fallback_approved', req.user.id, req.user.name, `code:${row.code}`, attendRow?.id || null);
      stmts.logScan.run(req.params.id, roll, 'fallback_approved', 0, 0, '');
      sseEmit(req.params.id, 'attendance_update', { roll, name: student.name, method: 'fallback_approved' });
    }

    sseEmit(req.params.id, 'fallback_resolved', { roll, status: 'approved' });
    sseEmitToStudent(req.params.id, roll, 'attendance_confirmed', {
      method: 'fallback_approved', message: 'Your fallback code was approved. You are now marked present.',
    });
    return res.json({ ok: true, alreadyPresent });
  });

  app.post('/api/sessions/:id/fallback/:roll/deny', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const s = req.sessionRow;
    if (s.status === 'closed') return res.status(409).json({ error: 'Session already finalised' });

    const roll  = parseInt(req.params.roll, 10);
    const tsNow = Math.floor(Date.now() / 1000);
    stmts.resolveFallbackByRoll.run('denied', req.params.id, roll, tsNow);
    sseEmit(req.params.id, 'fallback_resolved', { roll, status: 'denied' });
    sseEmitToStudent(req.params.id, roll, 'dispute_resolved', {
      status: 'denied', message: 'Your fallback code request was denied.',
    });
    return res.json({ ok: true });
  });

  // ── D-009: Display grants ────────────────────────────────────
  app.post('/api/sessions/:id/display-grants', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const stmts = getStmts();
    const { userId } = req.body;
    if (!userId) return res.status(400).json({ error: 'userId required' });

    const grantee = dbRaw('SELECT id,name,role FROM users WHERE id=? AND is_active=1', [parseInt(userId, 10)]);
    if (!grantee) return res.status(404).json({ error: 'User not found' });

    stmts.addDisplayGrant.run(req.params.id, grantee.id, req.user.id);
    res.json({ ok: true, grantedTo: { id: grantee.id, name: grantee.name, role: grantee.role } });
  });

  app.delete('/api/sessions/:id/display-grants/:userId', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const stmts = getStmts();
    stmts.revokeDisplayGrant.run(req.params.id, parseInt(req.params.userId, 10));
    res.json({ ok: true });
  });

  app.get('/api/sessions/:id/display-grants', auth, role('teacher'), requireTeacherSessionOwnership, (req, res) => {
    noCache(res);
    const stmts = getStmts();
    res.json({ grants: stmts.getDisplayGrants.all(req.params.id) });
  });

  // ── Admin routes ─────────────────────────────────────────────
  app.post('/api/admin/reset-session', auth, role('teacher'), (req, res) => {
    noCache(res);
    if (!allowResets) return res.status(403).json({ error: 'Destructive resets are disabled. Set ALLOW_DESTRUCTIVE_RESETS=1.' });
    const stmts = getStmts();
    const session = stmts.getActiveSessionForTeacher.get(req.user.id, 'active')
                 || stmts.getActiveSessionForTeacher.get(req.user.id, 'dispute');
    if (!session) return res.status(404).json({ error: 'No active or dispute session to reset.' });
    sseEmit(session.id, 'session_reset', { sessionId: session.id });
    resetSessionRecords(session.id);
    res.json({ ok: true, sessionId: session.id });
  });

  app.post('/api/admin/reset-db', auth, role('teacher'), (req, res) => {
    noCache(res);
    if (!allowResets) return res.status(403).json({ error: 'Destructive resets are disabled. Set ALLOW_DESTRUCTIVE_RESETS=1.' });
    resetDatabase({ reseedUsers: false });
    res.json({ ok: true });
  });

  app.post('/api/admin/reset-and-seed', auth, role('teacher'), async (req, res) => {
    noCache(res);
    if (!allowResets) return res.status(403).json({ error: 'Destructive resets are disabled. Set ALLOW_DESTRUCTIVE_RESETS=1.' });
    resetDatabase({ reseedUsers: true });
    await seedDemoUsers();
    seedAdvisorAssignments();
    res.json({ ok: true, usersSeeded: teachers.length + students.length });
  });
};
