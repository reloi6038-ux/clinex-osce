'use strict';

const { ExaminationAttempt } = require('../models');
const { AppError } = require('../utils/errors');
const {
  computeDeadline,
  remainingSeconds,
  isExpired,
  computeTimeSpentSeconds,
} = require('../utils/timer');

const RETENTION_DAYS = 30;

function retentionDate() {
  return new Date(Date.now() + RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

function normaliseAnswers(answers) {
  return {
    historyFindings: answers && answers.historyFindings ? answers.historyFindings : '',
    examinationFindings: answers && answers.examinationFindings ? answers.examinationFindings : '',
    differentialDiagnosis: answers && answers.differentialDiagnosis ? answers.differentialDiagnosis : '',
    investigations: answers && answers.investigations ? answers.investigations : '',
    management: answers && answers.management ? answers.management : '',
    freeText: answers && answers.freeText ? answers.freeText : '',
  };
}

/**
 * Create a new attempt for a station.
 */
async function createAttempt({ examination, station, sessionId }) {
  const now = new Date();
  const deadlineAt = computeDeadline(now, station.durationMinutes);

  return ExaminationAttempt.create({
    anonymousSessionId: sessionId,
    examination: examination._id,
    station: station._id,
    stationTitle: station.title,
    specialtyName: station.specialty,
    durationSeconds: station.durationMinutes * 60,
    startedAt: now,
    deadlineAt,
    status: 'in-progress',
    retentionExpiresAt: retentionDate(),
  });
}

/**
 * Finalise an attempt (manual submit or auto-submit on expiry).
 * Merges any supplied answers/notes before saving.
 */
async function finaliseAttempt(attempt, { autoSubmitted = false, answers = null, notes = null } = {}) {
  if (attempt.status !== 'in-progress') {
    throw new AppError('This attempt has already been finalised.', 409, 'ATTEMPT_NOT_IN_PROGRESS');
  }

  const now = new Date();
  const expired = isExpired(attempt.deadlineAt, now);
  const wasAuto = autoSubmitted || expired;
  const submittedAt = wasAuto ? attempt.deadlineAt : now;

  if (answers) {
    attempt.candidateAnswers = normaliseAnswers({ ...attempt.candidateAnswers.toObject(), ...answers });
  }
  if (typeof notes === 'string') {
    attempt.candidateNotes = notes;
  }

  attempt.status = 'submitted';
  attempt.submittedAt = submittedAt;
  attempt.timeSpentSeconds = computeTimeSpentSeconds(
    attempt.startedAt,
    submittedAt,
    attempt.durationSeconds
  );
  attempt.autoSubmitted = wasAuto;

  await attempt.save();
  return attempt;
}

/**
 * Autosave progress while the attempt is in-progress and not expired.
 */
async function saveProgress(attempt, { answers = {}, notes } = {}) {
  if (attempt.status !== 'in-progress') {
    throw new AppError(
      'This attempt is no longer in progress and cannot be modified.',
      409,
      'ATTEMPT_NOT_IN_PROGRESS'
    );
  }

  if (isExpired(attempt.deadlineAt)) {
    throw new AppError(
      'The station timer has expired. Submit to finalise the attempt.',
      409,
      'ATTEMPT_EXPIRED'
    );
  }

  if (Object.keys(answers).length > 0) {
    attempt.candidateAnswers = normaliseAnswers({ ...attempt.candidateAnswers.toObject(), ...answers });
    attempt.markModified('candidateAnswers');
  }

  if (typeof notes === 'string') {
    attempt.candidateNotes = notes;
  }

  await attempt.save();
  return attempt;
}

/**
 * Mark an attempt abandoned (candidate left without submitting).
 */
async function abandonAttempt(attempt) {
  if (attempt.status !== 'in-progress') {
    return attempt;
  }
  attempt.status = 'abandoned';
  await attempt.save();
  return attempt;
}

/**
 * Full attempt view for API responses.
 */
function attemptView(attempt, station) {
  const remaining = remainingSeconds(attempt.deadlineAt);
  const { candidateStationView } = require('../utils/views');

  return {
    id: String(attempt._id),
    examinationId: attempt.examination ? String(attempt.examination) : null,
    stationId: String(attempt.station && attempt.station._id ? attempt.station._id : attempt.station),
    stationTitle: attempt.stationTitle,
    specialtyName: attempt.specialtyName,
    status: attempt.status,
    startedAt: attempt.startedAt,
    deadlineAt: attempt.deadlineAt,
    submittedAt: attempt.submittedAt,
    autoSubmitted: attempt.autoSubmitted,
    durationSeconds: attempt.durationSeconds,
    timeSpentSeconds: attempt.timeSpentSeconds,
    remainingSeconds: remaining,
    expired: remaining === 0 && attempt.status === 'in-progress',
    candidateAnswers: attempt.candidateAnswers,
    candidateNotes: attempt.candidateNotes,
    station: station ? candidateStationView(station, false) : undefined,
    assessmentPending: attempt.status === 'submitted' && !attempt.assessmentResult,
  };
}

module.exports = {
  createAttempt,
  finaliseAttempt,
  saveProgress,
  abandonAttempt,
  attemptView,
};
