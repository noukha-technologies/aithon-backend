'use strict';

// Runs when no route matched. Hands a 404 to the error handler.
function notFound(req, res, next) {
  const err = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  err.status = 404;
  next(err);
}

module.exports = notFound;
