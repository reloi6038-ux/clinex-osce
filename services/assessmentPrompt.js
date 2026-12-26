'use strict';

const { AppError } = require('../utils/errors');

function formatDemographics(demo) {
  if (!demo) return '(not provided)';
  const parts = [];
  if (demo.name) parts.push(demo.name);
  if (demo.age) parts.push(`${demo.age} years`);
  if (demo.gender) parts.push(demo.gender);
  if (demo.occupation) parts.push(demo.occupation);
  return parts.join(', ') || '(not provided)';
}

function formatVitalSigns(vitals) {
  if (!vitals) return '(not provided)';
  const entries = [
    ['Blood pressure', vitals.bloodPressure],
    ['Heart rate', vitals.heartRate],
    ['Respiratory rate', vitals.respiratoryRate],
    ['Temperature', vitals.temperature],
    ['Oxygen saturation', vitals.oxygenSaturation],
    ['Blood glucose', vitals.bloodGlucose],
  ].filter(([, v]) => v && v !== 'Not recorded');
  if (entries.length === 0) return '(not provided)';
  return entries.map(([k, v]) => `${k}: ${v}`).join('; ');
}

function buildGradingPrompt({ attempt, station }) {
  const checklist = station.assessmentChecklist;

  if (!Array.isArray(checklist) || checklist.length === 0) {
    throw new AppError(
      'Station has no assessment checklist — cannot grade.',
      500,
      'STATION_NO_CHECKLIST'
    );
  }

  const answers = attempt.candidateAnswers || {};

  const lines = [
    'Grade this OSCE station attempt using the marking rubric below.',
    '',
    '============================================================',
    'STATION CONTEXT',
    '============================================================',
    `Title: ${station.title}`,
    `Specialty: ${station.specialty}`,
    `Format: ${station.format}`,
    `Difficulty: ${station.difficulty}`,
    `Duration: ${station.durationMinutes} minutes`,
    '',
    'Clinical scenario (for context — do NOT grade the candidate on this):',
    station.scenario || '(not provided)',
    '',
    `Patient: ${formatDemographics(station.patientDemographics)}`,
    '',
    `Presenting complaint: ${station.presentingComplaint || '(not provided)'}`,
    '',
    `Medical history: ${station.medicalHistory || '(not provided)'}`,
    '',
    `Vital signs: ${formatVitalSigns(station.vitalSigns)}`,
    '',
    `Clinical findings: ${station.clinicalFindings || '(not provided)'}`,
    '',
    '============================================================',
    'WHAT THE CANDIDATE WAS ASKED TO DO',
    '============================================================',
    station.candidateInstructions || '(not provided)',
    '',
    'Tasks:',
    ...(station.tasks || []).map((t, i) => `  ${i + 1}. ${t}`),
    '',
    'Questions:',
    ...(station.questions || []).map((q, i) => `  ${i + 1}. ${q}`),
    '',
    '============================================================',
    'ASSESSMENT CHECKLIST (THE MARKING RUBRIC)',
    '============================================================',
    'Grade each item. Return one rubricScores entry per item below, in the same order.',
    '',
    ...checklist.map((item, i) => {
      const critical = item.isCritical ? ' [CRITICAL]' : '';
      return `  ${i + 1}. [${item.category || 'global'}${critical}] ${item.criterion} — ${item.marks} mark${item.marks === 1 ? '' : 's'}`;
    }),
    '',
    `Total possible marks: ${checklist.reduce((s, i) => s + (i.marks || 0), 0)}`,
    '',
    '============================================================',
    'MODEL ANSWERS (FOR YOUR REFERENCE)',
    '============================================================',
    ...(station.modelAnswers || []).map((ma, i) => `  ${i + 1}. Q: ${ma.question}\n     A: ${ma.answer}`),
    '',
    station.examinerGuidance ? '============================================================' : '',
    station.examinerGuidance ? 'EXAMINER GUIDANCE' : '',
    station.examinerGuidance ? '============================================================' : '',
    station.examinerGuidance || '',
    '',
    '============================================================',
    'CANDIDATE\'S SUBMITTED ANSWERS',
    '============================================================',
    '',
    'History findings:',
    answers.historyFindings || '(not provided)',
    '',
    'Examination findings:',
    answers.examinationFindings || '(not provided)',
    '',
    'Differential diagnosis:',
    answers.differentialDiagnosis || '(not provided)',
    '',
    'Investigations:',
    answers.investigations || '(not provided)',
    '',
    'Management:',
    answers.management || '(not provided)',
    '',
    'Free text:',
    answers.freeText || '(not provided)',
    '',
    attempt.candidateNotes
      ? '============================================================\nCANDIDATE\'S WORKING NOTES\n============================================================\n' + attempt.candidateNotes
      : '',
    '',
    '============================================================',
    'YOUR TASK',
    '============================================================',
    '',
    'Return a JSON object matching the response schema.',
    '',
    '1. rubricScores: one entry per checklist criterion, in the same order. For each, award an integer from 0 to the criterion\'s maximum marks. Provide a brief feedback sentence explaining your decision.',
    '',
    '2. correctPoints (3-6 concise points): what the candidate got right.',
    '3. missedPoints (3-6 concise points): important checklist points the candidate did NOT address.',
    '4. incorrectPoints (0-3 points, may be empty): statements the candidate made that were wrong or unsafe.',
    '5. clinicalReasoningFeedback (2-3 sentences): quality of the candidate\'s diagnostic reasoning and differential.',
    '6. communicationFeedback (2-3 sentences): empathy, structure, clarity, and professional tone.',
    '7. overallFeedback (2-3 sentences): overall summary of the candidate\'s performance.',
    '8. areasForImprovement (3-5 specific gaps): concrete things the candidate should focus on.',
    '9. recommendedTopics (3-5 topics): study areas for further learning.',
    '10. recommendedStations (2-3 suggestions): next stations the candidate should try, each with a title, specialty, and reason.',
    '11. modelAnswerReview (1-2 paragraphs): a review of the model answer, noting what the candidate\'s answer compared against it.',
    '',
    'Remember: DO NOT include a total score, percentage, or classification. The server computes those from your rubricScores.',
  ].filter((line) => line !== '');

  return lines.join('\n');
}

module.exports = { buildGradingPrompt, formatDemographics, formatVitalSigns };
