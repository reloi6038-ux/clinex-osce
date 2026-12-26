'use strict';

const mongoose = require('mongoose');

const verificationSchema = new mongoose.Schema(
  {
    verificationSlug: { type: String, required: true, unique: true, index: true },
    certificateId: { type: String, required: true, index: true },
    verifications: { type: Number, default: 0 },
    lastVerifiedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Verification', verificationSchema);
