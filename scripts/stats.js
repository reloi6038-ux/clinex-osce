'use strict';

require('dotenv').config();
const { connectDB, closeDB } = require('../config/database');
const models = require('../models');

async function stats() {
  await connectDB();

  console.log('');
  console.log('=== ClinEx OSCE — Database Stats ===');

  const entries = Object.entries(models);
  for (const [name, Model] of entries) {
    try {
      const count = await Model.countDocuments();
      console.log(`${name.padEnd(28)} ${String(count).padStart(6)} documents`);
    } catch (err) {
      console.log(`${name.padEnd(28)}  ERROR: ${err.message}`);
    }
  }

  console.log('===================================');
  console.log('');

  await closeDB();
}

if (require.main === module) {
  stats().catch((err) => {
    console.error('Stats failed:', err);
    process.exit(1);
  });
}

module.exports = { stats };
