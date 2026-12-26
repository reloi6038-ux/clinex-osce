'use strict';

const express = require('express');
const { generate, options, getExamination } = require('../controllers/examinationController');
const { startAttempt } = require('../controllers/attemptController');
const { anonymousSession, requireSession } = require('../middleware/session');
const { aiLimiter } = require('../middleware/aiRateLimiter');

const router = express.Router();

// Generation endpoints generate a session if none is provided.
router.get('/options', anonymousSession, options);
router.post('/generate', anonymousSession, aiLimiter, generate);

// Exam retrieval and attempt start require an existing session.
router.get('/:examinationId', requireSession, getExamination);
router.post('/:examinationId/attempts', requireSession, startAttempt);

module.exports = router;
