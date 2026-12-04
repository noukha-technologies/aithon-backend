'use strict';

const { verifyAccessToken } = require('../utils/tokens');
const httpError = require('../utils/httpError');

// Protects a route. On success sets req.userId from the access token.
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(httpError(401, 'Missing access token'));
  }

  try {
    req.userId = verifyAccessToken(token).sub;
    return next();
  } catch (err) {
    if (err.status) return next(err); // e.g. 503 when secrets are missing
    // 401 tells the mobile app to try its refresh token.
    return next(httpError(401, 'Invalid or expired access token'));
  }
}

module.exports = requireAuth;
