'use strict';

const Specialty = require('../models/Specialty');

async function list(req, res) {
  try {
    const filter = { active: true };
    if (req.query.category) filter.category = String(req.query.category);
    const items = await Specialty.find(filter).sort({ name: 1 }).lean();
    return res.status(200).json({ success: true, data: items });
  } catch (err) {
    console.error('[SpecialtyController] List failed:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to load specialties.' });
  }
}

async function getOne(req, res) {
  try {
    const item = await Specialty.findOne({ slug: req.params.slug, active: true }).lean();
    if (!item) {
      return res.status(404).json({ success: false, message: 'Specialty not found.' });
    }
    return res.status(200).json({ success: true, data: item });
  } catch (err) {
    console.error('[SpecialtyController] Get failed:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to load specialty.' });
  }
}

module.exports = { list, getOne };
