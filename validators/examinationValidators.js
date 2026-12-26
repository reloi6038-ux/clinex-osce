'use strict';

const config = require('../config');

const DIFFICULTIES = ['easy', 'medium', 'hard'];
const STATION_DURATIONS = [5, 8, 10, 12, 15];

const EXAM_FORMATS = [
  'history-taking',
  'physical-examination',
  'clinical-communication',
  'diagnostic-interpretation',
  'emergency-management',
  'clinical-procedures',
  'patient-counselling',
  'clinical-reasoning',
  'prescription-writing',
  'medication-safety',
];

/**
 * Validate and coerce the POST /api/examinations/generate body.
 * Returns { errors: string[], value: object }.
 */
function validateGenerateRequest(body = {}) {
  const errors = [];
  const value = {};

  const specialty = typeof body.specialty === 'string' ? body.specialty.trim().toLowerCase() : '';
  if (!specialty) errors.push('specialty is required (send the specialty slug, e.g. "general-medicine").');
  value.specialty = specialty;

  const difficulty = body.difficulty === undefined ? 'medium' : String(body.difficulty).trim().toLowerCase();
  if (!DIFFICULTIES.includes(difficulty)) {
    errors.push(`difficulty must be one of: ${DIFFICULTIES.join(', ')}.`);
  }
  value.difficulty = difficulty;

  const format = body.format === undefined || body.format === null ? null : String(body.format).trim().toLowerCase();
  if (format !== null && !EXAM_FORMATS.includes(format)) {
    errors.push(`format must be one of: ${EXAM_FORMATS.join(', ')}.`);
  }
  value.format = format;

  const stationCount = body.stationCount === undefined ? 1 : Number(body.stationCount);
  if (
    !Number.isInteger(stationCount) ||
    stationCount < 1 ||
    stationCount > config.ai.maxStationsPerExamination
  ) {
    errors.push(`stationCount must be an integer between 1 and ${config.ai.maxStationsPerExamination}.`);
  }
  value.stationCount = stationCount;

  const duration =
    body.stationDurationMinutes === undefined ? 10 : Number(body.stationDurationMinutes);
  if (!Number.isInteger(duration) || !STATION_DURATIONS.includes(duration)) {
    errors.push(`stationDurationMinutes must be one of: ${STATION_DURATIONS.join(', ')}.`);
  }
  value.stationDurationMinutes = duration;

  return { errors, value };
}

module.exports = { DIFFICULTIES, STATION_DURATIONS, EXAM_FORMATS, validateGenerateRequest };
