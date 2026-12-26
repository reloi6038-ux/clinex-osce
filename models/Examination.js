'use strict';

const mongoose = require('mongoose');

const EXAM_FORMATS = [
  'history-taking',
  'physical-examination',
  'clinical-communication',
  'diagnostic-interpretation',
  'emergency-management',
  'clinical-procedures',
  'patient-counselling',
  'clinical-reasoning',
  'prescription-writing',
  'medication-safety',
];

const examinationSchema = new mongoose.Schema(
  {
    anonymousSessionId: { type: String, required: true, trim: true },

    specialty: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Specialty',
      required: true,
    },
    specialtyName: { type: String, required: true, trim: true },

    difficulty: {
      type: String,
      enum: ['easy', 'medium', 'hard'],
      default: 'medium',
    },
    format: {
      type: String,
      enum: EXAM_FORMATS,
      default: 'history-taking',
    },

    stationCount: { type: Number, required: true, min: 1, max: 20, default: 1 },
    stationDurationMinutes: {
      type: Number,
      required: true,
      enum: [5, 8, 10, 12, 15],
      default: 10,
    },

    stations: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ExaminationStation' }],

    status: {
      type: String,
      enum: ['draft', 'ready', 'in-progress', 'completed', 'abandoned'],
      default: 'draft',
    },

    generationMeta: {
      model: { type: String, default: 'gemini-1.5-flash' },
      promptTokens: { type: Number, default: 0 },
      completionTokens: { type: Number, default: 0 },
      generatedAt: { type: Date, default: null },
      generationDurationMs: { type: Number, default: 0 },
      source: {
        type: String,
        enum: ['gemini', 'cache', 'template'],
        default: 'gemini',
      },
    },

    // Anonymous data retention: auto-delete after 24h
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  },
  { timestamps: true }
);

examinationSchema.index({ anonymousSessionId: 1, createdAt: -1 });
examinationSchema.index({ status: 1 });
examinationSchema.index({ specialty: 1, difficulty: 1 });
examinationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Examination', examinationSchema);
