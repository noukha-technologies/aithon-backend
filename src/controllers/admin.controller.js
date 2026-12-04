'use strict';

const User = require('../models/user.model');

const MAX_USERS = 100;

// Newest users first, at most 100, plus the total count.
async function listUsers(req, res) {
  const [users, total] = await Promise.all([
    User.find().sort({ createdAt: -1 }).limit(MAX_USERS),
    User.countDocuments(),
  ]);
  res.status(200).json({
    status: 'ok',
    data: { total, users: users.map((u) => u.toPublic()) },
  });
}

module.exports = { listUsers };
