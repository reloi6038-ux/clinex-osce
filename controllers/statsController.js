'use strict';

const mongoose = require('mongoose');
const Specialty = require('../models/Specialty');
const Attempt = require('../models/Attempt');
const Certificate = require('../models/Certificate');

const EMPTY = {
  specialties: 22,      // fallback to seed count
  stationsGenerated: 0,
  examsCompleted: 0,
  certificatesIssued: 0,
  databaseConnected: false
};

async function getPublicStats(req, res) {
  // Fast-fail: if DB is not connected, respond immediately with fallback
  if (mongoose.connection.readyState !== 1) {
    return res.status(200).json({
      success: true,
      data: { ...EMPTY, timestamp: new Date().toISOString() }
    });
  }

  try {
    const [specialties, examsCompleted, certificates, stationsAgg] = await Promise.all([
      Specialty.countDocuments({ active: true }),
      Attempt.countDocuments({ status: 'completed' }),
      Certificate.countDocuments(),
      Attempt.aggregate([
        { $project: { count: { $size: { $ifNull: ['$stations', []] } } } },
        { $group: { _id: null, total: { $sum: '$count' } } }
      ])
    ]);

    const stationsGenerated =
      stationsAgg.length && stationsAgg[0].total ? stationsAgg[0].total : 0;

    return res.status(200).json({
      success: true,
      data: {
        specialties: specialties || 22,
        stationsGenerated,
        examsCompleted,
        certificatesIssued: certificates,
        databaseConnected: true,
        timestamp: new Date().toISOString()
      }
    });
  } catch (err) {
    console.error('[StatsController] Failed:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load statistics.'
    });
  }
}

module.exports = { getPublicStats };
