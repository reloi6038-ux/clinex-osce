'use strict';

const mongoose = require('mongoose');

const certificateSchema = new mongoose.Schema(
  {
    certificateId: { type: String, required: true, unique: true, index: true },
    verificationSlug: { type: String, required: true, unique: true, index: true },
    attemptId: { type: String, index: true, required: true },
    sessionId: { type: String, index: true, required: true },
    recipientName: { type: String, required: true, trim: true },
    specialty: { type: String, required: true },
    overallScore: { type: Number, min: 0, max: 100, required: true },
    overallGrade: { type: String, required: true },
    stationCount: { type: Number, default: 0 },
    durationMs: { type: Number, default: 0 },
    issuedAt: { type: Date, default: Date.now, index: true },
    qrData: { type: String, default: '' }
  },
  { timestamps: true }
);

certificateSchema.index({ sessionId: 1, issuedAt: -1 });

module.exports = mongoose.model('Certificate', certificateSchema);
