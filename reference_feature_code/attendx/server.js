'use strict';
require('dotenv').config();

const express  = require('express');
const jwt      = require('jsonwebtoken');
const bcrypt   = require('bcryptjs');
const QRCode   = require('qrcode');
const crypto   = require('crypto');
const path     = require('path');

const dbModule                = require('./db');
const { teachers, students, advisorAssignments } = require('./demo-data');

const { parseCookies, getAuthToken, setAuthCookie, clearAuthCookie,
        createAuth, createAuthAny, role,
        createRequireTeacherSessionOwnership } = require('./middleware/auth');
const { createDeviceHelpers }  = require('./utils/device-helpers');
const { createQrTokenHelpers } = require('./utils/qr-token');
const { noCache, sanitise, escapeHtml, parseBoundedInt,
        sessId, genFallbackCode, nowTs } = require('./utils/session-helpers');

const { generatePdfReport } = require('./utils/pdf-report');
const registerAuthRoutes    = require('./routes/auth-routes');
const registerTeacherRoutes = require('./routes/teacher-routes');
const registerStudentRoutes = require('./routes/student-routes');
const registerSseRoutes     = require('./routes/sse-routes');

let stmts;

const app = express();
app.set('trust proxy', 1);

/* ── Config ─────────────────────────────────────────────────── */
const PORT         = process.env.PORT         || 3000;
const JWT_SECRET   = process.env.JWT_SECRET   || 'attendx-dev-secret-CHANGE-IN-PROD';
const HMAC_SECRET  = process.env.HMAC_SECRET  || 'attendx-qr-hmac-CHANGE-IN-PROD';
const HASH_ROUNDS  = 10;
const IS_SECURE    = process.env.NODE_ENV === 'production' || process.env.FORCE_SECURE === '1';
const ALLOW_RESETS = process.env.ALLOW_DESTRUCTIVE_RESETS === '1';

/* ── Middleware factories ────────────────────────────────────── */
const auth     = createAuth(JWT_SECRET);
const authAny  = createAuthAny(JWT_SECRET);

const { clientIp, hashIp, readDeviceId, ensureDeviceCookie, deviceBindingKey } =
  createDeviceHelpers({ hmacSecret: HMAC_SECRET, isSecure: IS_SECURE, parseCookies });

const { genNonce, makeToken, parseToken } =
  createQrTokenHelpers({ hmacSecret: HMAC_SECRET });

/* ── In-memory state ─────────────────────────────────────────── */
const nonceStore        = new Map();
const activeSessions    = new Map();
const sseClients        = new Map();
const sseStudentClients = new Map();

// GC expired nonces every 30s.
setInterval(() => {
  const now = Date.now();
  for (const [nonce, meta] of nonceStore.entries()) {
    if (meta.expiresAt <= now) nonceStore.delete(nonce);
  }
}, 30_000).unref();

/* ── QR engine ───────────────────────────────────────────────── */
async function generateQr(sessionId) {
  const sess = activeSessions.get(sessionId);
  if (!sess) return;

  if (sess.currentNonce && sess.gracePeriod > 0) {
    nonceStore.set(sess.currentNonce, {
      sessionId, expiresAt: Date.now() + sess.gracePeriod * 1000, grace: true,
    });
  }

  const nonce = genNonce();
  const gen   = ++sess.gen;
  const ts    = nowTs();
  const ttlMs = (sess.refreshRate + sess.gracePeriod + 2) * 1000;

  nonceStore.set(nonce, { sessionId, expiresAt: Date.now() + ttlMs, grace: false });
  sess.currentNonce = nonce;

  const payload = { s: sessionId, n: nonce, t: ts, g: gen };
  const token   = makeToken(payload);

  let qrDataUrl = '';
  try {
    qrDataUrl = await QRCode.toDataURL(token, {
      width: 320, margin: 2,
      color: { dark: '#000000', light: '#ffffff' },
      errorCorrectionLevel: 'H',
    });
  } catch { /* qrDataUrl stays '' — handled by UI */ }

  sess.currentToken   = token;
  sess.currentPayload = payload;
  sess.qrDataUrl      = qrDataUrl;
  sess.gen            = gen;
  sess.qrGeneratedAt  = Date.now();

  sseEmit(sessionId, 'qr_refresh', {
    gen, qrDataUrl, countdown: sess.refreshRate,
    nonce: nonce.slice(0, 8) + '\u2026',
  });

  return { token, qrDataUrl, gen };
}

