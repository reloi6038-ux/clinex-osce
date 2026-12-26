'use strict';

const crypto = require('crypto');
const config = require('../config');

function timingSafeEqual(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function challenge(req, res) {
  res.set('WWW-Authenticate', 'Basic realm="ClinEx OSCE Admin", charset="UTF-8"');
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }
  return res.status(401).type('text/plain').send('Authentication required.');
}

function adminAuth(req, res, next) {
  const { username, password } = config.admin;

  if (!username || !password) {
    const msg =
      'Admin access is not configured. Set ADMIN_USERNAME and ADMIN_PASSWORD in .env.';
    if (req.originalUrl.startsWith('/api/')) {
      return res.status(503).json({ success: false, message: msg });
    }
    return res.status(503).type('text/plain').send(msg);
  }

  const header = req.headers.authorization || '';
  if (!header.startsWith('Basic ')) {
    return challenge(req, res);
  }

  let decoded;
  try {
    decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  } catch (_) {
    return challenge(req, res);
  }

  const sep = decoded.indexOf(':');
  if (sep === -1) return challenge(req, res);

  const user = decoded.slice(0, sep);
  const pass = decoded.slice(sep + 1);

  const userOk = timingSafeEqual(user, username);
  const passOk = timingSafeEqual(pass, password);

  if (!userOk || !passOk) {
    return challenge(req, res);
  }

  res.set('Cache-Control', 'no-store');
  next();
}

module.exports = adminAuth;
