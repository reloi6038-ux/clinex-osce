'use strict';

const mongoose = require('mongoose');

const taskResultSchema = new mongoose.Schema(
  {
    task: { type: String, required: true },
    status: {
      type: String,
      enum: ['met', 'partial', 'missed'],
      required: true
    },
    score: { type: Number, min: 0, max: 100, required: true },
    comment: { type: String, default: '' }
  },
  { _id: false }
);

const assessmentSchema = new mongoose.Schema(
  {
    assessmentId: { type: String, required: true, unique: true, index: true },
    attemptId: { type: String, index: true, required: true },
    sessionId: { type: String, index: true, required: true },
    stationUid: { type: String, index: true, required: true },
    specialty: { type: String, index: true },
    score: { type: Number, min: 0, max: 100, required: true },
    grade: {
      type: String,
      enum: ['Excellent', 'Proficient', 'Developing', 'Needs Improvement', 'Unsatisfactory'],
      required: true
    },
    taskResults: { type: [taskResultSchema], default: [] },
    strengths: { type: [String], default: [] },
    missedPoints: { type: [String], default: [] },
    recommendations: { type: [String], default: [] },
    summary: { type: String, default: '' }
  },
  { timestamps: true }
);

assessmentSchema.index({ attemptId: 1, stationUid: 1 }, { unique: true });

module.exports = mongoose.model('Assessment', assessmentSchema);
