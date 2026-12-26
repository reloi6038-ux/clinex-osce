'use strict';

const { isValidSessionId } = require('../utils/session');
const { AppError } = require('../utils/errors');
const { ExaminationAttempt } = require('../models');

/**
 * Validate the :sessionId URL parameter and set req.sessionId from it.
 * If an X-Session-Id header is also present and differs, reject with 403
 * to prevent accidental cross-session access.
 */
function requireValidSessionParam(req, res, next) {
  const { sessionId } = req.params;

  if (!isValidSessionId(sessionId)) {
    return next(new AppError('Invalid session identifier.', 400, 'INVALID_SESSION_ID'));
  }

  const headerValue = req.get('x-session-id');
  if (headerValue && headerValue.trim() !== sessionId.trim()) {
    return next(
      new AppError(
        'Session mismatch: the X-Session-Id header does not match the session in the URL.',
        403,
        'SESSION_MISMATCH'
      )
    );
  }

  req.sessionId = sessionId.trim();
  next();
}

/**
 * Load an attempt by :attemptId and verify it belongs to req.sessionId.
 * Attaches req.attempt (with station populated). Returns 404 if not found
 * or not owned — never 403, to avoid leaking the existence of other sessions.
 */
async function attemptOwnership(req, res, next) {
  try {
    const { attemptId } = req.params;

    if (!attemptId) {
      return next(new AppError('Attempt id is required.', 400, 'MISSING_ATTEMPT_ID'));
    }

    const attempt = await ExaminationAttempt.findById(attemptId).populate('station');

    if (!attempt || attempt.anonymousSessionId !== req.sessionId) {
      return next(new AppError('Attempt not found.', 404, 'ATTEMPT_NOT_FOUND'));
    }

    req.attempt = attempt;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { requireValidSessionParam, attemptOwnership };
