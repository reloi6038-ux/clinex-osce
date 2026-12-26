'use strict';

const express = require('express');
const { generateStations } = require('../controllers/examController');
const { assess } = require('../controllers/assessmentController');
const { chat: simulatedPatientChat } = require('../controllers/simulatedPatientController');

const router = express.Router();

router.post('/generate', generateStations);
router.post('/assess', assess);
router.post('/simulated-patient', simulatedPatientChat);

module.exports = router;
