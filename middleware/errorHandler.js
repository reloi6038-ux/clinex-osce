'use strict';

const config = require('../config');

/**
 * Global error handler. Must be registered last in app.js.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const statusCode = err.statusCode || err.status || 500;

  const message =
    config.env === 'production' && statusCode >= 500 && !err.statusCode
      ? 'An unexpected error occurred.'
      : err.message || 'Internal server error.';

  console.error(`[Error] ${req.method} ${req.originalUrl} -> ${statusCode} ${err.code || ''}: ${err.message}`);

  if (config.env !== 'production' && !err.statusCode) {
    console.error(err.stack);
  }

  if (err.retryAfterSeconds) {
    res.setHeader('Retry-After', String(err.retryAfterSeconds));
  }

  const payload = { success: false, error: message };
  if (err.code) payload.code = err.code;
  if (err.details) payload.details = err.details;

  return res.status(statusCode).json(payload);
}

module.exports = errorHandler;
