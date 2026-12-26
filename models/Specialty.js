'use strict';

const mongoose = require('mongoose');

const specialtySchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true
    },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    category: { type: String, default: 'General', trim: true },
    active: { type: Boolean, default: true },
    examCount: { type: Number, default: 0 }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Specialty', specialtySchema);
