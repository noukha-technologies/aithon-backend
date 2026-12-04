'use strict';

const express = require('express');
const healthRoutes = require('./health.routes');
const demoRoutes = require('./demo.routes');
const authRoutes = require('./auth.routes');
const adminRoutes = require('./admin.routes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/demo', demoRoutes);
router.use('/auth', authRoutes);
router.use('/admin', adminRoutes);

// Add feature routes here once the problem statement is known, e.g.
// router.use('/users', userRoutes);

module.exports = router;
