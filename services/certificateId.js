'use strict';

const crypto = require('crypto');
const { Certificate } = require('../models');

/**
 * Generate a unique certificate ID: CLX-YYYY-XXXXXXXX (8 hex chars, uppercase).
 * Checks DB for collision and retries up to 10 times.
 */
async function generateUniqueCertificateId() {
  const year = new Date().getFullYear();

  for (let i = 0; i < 10; i += 1) {
    const id = `CLX-${year}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const exists = await Certificate.exists({ certificateId: id });
    if (!exists) return id;
  }

  throw new Error('Could not generate unique certificate ID after 10 attempts.');
}

module.exports = { generateUniqueCertificateId };
