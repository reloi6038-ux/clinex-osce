'use strict';

const mongoose = require('mongoose');

const stationSchema = new mongoose.Schema(
  {
    uid: { type: String, required: true, unique: true, index: true },
    sessionId: { type: String, index: true, default: null },
    specialty: { type: String, required: true, index: true },
    difficulty: {
      type: String,
      enum: ['Easy', 'Moderate', 'Difficult'],
      default: 'Moderate'
    },
    title: { type: String, required: true },
    scenario: { type: String, required: true },
    patient: { type: mongoose.Schema.Types.Mixed, default: {} },
    vitals: { type: mongoose.Schema.Types.Mixed, default: {} },
    tasks: { type: [String], default: [] },
    generatedBy: { type: String, enum: ['ai', 'mock', 'template'], default: 'ai' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Station', stationSchema);
