'use strict';

const mongoose = require('mongoose');

const vitalSignsSchema = new mongoose.Schema(
  {
    bloodPressure: { type: String, default: '' },
    heartRate: { type: String, default: '' },
    respiratoryRate: { type: String, default: '' },
    temperature: { type: String, default: '' },
    oxygenSaturation: { type: String, default: '' },
    bloodGlucose: { type: String, default: '' },
  },
  { _id: false }
);

const checklistItemSchema = new mongoose.Schema(
  {
    criterion: { type: String, required: true },
    marks: { type: Number, required: true, min: 0 },
    category: { type: String, default: 'clinical' },
    isCritical: { type: Boolean, default: false },
  },
  { _id: false }
);

const stationSchema = new mongoose.Schema(
  {
    examination: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Examination',
      default: null,
    },
    order: { type: Number, default: 0 },

    title: { type: String, required: true, trim: true },
    specialty: { type: String, required: true, trim: true },
    format: { type: String, required: true },
    difficulty: { type: String, default: 'medium' },
    durationMinutes: { type: Number, required: true },

    // Clinical content
    scenario: { type: String, required: true },
    patientDemographics: {
      name: { type: String, default: '' },
      age: { type: Number, default: null },
      gender: { type: String, default: '' },
      occupation: { type: String, default: '' },
      ethnicity: { type: String, default: '' },
    },
    presentingComplaint: { type: String, default: '' },
    medicalHistory: { type: String, default: '' },
    vitalSigns: vitalSignsSchema,
    clinicalFindings: { type: String, default: '' },

    // Candidate-facing
    candidateInstructions: { type: String, required: true },
    tasks: [{ type: String }],
    questions: [{ type: String }],

    // Assessment
    assessmentChecklist: [checklistItemSchema],
    totalMarks: { type: Number, default: 0 },
    markingScheme: {
      sections: [
        {
          name: { type: String },
          items: [checklistItemSchema],
        },
      ],
      passMark: { type: Number, default: 0 },
    },

    modelAnswers: [
      {
        question: { type: String },
        answer: { type: String },
      },
    ],
    examinerGuidance: { type: String, default: '' },
    learningObjectives: [{ type: String }],

    generationMeta: {
      model: { type: String, default: 'gemini-1.5-flash' },
      generatedAt: { type: Date, default: Date.now },
    },
  },
  { timestamps: true }
);

stationSchema.index({ examination: 1, order: 1 });
stationSchema.index({ specialty: 1, format: 1 });
stationSchema.index({ difficulty: 1 });

module.exports = mongoose.model('ExaminationStation', stationSchema);
