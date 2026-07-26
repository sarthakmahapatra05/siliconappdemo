'use strict';
const jwt    = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

module.exports = function registerAuthRoutes(app, deps) {
  const {
    noCache,
    setAuthCookie, clearAuthCookie,
    getStmts,
    jwtSecret,
    hashRounds,
    teachers, students,
  } = deps;

  // Login — validates credentials, issues HttpOnly JWT cookie.
  app.post('/api/auth/login', (req, res) => {
    noCache(res);
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Username and password required' });

    const stmts = getStmts();
    const user  = stmts.getUserByUsername.get(username.trim().toLowerCase());
    if (!user || !user.is_active) return res.status(401).json({ error: 'Invalid credentials' });
    if (!bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role, name: user.name, roll: user.roll, sic: user.sic_number },
      jwtSecret, { expiresIn: '8h' }
    );
    setAuthCookie(res, token);
    res.json({ token, role: user.role, name: user.name, roll: user.roll, username: user.username, sic: user.sic_number });
  });

  // Verify current token and return user payload.
  app.get('/api/auth/me', deps.auth, (req, res) => {
    noCache(res);
    res.json(req.user);
  });

  // Logout — clears the auth cookie.
  app.post('/api/auth/logout', (req, res) => {
    noCache(res);
    clearAuthCookie(res);
    res.json({ ok: true });
  });
};
