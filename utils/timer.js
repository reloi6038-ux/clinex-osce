'use strict';

/**
 * Compute the submission deadline for an attempt.
 */
function computeDeadline(startedAt, durationMinutes) {
  const start = startedAt instanceof Date ? startedAt : new Date(startedAt);
  return new Date(start.getTime() + durationMinutes * 60 * 1000);
}

/**
 * Seconds remaining before the deadline (never negative).
 */
function remainingSeconds(deadlineAt, now = new Date()) {
  const deadline = deadlineAt instanceof Date ? deadlineAt : new Date(deadlineAt);
  return Math.max(0, Math.floor((deadline.getTime() - now.getTime()) / 1000));
}

/**
 * True when now is at or past the deadline.
 */
function isExpired(deadlineAt, now = new Date()) {
  const deadline = deadlineAt instanceof Date ? deadlineAt : new Date(deadlineAt);
  return now.getTime() >= deadline.getTime();
}

/**
 * Seconds actually spent, capped at the configured duration and floored at 0.
 */
function computeTimeSpentSeconds(startedAt, submittedAt, durationSeconds) {
  const start = startedAt instanceof Date ? startedAt : new Date(startedAt);
  const end = submittedAt instanceof Date ? submittedAt : new Date(submittedAt);
  const raw = Math.floor((end.getTime() - start.getTime()) / 1000);
  return Math.max(0, Math.min(raw, durationSeconds || raw));
}

module.exports = {
  computeDeadline,
  remainingSeconds,
  isExpired,
  computeTimeSpentSeconds,
};
