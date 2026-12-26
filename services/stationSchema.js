'use strict';

const checklistItemSchema = {
  type: 'object',
  properties: {
    criterion: {
      type: 'string',
      description: 'Observable behaviour or specific content point an examiner can tick',
    },
    marks: { type: 'integer', minimum: 1, maximum: 5 },
    category: {
      type: 'string',
      enum: ['history', 'examination', 'communication', 'investigations', 'management', 'safety', 'professionalism', 'global'],
    },
    isCritical: { type: 'boolean', description: 'True when omission would be a patient-safety failure' },
  },
  required: ['criterion', 'marks', 'category', 'isCritical'],
  additionalProperties: false,
};

const stationResponseSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Concise station title including the clinical focus' },
    specialty: { type: 'string', description: 'Medical specialty name' },
    format: { type: 'string', description: 'OSCE station format identifier' },
    difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
    durationMinutes: { type: 'integer', minimum: 5, maximum: 15 },

    scenario: { type: 'string', description: 'What the candidate sees on entering the station' },

    patientDemographics: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        age: { type: 'integer', minimum: 0, maximum: 120 },
        gender: { type: 'string', enum: ['male', 'female', 'other'] },
        occupation: { type: 'string' },
        ethnicity: { type: 'string' },
      },
      required: ['name', 'age', 'gender', 'occupation'],
      additionalProperties: false,
    },

    presentingComplaint: { type: 'string' },
    medicalHistory: { type: 'string' },

    vitalSigns: {
      type: 'object',
      properties: {
        bloodPressure: { type: 'string' },
        heartRate: { type: 'string' },
        respiratoryRate: { type: 'string' },
        temperature: { type: 'string' },
        oxygenSaturation: { type: 'string' },
        bloodGlucose: { type: 'string' },
      },
      required: ['bloodPressure', 'heartRate', 'respiratoryRate', 'temperature', 'oxygenSaturation'],
      additionalProperties: false,
    },

    clinicalFindings: { type: 'string' },
    candidateInstructions: { type: 'string' },

    tasks: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 6 },
    questions: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 5 },

    assessmentChecklist: {
      type: 'array',
      items: checklistItemSchema,
      minItems: 6,
      maxItems: 18,
    },

    modelAnswers: {
      type: 'array',
      minItems: 1,
      maxItems: 6,
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          answer: { type: 'string' },
        },
        required: ['question', 'answer'],
        additionalProperties: false,
      },
    },

    examinerGuidance: { type: 'string' },
    learningObjectives: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 6 },
  },
  required: [
    'title', 'specialty', 'format', 'difficulty', 'durationMinutes', 'scenario',
    'patientDemographics', 'presentingComplaint', 'medicalHistory', 'vitalSigns',
    'clinicalFindings', 'candidateInstructions', 'tasks', 'questions',
    'assessmentChecklist', 'modelAnswers', 'examinerGuidance', 'learningObjectives',
  ],
  additionalProperties: false,
};

module.exports = { stationResponseSchema, checklistItemSchema };
