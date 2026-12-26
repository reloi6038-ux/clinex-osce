'use strict';

const crypto = require('crypto');

/**
 * Generate a new anonymous session identifier (UUID v4-like).
 * Never linked to any personal data — purely a device-level correlation ID.
 */
function generateSessionId() {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return crypto.randomBytes(16).toString('hex');
}

/**
 * Validate the shape of an anonymous session ID received from a client.
 * Accepts UUID v4 format or a 32-char hex string.
 */
function isValidSessionId(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 64) return false;

  const uuidV4 =
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
  const hex32 = /^[0-9a-fA-F]{32}$/;

  return uuidV4.test(trimmed) || hex32.test(trimmed);
}

module.exports = { generateSessionId, isValidSessionId };
