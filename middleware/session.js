'use strict';

const { generateSessionId, isValidSessionId } = require('../utils/session');
const { AppError } = require('../utils/errors');

function extractSession(req) {
  const headerValue = req.get('x-session-id');
  const bodyValue =
    req.body && typeof req.body.sessionId === 'string' ? req.body.sessionId : null;
  return headerValue || bodyValue;
}

/**
 * Anonymous session middleware for generation endpoints.
 * Generates a new UUID if none is provided; echoes it in X-Session-Id.
 */
function anonymousSession(req, res, next) {
  const provided = extractSession(req);
  req.sessionId = isValidSessionId(provided) ? provided.trim() : generateSessionId();
  res.setHeader('X-Session-Id', req.sessionId);
  next();
}

/**
 * Strict session middleware for attempt and session endpoints.
 * Rejects the request when no valid session id is supplied.
 */
function requireSession(req, res, next) {
  const provided = extractSession(req);
  if (!isValidSessionId(provided)) {
    return next(
      new AppError(
        'A valid X-Session-Id header is required for this endpoint.',
        400,
        'SESSION_REQUIRED'
      )
    );
  }
  req.sessionId = provided.trim();
  res.setHeader('X-Session-Id', req.sessionId);
  next();
}

module.exports = { anonymousSession, requireSession };
