'use strict';

const ANSWER_FIELDS = [
  'historyFindings',
  'examinationFindings',
  'differentialDiagnosis',
  'investigations',
  'management',
  'freeText',
];

const MAX_ANSWER_LENGTH = 10000;
const MAX_NOTES_LENGTH = 20000;

/**
 * Validate the PATCH /submit body. Both endpoints accept the same shape:
 *   { answers?: { historyFindings?, ... }, notes?: string }
 * All fields are optional; the client may have autosaved earlier.
 */
function validateAttemptBody(body = {}) {
  const errors = [];
  const value = { answers: {}, notes: undefined };

  if (body.answers !== undefined) {
    if (body.answers === null || typeof body.answers !== 'object' || Array.isArray(body.answers)) {
      errors.push('answers must be an object.');
    } else {
      for (const field of ANSWER_FIELDS) {
        if (body.answers[field] === undefined) continue;
        if (typeof body.answers[field] !== 'string') {
          errors.push(`answers.${field} must be a string.`);
        } else if (body.answers[field].length > MAX_ANSWER_LENGTH) {
          errors.push(`answers.${field} exceeds the ${MAX_ANSWER_LENGTH} character limit.`);
        } else {
          value.answers[field] = body.answers[field];
        }
      }
    }
  }

  if (body.notes !== undefined) {
    if (typeof body.notes !== 'string') {
      errors.push('notes must be a string.');
    } else if (body.notes.length > MAX_NOTES_LENGTH) {
      errors.push(`notes exceeds the ${MAX_NOTES_LENGTH} character limit.`);
    } else {
      value.notes = body.notes;
    }
  }

  return { errors, value };
}

module.exports = {
  ANSWER_FIELDS,
  MAX_ANSWER_LENGTH,
  MAX_NOTES_LENGTH,
  validateAttemptBody,
};
