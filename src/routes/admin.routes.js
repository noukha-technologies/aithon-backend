'use strict';

const express = require('express');
const admin = require('../controllers/admin.controller');
const requireDb = require('../middleware/requireDb');
const requireAuth = require('../middleware/requireAuth');
const requireAdmin = require('../middleware/requireAdmin');

const router = express.Router();

// Every admin route: database up, valid access token, and role "admin".
router.use(requireDb, requireAuth, requireAdmin);

router.get('/users', admin.listUsers);

module.exports = router;
