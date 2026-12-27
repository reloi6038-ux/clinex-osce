'use strict';

const express = require('express');
const healthRoutes = require('./healthRoutes');
const examRoutes = require('./examRoutes');
const adminRoutes = require('./adminRoutes');
const specialtyRoutes = require('./specialtyRoutes');
const attemptRoutes = require('./attemptRoutes');
const certificateRoutes = require('./certificateRoutes');
const statsRoutes = require('./statsRoutes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/exams', examRoutes);
router.use('/admin', adminRoutes);
router.use('/specialties', specialtyRoutes);
router.use('/attempts', attemptRoutes);
router.use('/certificates', certificateRoutes);
router.use('/stats', statsRoutes);

module.exports = router;
