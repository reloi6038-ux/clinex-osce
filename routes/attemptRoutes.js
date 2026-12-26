'use strict';

const express = require('express');
const { create, get, update, complete, list } = require('../controllers/attemptController');

const router = express.Router();

router.post('/', create);
router.get('/', list);
router.get('/:attemptId', get);
router.put('/:attemptId', update);
router.post('/:attemptId/complete', complete);

module.exports = router;
