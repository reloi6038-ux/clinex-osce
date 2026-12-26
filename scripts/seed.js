'use strict';

/*
 * Manual seed script for ClinEx OSCE.
 * The server also seeds automatically on boot (server.js → seedService).
 * Use this only when you need to re-seed without restarting the server:
 *   node scripts/seed.js
 */

require('dotenv').config();
const mongoose = require('mongoose');
const config = require('../config');
const { seedSpecialties } = require('../services/seedService');

(async () => {
  try {
    console.log('[seed] Connecting to MongoDB…');
    await mongoose.connect(config.mongo.uri, { dbName: config.mongo.dbName });
    console.log('[seed] Connected to', config.mongo.dbName);

    const result = await seedSpecialties();
    console.log('[seed] Result:', JSON.stringify(result));
  } catch (err) {
    console.error('[seed] Failed:', err.message);
    process.exitCode = 1;
  } finally {
    try { await mongoose.disconnect(); } catch (_) {}
    console.log('[seed] Done.');
  }
})();