async function startSessionTimer(sessionId, sess) {
  await generateQr(sessionId);
  sess.qrInterval = setInterval(() => generateQr(sessionId), sess.refreshRate * 1000);
  sess.endTimeout  = setTimeout(
    () => closeSession(sessionId, 'auto'),
    Math.max(0, sess.endsAt - Date.now())
  );
}

// Factory used by teacher-routes to create and register a new session.
async function createSession({ teacherId, teacherName, className, subject,
                                windowDuration, refreshRate, gracePeriod, disputeWindow,
                                warnThreshold = 10, feedbackEnabled = 1 }) {
  const id     = sessId();
  const endsAt = nowTs() + windowDuration;

  stmts.createSession.run(id, teacherId, className, subject,
    windowDuration, refreshRate, gracePeriod, disputeWindow, warnThreshold, feedbackEnabled, endsAt);

  const sess = {
    id, teacherId, teacherName,
    className, subject,
    refreshRate, gracePeriod, disputeWindow, warnThreshold, feedbackEnabled,
    endsAt:        endsAt * 1000,
    gen:           0,
    currentNonce:  null, currentToken: null,
    qrDataUrl:     null, qrGeneratedAt: null,
    qrInterval:    null, endTimeout: null, finaliseTimeout: null,
    _deviceMap:    new Map(),
    _conflictEvents: [],
  };

  activeSessions.set(id, sess);
  sseClients.set(id, new Set());
  sseStudentClients.set(id, new Map());

  await startSessionTimer(id, sess);
  return { sessionId: id, endsAt };
}

function closeSession(sessionId, reason = 'manual') {
  const sess = activeSessions.get(sessionId);
  if (!sess) return;

  clearInterval(sess.qrInterval);
  clearTimeout(sess.endTimeout);
  sess.qrInterval = null;
  sess.endTimeout = null;

  sseEmit(sessionId, 'session_closed', { reason, sessionId });

  const dbSess          = stmts.getSessionById.get(sessionId);
  const disputeWindowSec = Number(dbSess?.dispute_window ?? sess.disputeWindow ?? 120);

  if (disputeWindowSec <= 0) {
    finaliseSession(sessionId);
    return;
  }

  stmts.updateSessionStatus.run('dispute', sessionId);
  clearTimeout(sess.finaliseTimeout);
  sess.finaliseTimeout = setTimeout(() => finaliseSession(sessionId), disputeWindowSec * 1000);
}

function finaliseSession(sessionId) {
  stmts.updateSessionStatus.run('closed', sessionId);
  sseEmit(sessionId, 'session_finalised', { sessionId });

  const sm = sseStudentClients.get(sessionId);
  if (sm) {
    for (const clients of sm.values()) {
      for (const res of clients) { try { res.end(); } catch {} }
    }
  }

  teardownSessionMemory(sessionId);
}

function teardownSessionMemory(sessionId) {
  const sess = activeSessions.get(sessionId);
  if (sess) {
    clearInterval(sess.qrInterval);
    clearTimeout(sess.endTimeout);
    clearTimeout(sess.finaliseTimeout);
  }
  deleteSessionNonces(sessionId);
  activeSessions.delete(sessionId);
  sseClients.delete(sessionId);
  sseStudentClients.delete(sessionId);
}

function deleteSessionNonces(sessionId) {
  for (const [nonce, meta] of nonceStore.entries()) {
    if (meta.sessionId === sessionId) nonceStore.delete(nonce);
  }
}

