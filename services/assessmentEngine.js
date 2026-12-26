'use strict';

const { AssessmentResult } = require('../models');
const { AppError } = require('../utils/errors');
const { generateJSON } = require('./geminiClient');
const { gradingResponseSchema, GRADING_SYSTEM_INSTRUCTION } = require('./assessmentSchema');
const { buildGradingPrompt } = require('./assessmentPrompt');
const { classifyPercentage } = require('./classification');

/**
 * Merge the AI's rubric scores with the true checklist.
 * - Uses the checklist's criterion text and marks (never trusts the AI's numbers)
 * - Clamps `awarded` into [0, max]
 * - Handles missing / extra / invalid AI entries by defaulting to 0
 */
function mergeRubricScores(aiScores, checklist) {
  const aiByIndex = new Map();
  if (Array.isArray(aiScores)) {
    aiScores.forEach((s, i) => aiByIndex.set(i, s));
  }

  return (checklist || []).map((criterion, index) => {
    const ai = aiByIndex.get(index);
    const max = Number(criterion.marks) || 1;

    let awarded = 0;
    if (ai && Number.isInteger(ai.awarded)) {
      awarded = Math.min(max, Math.max(0, ai.awarded));
    } else if (ai && typeof ai.awarded === 'number' && !Number.isNaN(ai.awarded)) {
      awarded = Math.min(max, Math.max(0, Math.round(ai.awarded)));
    }

    let feedback = '';
    if (ai && typeof ai.feedback === 'string') {
      feedback = ai.feedback.trim().slice(0, 500);
    }

    return {
      criterion: criterion.criterion,
      awarded,
      max,
      feedback,
      category: criterion.category || 'global',
    };
  });
}

function validateGradingResponse(data) {
  if (!data || typeof data !== 'object') {
    throw new AppError('Assessment: response is not an object.', 502, 'ASSESSMENT_INVALID');
  }
  if (!Array.isArray(data.rubricScores) || data.rubricScores.length === 0) {
    throw new AppError('Assessment: no rubric scores returned.', 502, 'ASSESSMENT_INVALID');
  }
  return data;
}

/**
 * Grade an attempt against its station checklist and persist the AssessmentResult.
 */
async function gradeAttempt({ attempt, station }) {
  if (!station) {
    throw new AppError('Attempt has no station to grade against.', 500, 'STATION_MISSING');
  }

  const startedAt = Date.now();

  const prompt = buildGradingPrompt({ attempt, station });

  const { data, meta } = await generateJSON({
    prompt,
    systemInstruction: GRADING_SYSTEM_INSTRUCTION,
    responseSchema: gradingResponseSchema,
    temperature: 0.3,
    maxOutputTokens: 8192,
    label: `assessment for "${station.title}"`,
  });

  validateGradingResponse(data);

  const rubricScores = mergeRubricScores(data.rubricScores, station.assessmentChecklist);

  const totalMarks = rubricScores.reduce((sum, r) => sum + r.awarded, 0);
  const maxMarks = rubricScores.reduce((sum, r) => sum + r.max, 0);
  const percentage = maxMarks > 0 ? Math.round((totalMarks / maxMarks) * 100) : 0;
  const classification = classifyPercentage(percentage);

  const assessment = await AssessmentResult.create({
    attempt: attempt._id,
    anonymousSessionId: attempt.anonymousSessionId,
    station: station._id,
    stationTitle: station.title,
    specialtyName: station.specialty,
    totalMarks,
    maxMarks,
    percentage,
    classification,
    rubricScores,
    correctPoints: Array.isArray(data.correctPoints) ? data.correctPoints.filter((s) => typeof s === 'string' && s.trim()) : [],
    missedPoints: Array.isArray(data.missedPoints) ? data.missedPoints.filter((s) => typeof s === 'string' && s.trim()) : [],
    incorrectPoints: Array.isArray(data.incorrectPoints) ? data.incorrectPoints.filter((s) => typeof s === 'string' && s.trim()) : [],
    clinicalReasoningFeedback: typeof data.clinicalReasoningFeedback === 'string' ? data.clinicalReasoningFeedback.trim() : '',
    communicationFeedback: typeof data.communicationFeedback === 'string' ? data.communicationFeedback.trim() : '',
    overallFeedback: typeof data.overallFeedback === 'string' ? data.overallFeedback.trim() : '',
    areasForImprovement: Array.isArray(data.areasForImprovement) ? data.areasForImprovement.filter((s) => typeof s === 'string' && s.trim()) : [],
    recommendedTopics: Array.isArray(data.recommendedTopics) ? data.recommendedTopics.filter((s) => typeof s === 'string' && s.trim()) : [],
    recommendedStations: Array.isArray(data.recommendedStations)
      ? data.recommendedStations
          .filter((s) => s && typeof s.title === 'string' && s.title.trim())
          .map((s) => ({
            title: String(s.title).trim(),
            specialty: String(s.specialty || '').trim(),
            reason: String(s.reason || '').trim(),
          }))
      : [],
    modelAnswerReview: typeof data.modelAnswerReview === 'string' ? data.modelAnswerReview.trim() : '',
    assessmentMeta: {
      model: meta.model,
      assessedAt: new Date(),
      durationMs: Date.now() - startedAt,
      promptTokens: meta.usage.promptTokens || 0,
      completionTokens: meta.usage.completionTokens || 0,
    },
    rawGeminiResponse: data,
  });

  console.log(
    `[Assessment] Graded attempt ${attempt._id} on "${station.title}" → ${totalMarks}/${maxMarks} (${percentage}%, ${classification})`
  );

  return { assessment };
}

module.exports = { gradeAttempt, mergeRubricScores, validateGradingResponse };
