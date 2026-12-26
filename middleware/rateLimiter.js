'use strict';

const { rateLimit } = require('express-rate-limit');
const config = require('../config');

/**
 * Global API rate limiter.
 * Uses the named export (default export is deprecated in express-rate-limit v7+).
 */
const apiLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many requests. Please slow down and try again shortly.',
  },
});

module.exports = { apiLimiter };
