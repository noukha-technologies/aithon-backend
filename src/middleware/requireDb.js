'use strict';

const mongoose = require('mongoose');
const httpError = require('../utils/httpError');

// Fails fast with 503 when MongoDB is not connected,
// instead of letting the request hang until mongoose times out.
function requireDb(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return next(httpError(503, 'Database is not available'));
  }
  return next();
}

module.exports = requireDb;
