'use strict';

require('dotenv').config();

const parseIntSafe = (value, fallback) => {
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
};

const parseFloatSafe = (value, fallback) => {
  const parsed = parseFloat(value);
  return Number.isNaN(parsed) ? fallback : parsed;
};

const config = {
  appName: 'ClinEx OSCE',
  version: require('../package.json').version,

  env: process.env.NODE_ENV || 'development',
  port: parseIntSafe(process.env.PORT, 3000),
  appUrl: process.env.APP_URL || 'http://localhost:3000',

  mongo: {
    uri: process.env.MONGODB_URI || '',
    dbName: process.env.MONGODB_DB_NAME || 'clinex_osce',
    maxPoolSize: parseIntSafe(process.env.MONGODB_MAX_POOL_SIZE, 10),
    minPoolSize: parseIntSafe(process.env.MONGODB_MIN_POOL_SIZE, 2),
    serverSelectionTimeoutMS: parseIntSafe(process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS, 10000),
    socketTimeoutMS: parseIntSafe(process.env.MONGODB_SOCKET_TIMEOUT_MS, 45000),
    heartbeatFrequencyMS: parseIntSafe(process.env.MONGODB_HEARTBEAT_FREQUENCY_MS, 10000),
    maxRetries: parseIntSafe(process.env.MONGODB_MAX_RETRIES, 3),
    retryDelayMs: parseIntSafe(process.env.MONGODB_RETRY_DELAY_MS, 2000),
  },

  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    // Tried in order when the primary model returns 404 / 429 / 5xx.
    // Confirm which models your key can use at https://aistudio.google.com/rate-limit
    fallbackModels: (process.env.GEMINI_FALLBACK_MODELS || 'gemini-3.1-flash-lite,gemini-3.6-flash,gemini-3.8-flash')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean),
    timeoutMs: parseIntSafe(process.env.GEMINI_TIMEOUT_MS, 60000),
    maxRetries: parseIntSafe(process.env.GEMINI_MAX_RETRIES, 2),
    temperature: parseFloatSafe(process.env.GEMINI_TEMPERATURE, 0.9),
    maxOutputTokens: parseIntSafe(process.env.GEMINI_MAX_OUTPUT_TOKENS, 8192),
    requestDelayMs: parseIntSafe(process.env.GEMINI_REQUEST_DELAY_MS, 1200),
  },

  ai: {
    maxStationsPerExamination: parseIntSafe(process.env.MAX_STATIONS_PER_EXAM, 10),
    cacheTtlMs: parseIntSafe(process.env.AI_CACHE_TTL_MS, 3 * 60 * 60 * 1000),
    cacheMaxEntries: parseIntSafe(process.env.AI_CACHE_MAX_ENTRIES, 50),
  },

  aiRateLimit: {
    windowMs: parseIntSafe(process.env.AI_RATE_LIMIT_WINDOW_MS, 10 * 60 * 1000),
    max: parseIntSafe(process.env.AI_RATE_LIMIT_MAX, 20),
  },

  patient: {
    maxTurns: parseIntSafe(process.env.PATIENT_MAX_TURNS, 30),
    maxMessageLength: parseIntSafe(process.env.PATIENT_MAX_MESSAGE_LENGTH, 2000),
    maxResponseWords: parseIntSafe(process.env.PATIENT_MAX_RESPONSE_WORDS, 80),
    temperature: parseFloatSafe(process.env.PATIENT_TEMPERATURE, 0.8),
    maxOutputTokens: parseIntSafe(process.env.PATIENT_MAX_OUTPUT_TOKENS, 500),
  },

  admin: {
    username: process.env.ADMIN_USERNAME || '',
    password: process.env.ADMIN_PASSWORD || '',
  },

  rateLimit: {
    windowMs: parseIntSafe(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    max: parseIntSafe(process.env.RATE_LIMIT_MAX, 300),
  },

  certificate: {
    signatoryName: process.env.CERT_SIGNATORY_NAME || 'Kelvin Ikpeni',
    signatoryTitle: process.env.CERT_SIGNATORY_TITLE || 'Authorized Signatory',
    signatureAsset: process.env.CERT_SIGNATURE_ASSET || '',
  },

  bodyLimit: process.env.BODY_LIMIT || '1mb',
};

module.exports = config;
