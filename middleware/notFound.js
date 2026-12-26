'use strict';

const { error } = require('../utils/apiResponse');

/**
 * 404 handler for unknown API routes.
 * Registered after all API routes but before the global error handler.
 */
function notFound(req, res) {
  return error(
    res,
    `Route not found: ${req.method} ${req.originalUrl}`,
    404
  );
}

module.exports = notFound;
