'use strict';

const express = require('express');
const healthRoutes = require('./health.routes');

const router = express.Router();

router.use('/health', healthRoutes);

// Add feature routes here once the problem statement is known, e.g.
// router.use('/users', userRoutes);

module.exports = router;
