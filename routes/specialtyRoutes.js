'use strict';

const express = require('express');
const { list, getOne } = require('../controllers/specialtyController');

const router = express.Router();

router.get('/', list);
router.get('/:slug', getOne);

module.exports = router;
