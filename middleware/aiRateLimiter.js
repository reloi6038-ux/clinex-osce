'use strict';

const { rateLimit } = require('express-rate-limit');
const config = require('../config');

/**
 * AI-specific rate limiter. Protects the shared Gemini free-tier quota
 * from a single client. Limits are per IP (trust proxy is set in app.js).
 */
const aiLimiter = rateLimit({
  windowMs: config.aiRateLimit.windowMs,
  max: config.aiRateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error:
      'AI generation limit reached for this client. Please wait a few minutes before generating another examination.',
    code: 'AI_CLIENT_RATE_LIMIT',
  },
});

module.exports = { aiLimiter };
