'use strict';

module.exports = function registerSseRoutes(app, deps) {
  const {
    auth, role, requireTeacherSessionOwnership,
    sseClients, sseStudentClients,
    activeSessions, getStmts,
  } = deps;

  // ── Teacher SSE ──────────────────────────────────────────────
  app.get('/api/sessions/:id/events',
    (req, res, next) => next(),
    auth, role('teacher'), requireTeacherSessionOwnership,
    (req, res) => {
      const sid = req.params.id;

      // Reject connections to fully closed sessions.
      if (req.sessionRow.status === 'closed') {
        return res.status(410).json({ error: 'Session is finalised', sessionId: sid });
      }

      res.setHeader('Content-Type',      'text/event-stream');
      res.setHeader('Cache-Control',     'no-store');
      res.setHeader('Connection',        'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      const stmts      = getStmts();
      const attendance = stmts.getAttendance.all(sid);
      const disputes   = stmts.getDisputes.all(sid, 'pending');
      res.write(`event: init\ndata: ${JSON.stringify({ attendance, disputes })}\n\n`);

      if (!sseClients.has(sid)) sseClients.set(sid, new Set());
      sseClients.get(sid).add(res);

      const hb = setInterval(() => {
        try { res.write(': hb\n\n'); } catch { clearInterval(hb); }
      }, 20000);
      req.on('close', () => { clearInterval(hb); sseClients.get(sid)?.delete(res); });
    }
  );

  // ── Student SSE ──────────────────────────────────────────────
  app.get('/api/sessions/:id/student-events',
    (req, res, next) => next(),
    auth, role('student'),
    (req, res) => {
      const sid  = req.params.id;
      const roll = req.user.roll;

      res.setHeader('Content-Type',      'text/event-stream');
      res.setHeader('Cache-Control',     'no-store');
      res.setHeader('Connection',        'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      // Replay a resolved dispute so reconnecting students don't miss it.
      const stmts = getStmts();
      const dRow  = stmts.getDisputeByRoll.get(sid, roll);
      if (dRow && dRow.status !== 'pending') {
        res.write(`event: dispute_resolved\ndata: ${JSON.stringify({
          status: dRow.status,
          message: dRow.status === 'approved'
            ? 'Your dispute was approved — you are now marked present!'
            : (dRow.denial_reason
                ? `Your dispute was denied: ${dRow.denial_reason}`
                : 'Your dispute was reviewed and denied.'),
        })}\n\n`);
      }

      if (!sseStudentClients.has(sid)) sseStudentClients.set(sid, new Map());
      const sm = sseStudentClients.get(sid);
      if (!sm.has(roll)) sm.set(roll, new Set());
      sm.get(roll).add(res);

      const hb = setInterval(() => {
        try { res.write(': hb\n\n'); } catch { clearInterval(hb); }
      }, 20000);
      req.on('close', () => { clearInterval(hb); sm.get(roll)?.delete(res); });
    }
  );
};
