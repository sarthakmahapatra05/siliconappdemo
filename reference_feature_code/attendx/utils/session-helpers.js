'use strict';
const crypto = require('crypto');

// Apply no-store headers to every API response.
function noCache(res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

// Strip HTML tags and limit length — prevents XSS when rendered via innerHTML.
function sanitise(v, max) {
  return String(v || '').replace(/<[^>]*>/g, '').trim().slice(0, max);
}

// Escape HTML special characters for safe innerHTML interpolation.
function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Clamp integer to [min, max] with a fallback for non-numeric input.
function parseBoundedInt(value, fallback, min, max) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

// Generate a unique session ID.
function sessId() {
  return 'SES_' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(3).toString('hex').toUpperCase();
}

// Generate a 6-digit fallback code.
function genFallbackCode() { return String(crypto.randomInt(100000, 1000000)); }

// Current Unix epoch seconds.
const nowTs = () => Math.floor(Date.now() / 1000);

module.exports = { noCache, sanitise, escapeHtml, parseBoundedInt, sessId, genFallbackCode, nowTs };
