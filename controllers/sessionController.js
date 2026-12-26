'use strict';

const { Examination, ExaminationAttempt, AssessmentResult } = require('../models');
const { success } = require('../utils/apiResponse');
const { attemptSummaryView } = require('../utils/views');

/**
 * GET /api/sessions/:sessionId/examinations
 */
async function listExaminations(req, res, next) {
  try {
    const examinations = await Examination.find({
      anonymousSessionId: req.sessionId,
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return success(res, {
      sessionId: req.sessionId,
      examinations: examinations.map((exam) => ({
        id: String(exam._id),
        specialtyName: exam.specialtyName,
        difficulty: exam.difficulty,
        format: exam.format,
        stationCount: exam.stationCount,
        stationDurationMinutes: exam.stationDurationMinutes,
        status: exam.status,
        createdAt: exam.createdAt,
        expiresAt: exam.expiresAt,
        stationIds: (exam.stations || []).map(String),
      })),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/sessions/:sessionId/attempts
 */
async function listAttempts(req, res, next) {
  try {
    const attempts = await ExaminationAttempt.find({
      anonymousSessionId: req.sessionId,
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return success(res, {
      sessionId: req.sessionId,
      attempts: attempts.map(attemptSummaryView),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/sessions/:sessionId/assessments
 * Compact list of assessments for the session (Phase 12 uses this).
 */
async function listAssessments(req, res, next) {
  try {
    const assessments = await AssessmentResult.find({
      anonymousSessionId: req.sessionId,
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .select('attempt station stationTitle specialtyName totalMarks maxMarks percentage classification createdAt')
      .lean();

    return success(res, {
      sessionId: req.sessionId,
      assessments: assessments.map((a) => ({
        id: String(a._id),
        attemptId: String(a.attempt),
        stationId: String(a.station),
        stationTitle: a.stationTitle,
        specialtyName: a.specialtyName,
        totalMarks: a.totalMarks,
        maxMarks: a.maxMarks,
        percentage: a.percentage,
        classification: a.classification,
        createdAt: a.createdAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { listExaminations, listAttempts, listAssessments };
