'use strict';

// Error with an HTTP status. The central errorHandler turns it into JSON.
function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  // Safe to show this message to clients, even for 5xx in production.
  err.expose = true;
  return err;
}

module.exports = httpError;
