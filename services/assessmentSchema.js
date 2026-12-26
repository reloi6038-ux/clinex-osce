'use strict';

const gradingResponseSchema = {
  type: 'object',
  properties: {
    rubricScores: {
      type: 'array',
      minItems: 1,
      maxItems: 30,
      items: {
        type: 'object',
        properties: {
          criterion: { type: 'string' },
          awarded: { type: 'integer', minimum: 0, maximum: 20 },
          feedback: { type: 'string' },
        },
        required: ['criterion', 'awarded', 'feedback'],
        additionalProperties: false,
      },
    },
    correctPoints: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 10 },
    missedPoints: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 10 },
    incorrectPoints: { type: 'array', items: { type: 'string' }, maxItems: 6 },
    clinicalReasoningFeedback: { type: 'string' },
    communicationFeedback: { type: 'string' },
    overallFeedback: { type: 'string' },
    areasForImprovement: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 8 },
    recommendedTopics: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 8 },
    recommendedStations: {
      type: 'array',
      minItems: 1,
      maxItems: 6,
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          specialty: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['title', 'specialty', 'reason'],
        additionalProperties: false,
      },
    },
    modelAnswerReview: { type: 'string' },
  },
  required: [
    'rubricScores',
    'correctPoints',
    'missedPoints',
    'incorrectPoints',
    'clinicalReasoningFeedback',
    'communicationFeedback',
    'overallFeedback',
    'areasForImprovement',
    'recommendedTopics',
    'recommendedStations',
    'modelAnswerReview',
  ],
  additionalProperties: false,
};

const GRADING_SYSTEM_INSTRUCTION = [
  'You are a senior OSCE examiner grading a candidate\'s submitted answer.',
  '',
  'Rules:',
  '1. Grade STRICTLY against the checklist criteria provided. Do not invent criteria.',
  '2. For each criterion, award an INTEGER between 0 and the maximum marks shown.',
  '3. Do not award marks for content the candidate did not provide.',
  '4. Do not award marks for things the candidate was NOT asked to do.',
  '5. Be fair but rigorous. A vague answer with no clinical content earns little or nothing.',
  '6. Do not include a total score, percentage, or overall classification — the server computes those from your rubricScores.',
  '7. Return ONLY the JSON object matching the response schema.',
  '8. For rubricScores, return one entry per checklist criterion, in the same order as the checklist in the prompt.',
  '9. For the criterion field, echo back the checklist criterion text.',
].join('\n');

module.exports = { gradingResponseSchema, GRADING_SYSTEM_INSTRUCTION };
