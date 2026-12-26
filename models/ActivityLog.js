'use strict';

const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema(
  {
    anonymousSessionId: { type: String, default: '', trim: true },
    action: { type: String, required: true, trim: true },
    resourceType: { type: String, default: '' },
    resourceId: { type: String, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    ipAddress: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    level: {
      type: String,
      enum: ['info', 'warn', 'error'],
      default: 'info',
    },
    message: { type: String, default: '' },
    durationMs: { type: Number, default: 0 },
    success: { type: Boolean, default: true },

    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    },
  },
  { timestamps: true }
);

activityLogSchema.index({ createdAt: -1 });
activityLogSchema.index({ action: 1 });
activityLogSchema.index({ level: 1 });
activityLogSchema.index({ anonymousSessionId: 1, createdAt: -1 });
activityLogSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('ActivityLog', activityLogSchema);
