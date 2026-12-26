'use strict';

const simulatedPatientService = require('../services/simulatedPatientService');

async function chat(req, res, next) {
  try {
    const { station, messages } = req.body || {};

    if (!station || typeof station !== 'object') {
      return res.status(400).json({ success: false, message: 'station is required.' });
    }
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ success: false, message: 'messages must be a non-empty array.' });
    }
    if (messages.length > 40) {
      return res.status(400).json({
        success: false,
        message: 'Conversation too long — start a fresh chat for this station.'
      });
    }

    const reply = await simulatedPatientService.chat({ station, messages });

    return res.status(200).json({
      success: true,
      data: { reply }
    });
  } catch (err) {
    console.error('[SimulatedPatient] Failed:', err.message);
    next(err);
  }
}

module.exports = { chat };
