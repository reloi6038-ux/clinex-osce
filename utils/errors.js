'use strict';

/**
 * Application-level error with an HTTP status and machine-readable code.
 * The global error handler maps it directly to the JSON response.
 */
class AppError extends Error {
  constructor(message, statusCode = 500, code = 'APP_ERROR', details = null, retryAfterSeconds = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.retryAfterSeconds = retryAfterSeconds;
    if (Error.captureStackTrace) Error.captureStackTrace(this, AppError);
  }
}

module.exports = { AppError };
