'use strict';

const express = require('express');
const { create, verify, download } = require('../controllers/certificateController');

const router = express.Router();

router.post('/', create);
router.get('/verify/:slug', verify);
router.get('/:certificateId/download', download);

module.exports = router;
