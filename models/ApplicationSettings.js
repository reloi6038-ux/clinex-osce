'use strict';

const mongoose = require('mongoose');

const applicationSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    value: { type: mongoose.Schema.Types.Mixed, required: true },
    valueType: {
      type: String,
      enum: ['string', 'number', 'boolean', 'json', 'array'],
      default: 'string',
    },
    category: {
      type: String,
      enum: ['general', 'ai', 'limits', 'certificates', 'features', 'maintenance'],
      default: 'general',
    },
    description: { type: String, default: '' },
    isPublic: { type: Boolean, default: false },
    updatedBy: { type: String, default: 'system' },
  },
  { timestamps: true }
);

applicationSettingsSchema.index({ category: 1 });
applicationSettingsSchema.index({ isPublic: 1 });

module.exports = mongoose.model('ApplicationSettings', applicationSettingsSchema);