/* ── SSE emit helpers ────────────────────────────────────────── */
function sseEmit(sessionId, event, data) {
  const clients = sseClients.get(sessionId);
  if (!clients) return;
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) { try { res.write(msg); } catch { clients.delete(res); } }
}

function sseEmitToStudent(sessionId, roll, event, data) {
  const sm = sseStudentClients.get(sessionId);
  if (!sm) return;
  const clients = sm.get(roll);
  if (!clients) return;
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) { try { res.write(msg); } catch { clients.delete(res); } }
}

/* ── requireTeacherSessionOwnership ─────────────────────────── */
const requireTeacherSessionOwnership =
  createRequireTeacherSessionOwnership(() => stmts);

/* ── Seeding ─────────────────────────────────────────────────── */
async function seedDemoUsers() {
  for (const t of teachers) {
    const hash = await bcrypt.hash(t.password, HASH_ROUNDS);
    dbModule.db.run(
      'INSERT OR IGNORE INTO users (username,password_hash,role,roll,name,sic_number) VALUES (?,?,?,?,?,?)',
      [t.username, hash, 'teacher', null, t.name, t.sic || null]
    );
  }
  for (const s of students) {
    const hash = await bcrypt.hash(s.password, HASH_ROUNDS);
    dbModule.db.run(
      'INSERT OR IGNORE INTO users (username,password_hash,role,roll,name,sic_number) VALUES (?,?,?,?,?,?)',
      [s.username, hash, 'student', s.roll, s.name, s.sic || null]
    );
  }
}

function seedAdvisorAssignments() {
  for (const a of advisorAssignments) {
    const teacher = stmts.getUserByUsername.get(a.teacherUsername);
    if (!teacher) continue;
    for (const roll of a.rolls) stmts.assignAdvisor.run(teacher.id, roll, a.year);
  }
}

function resetDatabase({ reseedUsers = false } = {}) {
  for (const sessionId of activeSessions.keys()) teardownSessionMemory(sessionId);
  dbModule.db.run('DELETE FROM session_display_grants');
  dbModule.db.run('DELETE FROM attendance_overrides');
  dbModule.db.run('DELETE FROM session_feedback');
  dbModule.db.run('DELETE FROM fallback_challenges');
  dbModule.db.run('DELETE FROM disputes');
  dbModule.db.run('DELETE FROM scan_log');
  dbModule.db.run('DELETE FROM attendance');
  dbModule.db.run('DELETE FROM sessions');
  if (reseedUsers) {
    dbModule.db.run('DELETE FROM faculty_advisor_assignments');
    dbModule.db.run('DELETE FROM known_devices');
    dbModule.db.run('DELETE FROM users');
  }
}

function resetSessionRecords(sessionId) {
  teardownSessionMemory(sessionId);
  dbModule.db.run('DELETE FROM session_display_grants WHERE session_id = ?', [sessionId]);
  dbModule.db.run('DELETE FROM attendance_overrides   WHERE session_id = ?', [sessionId]);
  dbModule.db.run('DELETE FROM session_feedback       WHERE session_id = ?', [sessionId]);
  dbModule.db.run('DELETE FROM fallback_challenges    WHERE session_id = ?', [sessionId]);
  dbModule.db.run('DELETE FROM disputes               WHERE session_id = ?', [sessionId]);
  dbModule.db.run('DELETE FROM scan_log               WHERE session_id = ?', [sessionId]);
  dbModule.db.run('DELETE FROM attendance             WHERE session_id = ?', [sessionId]);
  dbModule.db.run('DELETE FROM sessions               WHERE id = ?',         [sessionId]);
}

/* ── Express setup ───────────────────────────────────────────── */
app.use(express.json());
app.use((_req, res, next) => { res.setHeader('Bypass-Tunnel-Reminder', 'true'); next(); });
app.use(express.static(path.join(__dirname, 'public'), {
  extensions: [], index: false, maxAge: '1d',
}));

