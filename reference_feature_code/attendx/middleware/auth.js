'use strict';
const jwt = require('jsonwebtoken');

function parseCookies(req) {
  const out = {};
  for (const chunk of (req.headers.cookie || '').split(';')) {
    const [k, ...rest] = chunk.trim().split('=');
    if (k) out[k] = decodeURIComponent(rest.join('=') || '');
  }
  return out;
}

function getAuthToken(req) { return parseCookies(req).attendx_token || null; }

function setAuthCookie(res, token, isSecure) {
  const s = isSecure ? '; Secure' : '';
  res.setHeader('Set-Cookie',
    `attendx_token=${encodeURIComponent(token)}; Max-Age=28800; Path=/; HttpOnly; SameSite=Lax${s}`);
}

function clearAuthCookie(res, isSecure) {
  const s = isSecure ? '; Secure' : '';
  res.setHeader('Set-Cookie',
    `attendx_token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${s}`);
}

// Returns auth middleware bound to jwtSecret.
function createAuth(jwtSecret) {
  return function auth(req, res, next) {
    const token = getAuthToken(req);
    if (!token) return res.status(401).json({ error: 'No token' });
    try { req.user = jwt.verify(token, jwtSecret); next(); }
    catch { res.status(401).json({ error: 'Invalid or expired token' }); }
  };
}

// Returns auth middleware that accepts any authenticated role.
function createAuthAny(jwtSecret) {
  return function authAny(req, res, next) {
    const token = getAuthToken(req);
    if (!token) return res.status(401).json({ error: 'No token' });
    try { req.user = jwt.verify(token, jwtSecret); next(); }
    catch { res.status(401).json({ error: 'Invalid or expired token' }); }
  };
}

// Role guard — must follow auth().
function role(r) {
  return (req, res, next) => {
    if (req.user.role !== r) return res.status(403).json({ error: 'Forbidden' });
    next();
  };
}

// Returns session ownership middleware bound to getStmts().
// Attaches req.sessionRow for downstream handlers.
function createRequireTeacherSessionOwnership(getStmts) {
  return function requireTeacherSessionOwnership(req, res, next) {
    const stmts = getStmts();
    const s = stmts.getSessionById.get(req.params.id);
    if (!s) return res.status(404).json({ error: 'Session not found' });
    if (s.teacher_id !== req.user.id) return res.status(403).json({ error: 'Not your session' });
    req.sessionRow = s;
    next();
  };
}

module.exports = {
  parseCookies, getAuthToken, setAuthCookie, clearAuthCookie,
  createAuth, createAuthAny, role, createRequireTeacherSessionOwnership,
};
