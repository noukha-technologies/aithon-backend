'use strict';

const express = require('express');
const { getPing } = require('../controllers/demo.controller');

const router = express.Router();

router.get('/ping', getPing);

module.exports = router;
