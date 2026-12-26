'use strict';

const crypto = require('crypto');
const Attempt = require('../models/Attempt');

function generateId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

function normalizeDifficulty(d) {
  return ['Easy', 'Moderate', 'Difficult'].includes(d) ? d : 'Moderate';
}

function normalizeStations(stations) {
  return stations.map((s) => ({
    uid: String(s._uid || s.uid || s.id || generateId('stn')),
    title: String(s.title || 'Untitled station'),
    difficulty: normalizeDifficulty(s.difficulty),
    scenario: String(s.scenario || ''),
    patient: s.patient && typeof s.patient === 'object' ? s.patient : {},
    vitals: s.vitals && typeof s.vitals === 'object' ? s.vitals : {},
    tasks: Array.isArray(s.tasks) ? s.tasks.map(String) : [],
    answer: ''
  }));
}

async function create(req, res) {
  try {
    const { sessionId, specialty, difficulty, durationMs, stations, generatedBy } = req.body || {};

    if (!sessionId || typeof sessionId !== 'string') {
      return res.status(400).json({ success: false, message: 'sessionId is required.' });
    }
    if (!specialty || typeof specialty !== 'string') {
      return res.status(400).json({ success: false, message: 'specialty is required.' });
    }
    if (!Array.isArray(stations) || stations.length === 0) {
      return res.status(400).json({ success: false, message: 'stations must be a non-empty array.' });
    }
    const safeDuration = Number(durationMs);
    if (!Number.isFinite(safeDuration) || safeDuration <= 0) {
      return res.status(400).json({ success: false, message: 'durationMs must be a positive number.' });
    }

    const doc = await Attempt.create({
      attemptId: generateId('att'),
      sessionId,
      specialty,
      difficulty: normalizeDifficulty(difficulty),
      durationMs: safeDuration,
      status: 'running',
      generatedBy: typeof generatedBy === 'string' ? generatedBy : 'ai',
      stations: normalizeStations(stations),
      startedAt: new Date()
    });

    return res.status(201).json({
      success: true,
      message: 'Attempt created.',
      data: { attemptId: doc.attemptId, startedAt: doc.startedAt }
    });
  } catch (err) {
    console.error('[AttemptController] Create failed:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to create attempt.' });
  }
}

async function get(req, res) {
  try {
    const doc = await Attempt.findOne({ attemptId: req.params.attemptId }).lean();
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Attempt not found.' });
    }
    return res.status(200).json({ success: true, data: doc });
  } catch (err) {
    console.error('[AttemptController] Get failed:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to load attempt.' });
  }
}

async function update(req, res) {
  try {
    const { attemptId } = req.params;
    const { answers, totalActiveMs, status } = req.body || {};

    const doc = await Attempt.findOne({ attemptId });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Attempt not found.' });
    }
    if (doc.status === 'completed') {
      return res.status(409).json({ success: false, message: 'Attempt already completed.' });
    }

    if (typeof totalActiveMs === 'number' && totalActiveMs >= 0) {
      doc.totalActiveMs = totalActiveMs;
    }
    if (answers && typeof answers === 'object') {
      doc.stations.forEach((s) => {
        if (Object.prototype.hasOwnProperty.call(answers, s.uid)) {
          s.answer = String(answers[s.uid] || '');
        }
      });
    }
    if (['running', 'completed', 'abandoned'].includes(status)) {
      doc.status = status;
    }

    await doc.save();
    return res.status(200).json({
      success: true,
      message: 'Attempt saved.',
      data: { attemptId: doc.attemptId, status: doc.status }
    });
  } catch (err) {
    console.error('[AttemptController] Update failed:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to save attempt.' });
  }
}

async function complete(req, res) {
  try {
    const { attemptId } = req.params;
    const { answers, totalActiveMs } = req.body || {};

    const doc = await Attempt.findOne({ attemptId });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Attempt not found.' });
    }

    if (answers && typeof answers === 'object') {
      doc.stations.forEach((s) => {
        if (Object.prototype.hasOwnProperty.call(answers, s.uid)) {
          s.answer = String(answers[s.uid] || '');
        }
      });
    }
    if (typeof totalActiveMs === 'number' && totalActiveMs >= 0) {
      doc.totalActiveMs = totalActiveMs;
    }

    doc.status = 'completed';
    doc.completedAt = new Date();
    await doc.save();

    return res.status(200).json({
      success: true,
      message: 'Attempt completed.',
      data: { attemptId: doc.attemptId, completedAt: doc.completedAt }
    });
  } catch (err) {
    console.error('[AttemptController] Complete failed:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to complete attempt.' });
  }
}

async function list(req, res) {
  try {
    const { sessionId, limit } = req.query;
    if (!sessionId || typeof sessionId !== 'string') {
      return res.status(400).json({ success: false, message: 'sessionId query parameter is required.' });
    }
    const lim = Math.max(1, Math.min(50, parseInt(limit, 10) || 20));
    const items = await Attempt.find({ sessionId }).sort({ startedAt: -1 }).limit(lim).lean();
    return res.status(200).json({ success: true, data: items });
  } catch (err) {
    console.error('[AttemptController] List failed:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to list attempts.' });
  }
}

module.exports = { create, get, update, complete, list };
