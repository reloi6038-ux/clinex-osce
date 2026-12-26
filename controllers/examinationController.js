'use strict';

const config = require('../config');
const { Specialty, Examination, ExaminationAttempt } = require('../models');
const { success, error } = require('../utils/apiResponse');
const { candidateStationView } = require('../utils/views');
const {
  validateGenerateRequest,
  DIFFICULTIES,
  STATION_DURATIONS,
  EXAM_FORMATS,
} = require('../validators/examinationValidators');
const { generateExamination } = require('../services/examinationGenerator');

/**
 * GET /api/examinations/options
 */
async function options(req, res, next) {
  try {
    const specialties = await Specialty.find({ isActive: true })
      .sort({ displayOrder: 1 })
      .select('name slug description category availableFormats icon color')
      .lean();

    return success(res, {
      specialties,
      difficulties: DIFFICULTIES,
      formats: EXAM_FORMATS,
      stationDurations: STATION_DURATIONS,
      limits: {
        maxStationsPerExamination: config.ai.maxStationsPerExamination,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/examinations/generate
 */
async function generate(req, res, next) {
  try {
    const { errors, value } = validateGenerateRequest(req.body || {});
    if (errors.length > 0) {
      return error(res, errors[0], 400, errors);
    }

    const specialtyDoc = await Specialty.findOne({ slug: value.specialty, isActive: true });
    if (!specialtyDoc) {
      return error(
        res,
        `Unknown or inactive specialty "${value.specialty}". Call GET /api/examinations/options for the list.`,
        404
      );
    }

    const allowedFormats =
      Array.isArray(specialtyDoc.availableFormats) && specialtyDoc.availableFormats.length > 0
        ? specialtyDoc.availableFormats
        : EXAM_FORMATS;

    const format = value.format || allowedFormats[0];

    if (!allowedFormats.includes(format)) {
      return error(
        res,
        `Format "${format}" is not available for ${specialtyDoc.name}. Available formats: ${allowedFormats.join(', ')}.`,
        400
      );
    }

    const includeAnswerKey = Boolean(req.body && req.body.includeAnswerKey === true);

    const { examination, stations, source } = await generateExamination({
      specialtyDoc,
      difficulty: value.difficulty,
      format,
      stationCount: value.stationCount,
      stationDurationMinutes: value.stationDurationMinutes,
      anonymousSessionId: req.sessionId,
    });

    return success(
      res,
      {
        examinationId: String(examination._id),
        sessionId: req.sessionId,
        specialty: { slug: specialtyDoc.slug, name: specialtyDoc.name },
        difficulty: examination.difficulty,
        format: examination.format,
        stationCount: examination.stationCount,
        stationDurationMinutes: examination.stationDurationMinutes,
        source,
        answerKeyIncluded: includeAnswerKey,
        generation: examination.generationMeta,
        stations: stations.map((station) => candidateStationView(station, includeAnswerKey)),
      },
      201
    );
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/examinations/:examinationId
 * Returns the examination with candidate-facing station content and
 * a summary of this session's attempts per station.
 */
async function getExamination(req, res, next) {
  try {
    const { examinationId } = req.params;

    const examination = await Examination.findById(examinationId).populate({
      path: 'stations',
      options: { sort: { order: 1 } },
    });

    if (!examination || examination.anonymousSessionId !== req.sessionId) {
      return error(res, 'Examination not found.', 404, 'EXAMINATION_NOT_FOUND');
    }

    const attempts = await ExaminationAttempt.find({
      anonymousSessionId: req.sessionId,
      examination: examination._id,
    })
      .select('station status startedAt submittedAt autoSubmitted timeSpentSeconds')
      .lean();

    const attemptByStation = new Map(attempts.map((a) => [String(a.station), a]));

    return success(res, {
      examinationId: String(examination._id),
      sessionId: req.sessionId,
      specialtyName: examination.specialtyName,
      difficulty: examination.difficulty,
      format: examination.format,
      stationCount: examination.stationCount,
      stationDurationMinutes: examination.stationDurationMinutes,
      status: examination.status,
      createdAt: examination.createdAt,
      expiresAt: examination.expiresAt,
      stations: examination.stations.map((station) => ({
        ...candidateStationView(station, false),
        latestAttempt: attemptByStation.get(String(station._id)) || null,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { generate, options, getExamination };
