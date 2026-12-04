'use strict';

const User = require('../models/user.model');
const httpError = require('../utils/httpError');

// Use after requireAuth. Checks the role in the database (not in the token),
// so removing someone's admin role takes effect immediately.
async function requireAdmin(req, res, next) {
  const user = await User.findById(req.userId).select('role');
  if (!user || user.role !== 'admin') {
    throw httpError(403, 'Admin access required');
  }
  next();
}

module.exports = requireAdmin;