/* ── Shared deps object ──────────────────────────────────────── */
// Built once after stmts is available; passed to every route module.
function buildDeps() {
  return {
    // Auth
    auth, authAny, role, requireTeacherSessionOwnership,
    setAuthCookie: (res, token) => setAuthCookie(res, token, IS_SECURE),
    clearAuthCookie: (res)      => clearAuthCookie(res, IS_SECURE),
    jwtSecret: JWT_SECRET,
    hashRounds: HASH_ROUNDS,
    // Helpers
    noCache, sanitise, escapeHtml, parseBoundedInt, nowTs, genFallbackCode,
    // Device
    ensureDeviceCookie, deviceBindingKey,
    // QR
    parseToken,
    // State
    activeSessions, nonceStore, sseClients, sseStudentClients,
    sseEmit, sseEmitToStudent,
    // Session lifecycle
    createSession, closeSession,
    getStmts: () => stmts,
    dbRaw: (sql, params) => dbModule.db.get(sql, params),
    // PDF report
    generatePdfReport,
    // Seeding / reset
    allowResets: ALLOW_RESETS,
    seedDemoUsers, seedAdvisorAssignments,
    resetDatabase, resetSessionRecords,
    teachers, students,
  };
}

/* ── Page routes ─────────────────────────────────────────────── */
function page(file) {
  return (_req, res) => { noCache(res); res.sendFile(path.join(__dirname, 'public', file)); };
}

function pageAuth(requiredRole, file) {
  return (req, res) => {
    const token = getAuthToken(req);
    if (!token) return res.redirect('/');
    try {
      const user = jwt.verify(token, JWT_SECRET);
      if (user.role !== requiredRole) return res.redirect('/');
      if (requiredRole === 'student') ensureDeviceCookie(req, res);
      noCache(res);
      res.sendFile(path.join(__dirname, 'public', file));
    } catch { clearAuthCookie(res, IS_SECURE); return res.redirect('/'); }
  };
}

function pageDisplay() {
  return (req, res) => {
    const token = getAuthToken(req);
    if (!token) return res.redirect('/');
    try { jwt.verify(token, JWT_SECRET); }
    catch { clearAuthCookie(res, IS_SECURE); return res.redirect('/'); }
    noCache(res);
    res.sendFile(path.join(__dirname, 'public', 'display.html'));
  };
}

app.get('/',                    page('login.html'));
app.get('/teacher',             pageAuth('teacher', 'teacher.html'));
app.get('/student',             pageAuth('student', 'student.html'));
app.get('/session/:id/display', pageDisplay());

/* ── Start ───────────────────────────────────────────────────── */
async function start() {
  try {
    await dbModule.initDb();
    dbModule.createSchema();
    stmts = dbModule.stmts;

    const deps = buildDeps();
    registerAuthRoutes(app, deps);
    registerTeacherRoutes(app, deps);
    registerStudentRoutes(app, deps);
    registerSseRoutes(app, deps);

    const existing = stmts.getUserByUsername.get(teachers[0].username);
    if (!existing) {
      console.log('  [DB] First run — seeding demo users and advisor assignments\u2026');
      await seedDemoUsers();
      seedAdvisorAssignments();
      console.log('  [DB] Seed complete.\n');
    }

    app.listen(PORT, () => {
      console.log(`\n  \u2714  AttendX  \u2192  http://localhost:${PORT}`);
      console.log(`     Teacher   \u2192  http://localhost:${PORT}/teacher`);
      console.log(`     Student   \u2192  http://localhost:${PORT}/student`);
      console.log(`\n  Credentials \u2192  node seed.js\n`);
      if (!ALLOW_RESETS) console.log('  Admin resets: disabled (set ALLOW_DESTRUCTIVE_RESETS=1 to enable)\n');
    });
  } catch (e) {
    console.error('Startup failed:', e);
    process.exit(1);
  }
}

start();
