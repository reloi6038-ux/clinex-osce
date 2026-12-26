'use strict';

const { PatientConversation } = require('../models');
const { AppError } = require('../utils/errors');

/**
 * Load :conversationId, verify it belongs to req.sessionId, populate the
 * scenario document, and attach as req.conversation.
 */
async function conversationOwnership(req, res, next) {
  try {
    const { conversationId } = req.params;

    if (!conversationId) {
      return next(new AppError('Conversation id is required.', 400, 'MISSING_CONVERSATION_ID'));
    }

    const conversation = await PatientConversation.findById(conversationId).populate('scenario');

    if (!conversation || conversation.anonymousSessionId !== req.sessionId) {
      return next(new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND'));
    }

    req.conversation = conversation;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { conversationOwnership };
