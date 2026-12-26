'use strict';

const config = require('../config');

/**
 * Small in-memory TTL cache for reusable generated content.
 * Resets on restart and is per-instance (acceptable for anonymous practice content).
 */
const store = new Map();

function get(key) {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  return entry.value;
}

function set(key, value, ttlMs = config.ai.cacheTtlMs) {
  if (store.size >= config.ai.cacheMaxEntries && !store.has(key)) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) store.delete(oldestKey);
  }
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function stats() {
  return {
    entries: store.size,
    maxEntries: config.ai.cacheMaxEntries,
    ttlMs: config.ai.cacheTtlMs,
  };
}

function clear() {
  store.clear();
}

module.exports = { get, set, stats, clear };
