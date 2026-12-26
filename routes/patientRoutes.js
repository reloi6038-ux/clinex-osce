'use strict';

const express = require('express');
const {
  startConversation,
  getConversation,
  sendMessage,
  endConversation,
} = require('../controllers/patientController');
const { requireSession } = require('../middleware/session');
const { conversationOwnership } = require('../middleware/conversationOwnership');
const { aiLimiter } = require('../middleware/aiRateLimiter');

const router = express.Router();

// All patient routes require a valid anonymous session.
router.use(requireSession);

router.post('/sessions', startConversation);
router.get('/sessions/:conversationId', conversationOwnership, getConversation);
router.post('/sessions/:conversationId/messages', aiLimiter, conversationOwnership, sendMessage);
router.post('/sessions/:conversationId/end', conversationOwnership, endConversation);

module.exports = router;
