'use strict';

const mongoose = require('mongoose');
const config = require('../config');
const { getRecent } = require('../middleware/requestLog');

async function getStats(req, res) {
  const conn = mongoose.connection;

  let collections = [];
  if (conn.readyState === 1 && conn.db) {
    try {
      const cols = await conn.db.listCollections().toArray();
      collections = await Promise.all(
        cols.map(async (col) => {
          let count = 0;
          try {
            count = await conn.db.collection(col.name).estimatedDocumentCount();
          } catch (_) { /* ignore */ }
          return { name: col.name, count };
        })
      );
      collections.sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name)
      );
    } catch (err) {
      console.warn('[Admin] Could not list collections:', err.message);
    }
  }

  return res.status(200).json({
    success: true,
    data: {
      system: {
        app: config.appName,
        version: config.version,
        env: config.env,
        uptimeSeconds: Math.floor(process.uptime()),
        nodeVersion: process.version,
        platform: process.platform,
        memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024)
      },
      database: {
        connected: conn.readyState === 1,
        state: conn.readyState,
        name: conn.name || config.mongo.dbName,
        collections
      },
      services: {
        geminiConfigured: Boolean(config.gemini.apiKey),
        geminiModel: config.gemini.apiKey ? config.gemini.model : null,
        adminConfigured: Boolean(config.admin.username && config.admin.password),
        rateLimitMax: config.rateLimit.max,
        rateLimitWindowMs: config.rateLimit.windowMs
      }
    }
  });
}

function getRequests(req, res) {
  const limit = Math.max(10, Math.min(200, parseInt(req.query.limit, 10) || 50));
  return res.status(200).json({ success: true, data: getRecent(limit) });
}

function getConfig(req, res) {
  return res.status(200).json({
    success: true,
    data: {
      app: config.appName,
      version: config.version,
      env: config.env,
      port: config.port,
      appUrl: config.appUrl,
      bodyLimit: config.bodyLimit,
      rateLimit: {
        max: config.rateLimit.max,
        windowMs: config.rateLimit.windowMs
      },
      gemini: {
        configured: Boolean(config.gemini.apiKey),
        model: config.gemini.apiKey ? config.gemini.model : '(not configured)',
        timeoutMs: config.gemini.timeoutMs,
        maxRetries: config.gemini.maxRetries
      },
      certificate: {
        signatoryName: config.certificate.signatoryName,
        signatoryTitle: config.certificate.signatoryTitle
      }
    }
  });
}

module.exports = { getStats, getRequests, getConfig };
