'use strict';

const mongoose = require('mongoose');

const rubricScoreSchema = new mongoose.Schema(
  {
    criterion: { type: String, required: true },
    awarded: { type: Number, required: true, min: 0 },
    max: { type: Number, required: true, min: 0 },
    feedback: { type: String, default: '' },
    category: { type: String, default: 'clinical' },
  },
  { _id: false }
);

const assessmentResultSchema = new mongoose.Schema(
  {
    attempt: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExaminationAttempt',
      required: true,
    },
    anonymousSessionId: { type: String, required: true, trim: true },
    station: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExaminationStation',
      required: true,
    },
    stationTitle: { type: String, default: '' },
    specialtyName: { type: String, default: '' },

    totalMarks: { type: Number, required: true, min: 0 },
    maxMarks: { type: Number, required: true, min: 1 },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    classification: {
      type: String,
      enum: ['fail', 'borderline', 'pass', 'merit', 'distinction'],
      required: true,
    },

    rubricScores: [rubricScoreSchema],

    correctPoints: [{ type: String }],
    missedPoints: [{ type: String }],
    incorrectPoints: [{ type: String }],

    clinicalReasoningFeedback: { type: String, default: '' },
    communicationFeedback: { type: String, default: '' },
    overallFeedback: { type: String, default: '' },

    areasForImprovement: [{ type: String }],
    recommendedTopics: [{ type: String }],
    recommendedStations: [
      {
        title: { type: String },
        specialty: { type: String },
        reason: { type: String },
      },
    ],

    modelAnswerReview: { type: String, default: '' },

    assessmentMeta: {
      model: { type: String, default: 'gemini-3.5-flash-lite' },
      assessedAt: { type: Date, default: Date.now },
      durationMs: { type: Number, default: 0 },
      promptTokens: { type: Number, default: 0 },
      completionTokens: { type: Number, default: 0 },
    },

    rawGeminiResponse: { type: mongoose.Schema.Types.Mixed, default: null },

    retentionExpiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  },
  { timestamps: true }
);

assessmentResultSchema.index({ attempt: 1 }, { unique: true });
assessmentResultSchema.index({ anonymousSessionId: 1, createdAt: -1 });
assessmentResultSchema.index({ station: 1 });
assessmentResultSchema.index({ classification: 1 });
assessmentResultSchema.index({ retentionExpiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('AssessmentResult', assessmentResultSchema);
