'use strict';

const mongoose = require('mongoose');

const certificateVerificationSchema = new mongoose.Schema(
  {
    certificate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Certificate',
      default: null,
    },
    certificateId: { type: String, required: true, trim: true },

    verifiedAt: { type: Date, default: Date.now },
    verifiedFromIp: { type: String, default: '' },
    userAgent: { type: String, default: '' },

    verificationMethod: {
      type: String,
      enum: ['qr', 'manual', 'api'],
      default: 'manual',
    },
    result: {
      type: String,
      enum: ['valid', 'invalid', 'revoked', 'not-found'],
      default: 'valid',
    },

    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    },
  },
  { timestamps: true }
);

certificateVerificationSchema.index({ certificateId: 1, verifiedAt: -1 });
certificateVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model(
  'CertificateVerification',
  certificateVerificationSchema
);
