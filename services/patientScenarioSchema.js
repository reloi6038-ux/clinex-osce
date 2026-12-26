'use strict';

const patientScenarioSchema = {
  type: 'object',
  properties: {
    openingLine: {
      type: 'string',
      description: 'What the patient says when asked "How can I help you today?" (1-2 sentences, natural, first person)',
    },
    personality: {
      type: 'string',
      enum: ['anxious', 'calm', 'irritable', 'withdrawn', 'talkative', 'confused', 'distressed', 'cooperative'],
    },
    symptoms: {
      type: 'array',
      items: { type: 'string' },
      minItems: 2,
      maxItems: 10,
    },
    medications: {
      type: 'array',
      items: { type: 'string' },
      minItems: 1,
      maxItems: 10,
    },
    allergies: {
      type: 'array',
      items: { type: 'string' },
      minItems: 1,
      maxItems: 6,
    },
    socialHistory: {
      type: 'array',
      items: { type: 'string' },
      minItems: 1,
      maxItems: 6,
    },
    redFlags: {
      type: 'array',
      items: { type: 'string' },
      minItems: 1,
      maxItems: 8,
    },
    hiddenFacts: {
      type: 'array',
      minItems: 3,
      maxItems: 12,
      items: {
        type: 'object',
        properties: {
          fact: { type: 'string', description: 'A concrete fact the patient knows about themselves' },
          revealedBy: { type: 'string', description: 'The kind of question that would elicit this fact' },
          importance: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
        },
        required: ['fact', 'revealedBy', 'importance'],
        additionalProperties: false,
      },
    },
    conversationRules: {
      type: 'object',
      properties: {
        tone: { type: 'string', description: 'How the patient speaks, e.g. "calm and cooperative"' },
      },
      required: ['tone'],
      additionalProperties: false,
    },
    consistencyFacts: {
      type: 'array',
      minItems: 2,
      maxItems: 10,
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          value: { type: 'string' },
        },
        required: ['key', 'value'],
        additionalProperties: false,
      },
    },
  },
  required: [
    'openingLine', 'personality', 'symptoms', 'medications', 'allergies',
    'socialHistory', 'redFlags', 'hiddenFacts', 'conversationRules', 'consistencyFacts',
  ],
  additionalProperties: false,
};

module.exports = { patientScenarioSchema };
