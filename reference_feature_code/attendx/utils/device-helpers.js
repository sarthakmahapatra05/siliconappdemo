'use strict';
const crypto = require('crypto');

// Factory — returns device helpers bound to hmacSecret and isSecure.
function createDeviceHelpers({ hmacSecret, isSecure, parseCookies }) {

  function clientIp(req) {
    return req.ip
      || (req.headers['x-forwarded-for'] || '').split(',')[0].trim()
      || 'unknown';
  }

  function hashIp(ip) {
    return crypto.createHash('sha256').update(ip + hmacSecret).digest('hex').slice(0, 16);
  }

  // SECURITY: Only read device ID from the HttpOnly server-set cookie.
  // The X-AttendX-Device-Id request header is client-controllable — never read it.
  function readDeviceId(req) {
    const raw = parseCookies(req).attendx_device_id;
    if (typeof raw !== 'string' || !raw) return null;
    const id = raw.trim();
    return /^[A-Za-z0-9_-]{12,120}$/.test(id) ? id : null;
  }

  function ensureDeviceCookie(req, res) {
    const existing = parseCookies(req).attendx_device_id;
    if (typeof existing === 'string' && /^[A-Za-z0-9_-]{12,120}$/.test(existing.trim())) return;
    const deviceId   = crypto.randomBytes(24).toString('base64url');
    const securePart = isSecure ? '; Secure' : '';
    // Append without overwriting the auth cookie on the same response.
    const prev = res.getHeader('Set-Cookie') || [];
    const arr  = Array.isArray(prev) ? prev : [prev].filter(Boolean);
    arr.push(
      `attendx_device_id=${encodeURIComponent(deviceId)}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax${securePart}`
    );
    res.setHeader('Set-Cookie', arr);
  }

  function deviceBindingKey(req) {
    const deviceId = readDeviceId(req);
    if (deviceId) {
      return crypto.createHash('sha256')
        .update(`dev:${deviceId}:${hmacSecret}`)
        .digest('hex')
        .slice(0, 16);
    }
    return hashIp(clientIp(req));
  }

  return { clientIp, hashIp, readDeviceId, ensureDeviceCookie, deviceBindingKey };
}

module.exports = { createDeviceHelpers };
