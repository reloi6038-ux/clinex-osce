'use strict';

const geminiService = require('../services/geminiService');

async function generateStations(req, res, next) {
  try {
    const { specialty, count, difficulty } = req.body || {};

    if (!specialty || typeof specialty !== 'string' || !specialty.trim()) {
      return res.status(400).json({
        success: false,
        message: 'A specialty is required.'
      });
    }

    const stations = await geminiService.generateStations({
      specialty: specialty.trim(),
      count: count || 3,
      difficulty: difficulty || 'Moderate'
    });

    return res.status(200).json({
      success: true,
      message: `Generated ${stations.length} station(s)`,
      data: stations
    });
  } catch (err) {
    console.error('[ExamController] Generation failed:', err.message);
    next(err);
  }
}

module.exports = { generateStations };
