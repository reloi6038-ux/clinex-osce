'use strict';

const config = require('../config');
const { getDBStatus } = require('../config/database');
const { success } = require('../utils/apiResponse');

/**
 * GET /api/health
 * Returns application and MongoDB connection status.
 * HTTP 200 when the database is connected; HTTP 503 otherwise.
 */
function health(req, res) {
  const db = getDBStatus();
  const isHealthy = db.readyState === 1;

  return success(
    res,
    {
      app: config.appName,
      version: config.version,
      environment: config.env,
      database: db,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    isHealthy ? 200 : 503
  );
}

module.exports = { health };
