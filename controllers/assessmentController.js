'use strict';

const assessmentService = require('../services/assessmentService');

async function assess(req, res, next) {
  try {
    const { specialty, station, answer } = req.body || {};

    if (!station || typeof station !== 'object') {
      return res.status(400).json({
        success: false,
        message: 'station is required and must be an object.'
      });
    }

    if (!Array.isArray(station.tasks) || station.tasks.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'station.tasks must be a non-empty array.'
      });
    }

    const assessment = await assessmentService.assessStation({
      specialty,
      station,
      answer: typeof answer === 'string' ? answer : ''
    });

    return res.status(200).json({
      success: true,
      message: 'Station assessed.',
      data: assessment
    });
  } catch (err) {
    console.error('[AssessmentController] Failed:', err.message);
    next(err);
  }
}

module.exports = { assess };
