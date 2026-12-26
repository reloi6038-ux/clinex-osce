'use strict';

const express = require('express');
const {
  listExaminations,
  listAttempts,
  listAssessments,
} = require('../controllers/sessionController');
const { requireValidSessionParam } = require('../middleware/sessionOwnership');

const router = express.Router();

router.get('/:sessionId/examinations', requireValidSessionParam, listExaminations);
router.get('/:sessionId/attempts', requireValidSessionParam, listAttempts);
router.get('/:sessionId/assessments', requireValidSessionParam, listAssessments);

module.exports = router;
