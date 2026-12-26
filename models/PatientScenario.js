'use strict';

const mongoose = require('mongoose');

const patientScenarioSchema = new mongoose.Schema(
  {
    station: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExaminationStation',
      required: true,
    },

    persona: {
      name: { type: String, required: true },
      age: { type: Number, required: true },
      gender: { type: String, required: true },
      occupation: { type: String, default: '' },
      background: { type: String, default: '' },
    },

    personality: {
      type: String,
      enum: [
        'anxious',
        'calm',
        'irritable',
        'withdrawn',
        'talkative',
        'confused',
        'distressed',
        'cooperative',
      ],
      default: 'cooperative',
    },

    openingLine: { type: String, required: true },

    hiddenFacts: [
      {
        fact: { type: String, required: true },
        revealedBy: { type: String, default: '' },
        importance: {
          type: String,
          enum: ['low', 'medium', 'high', 'critical'],
          default: 'medium',
        },
      },
    ],

    symptoms: [{ type: String }],
    medicalHistory: [{ type: String }],
    medications: [{ type: String }],
    allergies: [{ type: String }],
    socialHistory: [{ type: String }],
    redFlags: [{ type: String }],

    conversationRules: {
      tone: { type: String, default: 'natural and realistic' },
      maxResponseWords: { type: Number, default: 80 },
      mustStayInCharacter: { type: Boolean, default: true },
      avoidGivingDiagnosis: { type: Boolean, default: true },
      revealHiddenFactsGradually: { type: Boolean, default: true },
    },

    consistencyFacts: [
      {
        key: { type: String },
        value: { type: String },
      },
    ],
  },
  { timestamps: true }
);

patientScenarioSchema.index({ station: 1 }, { unique: true });

module.exports = mongoose.model('PatientScenario', patientScenarioSchema);
