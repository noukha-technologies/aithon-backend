'use strict';

const config = require('../config/env');

// Central error handler. Express 5 forwards async errors here automatically.
// Must keep all four arguments or Express will not treat it as an error handler.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500;

  if (status >= 500) {
    console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  }

  res.status(status).json({
    status: 'error',
    message: status >= 500 && config.isProduction && !err.expose
      ? 'Internal server error'
      : err.message,
    // Stack traces are useful locally but must never leak in production.
    ...(config.isProduction ? {} : { stack: err.stack }),
  });
}

module.exports = errorHandler;
