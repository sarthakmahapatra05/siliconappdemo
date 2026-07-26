'use strict';
const crypto = require('crypto');

// Factory — returns QR token helpers bound to hmacSecret.
function createQrTokenHelpers({ hmacSecret }) {

  function genNonce() { return crypto.randomBytes(16).toString('hex'); }

  function makeToken(payload) {
    const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig  = crypto.createHmac('sha256', hmacSecret).update(b64).digest('hex');
    return `${b64}.${sig}`;
  }

  function parseToken(str) {
    const parts = str.split('.');
    if (parts.length !== 2) return null;
    const [b64, sig] = parts;
    const expected = crypto.createHmac('sha256', hmacSecret).update(b64).digest('hex');
    try {
      if (!crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(sig, 'hex'))) return null;
      return JSON.parse(Buffer.from(b64, 'base64url').toString());
    } catch { return null; }
  }

  return { genNonce, makeToken, parseToken };
}

module.exports = { createQrTokenHelpers };
