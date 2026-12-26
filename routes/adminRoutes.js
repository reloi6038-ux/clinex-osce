'use strict';

const express = require('express');
const { getStats, getRequests, getConfig } = require('../controllers/adminController');

const router = express.Router();

router.get('/stats', getStats);
router.get('/requests', getRequests);
router.get('/config', getConfig);

module.exports = router;
