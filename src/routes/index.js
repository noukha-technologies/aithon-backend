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

// CareBridge
const carebridge = require('./carebridge.routes');

router.use('/patients', carebridge.patientsRouter);
router.use('/sessions', carebridge.sessionsRouter);
router.use('/documents', carebridge.documentsRouter);
router.use('/facts', carebridge.factsRouter);
router.use('/share', carebridge.shareRouter);

module.exports = router;
