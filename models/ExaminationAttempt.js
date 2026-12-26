'use strict';

const mongoose = require('mongoose');

const examinationAttemptSchema = new mongoose.Schema(
  {
    anonymousSessionId: { type: String, required: true, trim: true },

    examination: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Examination',
      default: null,
    },
    station: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExaminationStation',
      required: true,
    },

    stationTitle: { type: String, default: '' },
    specialtyName: { type: String, default: '' },
    durationSeconds: { type: Number, default: 0 },

    startedAt: { type: Date, required: true, default: Date.now },
    deadlineAt: { type: Date, required: true },
    submittedAt: { type: Date, default: null },
    timeSpentSeconds: { type: Number, default: 0 },
    autoSubmitted: { type: Boolean, default: false },

    candidateAnswers: {
      historyFindings: { type: String, default: '' },
      examinationFindings: { type: String, default: '' },
      differentialDiagnosis: { type: String, default: '' },
      investigations: { type: String, default: '' },
      management: { type: String, default: '' },
      freeText: { type: String, default: '' },
    },

    candidateNotes: { type: String, default: '' },

    status: {
      type: String,
      enum: ['in-progress', 'submitted', 'assessed', 'abandoned'],
      default: 'in-progress',
    },

    assessmentResult: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssessmentResult',
      default: null,
    },

    retentionExpiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  },
  { timestamps: true }
);

examinationAttemptSchema.index({ anonymousSessionId: 1, createdAt: -1 });
examinationAttemptSchema.index({ station: 1 });
examinationAttemptSchema.index({ status: 1 });
examinationAttemptSchema.index({ submittedAt: 1 });
examinationAttemptSchema.index({ deadlineAt: 1 });
examinationAttemptSchema.index({ retentionExpiresAt: 1 }, { expireAfterSeconds: 0 });

/*
 * Backfill deadlineAt if a document is created without one.
 * Mongoose 8 removed `next` from synchronous pre-hook signatures, so this
 * hook must be async and take no arguments.
 */
examinationAttemptSchema.pre('validate', async function preValidate() {
  if (!this.deadlineAt) {
    const started = this.startedAt || new Date();
    const seconds = this.durationSeconds || 600;
    this.deadlineAt = new Date(started.getTime() + seconds * 1000);
  }
});

module.exports = mongoose.model('ExaminationAttempt', examinationAttemptSchema);
