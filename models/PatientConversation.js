'use strict';

const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['candidate', 'patient', 'system'],
      required: true,
    },
    content: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const patientConversationSchema = new mongoose.Schema(
  {
    anonymousSessionId: { type: String, required: true, trim: true },

    scenario: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PatientScenario',
      required: true,
    },
    station: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExaminationStation',
      default: null,
    },

    messages: [messageSchema],
    messageCount: { type: Number, default: 0 },

    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date, default: null },

    status: {
      type: String,
      enum: ['active', 'completed', 'abandoned'],
      default: 'active',
    },

    endReason: {
      type: String,
      enum: ['user-ended', 'turn-limit', 'timeout', 'abandoned', null],
      default: null,
    },

    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  },
  { timestamps: true }
);

patientConversationSchema.index({ anonymousSessionId: 1, createdAt: -1 });
patientConversationSchema.index({ scenario: 1 });
patientConversationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('PatientConversation', patientConversationSchema);
