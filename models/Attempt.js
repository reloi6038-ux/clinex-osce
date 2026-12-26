'use strict';

const mongoose = require('mongoose');

const attemptStationSchema = new mongoose.Schema(
  {
    uid: { type: String, required: true },
    title: { type: String, required: true },
    difficulty: { type: String, default: 'Moderate' },
    scenario: { type: String, default: '' },
    patient: { type: mongoose.Schema.Types.Mixed, default: {} },
    vitals: { type: mongoose.Schema.Types.Mixed, default: {} },
    tasks: { type: [String], default: [] },
    answer: { type: String, default: '' }
  },
  { _id: false }
);

const attemptSchema = new mongoose.Schema(
  {
    attemptId: { type: String, required: true, unique: true, index: true },
    sessionId: { type: String, index: true, required: true },
    specialty: { type: String, required: true, index: true },
    difficulty: {
      type: String,
      enum: ['Easy', 'Moderate', 'Difficult'],
      default: 'Moderate'
    },
    durationMs: { type: Number, required: true },
    totalActiveMs: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['running', 'completed', 'abandoned'],
      default: 'running',
      index: true
    },
    generatedBy: { type: String, default: 'ai' },
    stations: { type: [attemptStationSchema], default: [] },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

attemptSchema.index({ completedAt: -1 });
attemptSchema.index({ sessionId: 1, completedAt: -1 });

module.exports = mongoose.model('Attempt', attemptSchema);
