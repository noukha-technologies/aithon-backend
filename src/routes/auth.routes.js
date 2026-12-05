'use strict';

const express = require('express');
const auth = require('../controllers/auth.controller');
const requireAuth = require('../middleware/requireAuth');
const requireDb = require('../middleware/requireDb');

const router = express.Router();

// Every auth route needs the database.
router.use(requireDb);

router.post('/otp/request', auth.requestOtp);
router.post('/register', auth.register);
router.post('/login', auth.login);
router.post('/refresh', auth.refresh);
router.post('/logout', requireAuth, auth.logout);
router.get('/me', requireAuth, auth.me);
router.patch('/me', requireAuth, auth.updateMe);

module.exports = router;
