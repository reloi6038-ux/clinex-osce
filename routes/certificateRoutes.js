'use strict';

const express = require('express');
const { create, verify, download, preview } = require('../controllers/certificateController');

const router = express.Router();

router.post('/', create);
router.get('/verify/:slug', verify);
router.get('/:certificateId/download', download);
router.get('/:certificateId/preview', preview);

module.exports = router;

