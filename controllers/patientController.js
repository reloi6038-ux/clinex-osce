'use strict';

const { ExaminationStation, PatientScenario, PatientConversation } = require('../models');
const { success, error } = require('../utils/apiResponse');
const { getOrBuildScenario } = require('../services/patientScenarioBuilder');
const { replyAsPatient } = require('../services/patientChat');
const { validateMessageBody, validateStartBody } = require('../validators/patientValidators');
const config = require('../config');

function personaView(scenario) {
  const p = scenario.persona || {};
  return {
    name: p.name || '',
    age: p.age || null,
    gender: p.gender || '',
    occupation: p.occupation || '',
    personality: scenario.personality || '',
  };
}

function messageView(m) {
  return {
    role: m.role,
    content: m.content,
    timestamp: m.timestamp,
  };
}

/**
 * POST /api/patients/sessions
 * Body: { stationId } or { scenarioId }
 */
async function startConversation(req, res, next) {
  try {
    const { errors, value } = validateStartBody(req.body || {});
    if (errors.length > 0) {
      return error(res, errors[0], 400);
    }

    let scenario;

    if (value.scenarioId) {
      scenario = await PatientScenario.findById(value.scenarioId);
      if (!scenario) {
        return error(res, 'Patient scenario not found.', 404);
      }
    } else {
      const station = await ExaminationStation.findById(value.stationId).populate('examination');
      if (!station || !station.examination) {
        return error(res, 'Station not found.', 404);
      }
      if (station.examination.anonymousSessionId !== req.sessionId) {
        return error(res, 'Station not found.', 404);
      }

      const result = await getOrBuildScenario({ station });
      scenario = result.scenario;
    }

    // Resume an active conversation for this scenario, if one exists.
    const existing = await PatientConversation.findOne({
      anonymousSessionId: req.sessionId,
      scenario: scenario._id,
      status: 'active',
    });

    if (existing) {
      return success(res, {
        conversationId: String(existing._id),
        scenarioId: String(scenario._id),
        resumed: true,
        openingLine: scenario.openingLine,
        persona: personaView(scenario),
        messages: existing.messages.map(messageView),
        messageCount: existing.messageCount,
      });
    }

    // New conversation with opening line as first patient message.
    const conversation = await PatientConversation.create({
      anonymousSessionId: req.sessionId,
      scenario: scenario._id,
      station: scenario.station || null,
      messages: [
        { role: 'patient', content: scenario.openingLine, timestamp: new Date() },
      ],
      messageCount: 1,
      status: 'active',
    });

    return success(
      res,
      {
        conversationId: String(conversation._id),
        scenarioId: String(scenario._id),
        resumed: false,
        openingLine: scenario.openingLine,
        persona: personaView(scenario),
        messages: conversation.messages.map(messageView),
        messageCount: conversation.messageCount,
      },
      201
    );
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/patients/sessions/:conversationId
 */
async function getConversation(req, res, next) {
  try {
    const conversation = req.conversation;
    const scenario = conversation.scenario;

    const candidateTurns = conversation.messages.filter((m) => m.role === 'candidate').length;

    return success(res, {
      conversationId: String(conversation._id),
      scenarioId: String(scenario._id),
      status: conversation.status,
      messages: conversation.messages.map(messageView),
      messageCount: conversation.messageCount,
      candidateTurns,
      turnsRemaining: Math.max(0, config.patient.maxTurns - candidateTurns),
      startedAt: conversation.startedAt,
      endedAt: conversation.endedAt,
      endReason: conversation.endReason,
      persona: personaView(scenario),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/patients/sessions/:conversationId/messages
 * Body: { message: string }
 */
async function sendMessage(req, res, next) {
  try {
    const { errors, value } = validateMessageBody(req.body || {});
    if (errors.length > 0) {
      return error(res, errors[0], 400);
    }

    const conversation = req.conversation;
    const scenario = conversation.scenario;

    if (conversation.status !== 'active') {
      return error(res, 'This conversation is no longer active.', 409);
    }

    const candidateTurns = conversation.messages.filter((m) => m.role === 'candidate').length;
    if (candidateTurns >= config.patient.maxTurns) {
      conversation.status = 'completed';
      conversation.endedAt = new Date();
      conversation.endReason = 'turn-limit';
      await conversation.save();
      return error(res, `Maximum ${config.patient.maxTurns} turns reached. Conversation completed.`, 409);
    }

    // Append candidate message and persist alongside the patient reply.
    conversation.messages.push({
      role: 'candidate',
      content: value.message,
      timestamp: new Date(),
    });

    let patientReply;
    try {
      const result = await replyAsPatient(scenario, conversation.messages);
      patientReply = result.text;
    } catch (err) {
      // Roll back the candidate message so the DB stays clean.
      conversation.messages.pop();
      return next(err);
    }

    conversation.messages.push({
      role: 'patient',
      content: patientReply,
      timestamp: new Date(),
    });
    conversation.messageCount = conversation.messages.length;

    await conversation.save();

    return success(res, {
      conversationId: String(conversation._id),
      status: conversation.status,
      messageCount: conversation.messageCount,
      candidateMessage: messageView(conversation.messages[conversation.messages.length - 2]),
      patientReply: messageView(conversation.messages[conversation.messages.length - 1]),
      turnsRemaining: Math.max(0, config.patient.maxTurns - (candidateTurns + 1)),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/patients/sessions/:conversationId/end
 */
async function endConversation(req, res, next) {
  try {
    const conversation = req.conversation;

    if (conversation.status !== 'active') {
      return success(res, {
        conversationId: String(conversation._id),
        status: conversation.status,
        endedAt: conversation.endedAt,
        endReason: conversation.endReason,
      });
    }

    conversation.status = 'completed';
    conversation.endedAt = new Date();
    conversation.endReason = 'user-ended';
    await conversation.save();

    return success(res, {
      conversationId: String(conversation._id),
      status: conversation.status,
      endedAt: conversation.endedAt,
      endReason: conversation.endReason,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  startConversation,
  getConversation,
  sendMessage,
  endConversation,
};
