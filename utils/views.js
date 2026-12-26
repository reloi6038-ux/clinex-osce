'use strict';

/**
 * Candidate-facing view of a station. The answer key is included
 * only when includeAnswerKey is true.
 */
function candidateStationView(station, includeAnswerKey = false) {
  const view = {
    id: String(station._id),
    order: station.order,
    title: station.title,
    specialty: station.specialty,
    format: station.format,
    difficulty: station.difficulty,
    durationMinutes: station.durationMinutes,
    scenario: station.scenario,
    patientDemographics: station.patientDemographics,
    presentingComplaint: station.presentingComplaint,
    medicalHistory: station.medicalHistory,
    vitalSigns: station.vitalSigns,
    clinicalFindings: station.clinicalFindings,
    candidateInstructions: station.candidateInstructions,
    tasks: station.tasks,
    questions: station.questions,
    totalMarks: station.totalMarks,
    passMark: station.markingScheme ? station.markingScheme.passMark : null,
    learningObjectives: station.learningObjectives,
  };

  if (includeAnswerKey) {
    view.assessmentChecklist = station.assessmentChecklist;
    view.markingScheme = station.markingScheme;
    view.modelAnswers = station.modelAnswers;
    view.examinerGuidance = station.examinerGuidance;
  }

  return view;
}

/**
 * Compact summary of an attempt for session listings.
 */
function attemptSummaryView(attempt) {
  return {
    id: String(attempt._id),
    examinationId: attempt.examination ? String(attempt.examination) : null,
    stationId: String(attempt.station),
    stationTitle: attempt.stationTitle,
    specialtyName: attempt.specialtyName,
    status: attempt.status,
    startedAt: attempt.startedAt,
    deadlineAt: attempt.deadlineAt,
    submittedAt: attempt.submittedAt,
    autoSubmitted: attempt.autoSubmitted,
    timeSpentSeconds: attempt.timeSpentSeconds,
    createdAt: attempt.createdAt,
  };
}

module.exports = { candidateStationView, attemptSummaryView };
