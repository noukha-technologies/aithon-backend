'use strict';

const jwt = require('jsonwebtoken');
const config = require('../config/env');
const httpError = require('./httpError');

function ensureSecrets() {
  if (!config.jwtAccessSecret || !config.jwtRefreshSecret) {
    throw httpError(503, 'Login is not configured on the server (JWT secrets missing)');
  }
}

// Access token: short lived, sent on every request as "Authorization: Bearer <token>".
function signAccessToken(user) {
  ensureSecrets();
  return jwt.sign({ sub: user._id.toString(), type: 'access' }, config.jwtAccessSecret, {
    expiresIn: config.jwtAccessExpiresIn,
  });
}

// Refresh token: long lived, only used to get a new access token.
// "ver" must match user.tokenVersion, so logout can cancel all refresh tokens.
function signRefreshToken(user) {
  ensureSecrets();
  return jwt.sign(
    { sub: user._id.toString(), ver: user.tokenVersion, type: 'refresh' },
    config.jwtRefreshSecret,
    { expiresIn: config.jwtRefreshExpiresIn },
  );
}

function issueTokens(user) {
  return {
    access_token: signAccessToken(user),
    refresh_token: signRefreshToken(user),
  };
}

function verifyAccessToken(token) {
  ensureSecrets();
  const payload = jwt.verify(token, config.jwtAccessSecret);
  if (payload.type !== 'access') throw new Error('Wrong token type');
  return payload;
}

function verifyRefreshToken(token) {
  ensureSecrets();
  const payload = jwt.verify(token, config.jwtRefreshSecret);
  if (payload.type !== 'refresh') throw new Error('Wrong token type');
  return payload;
}

module.exports = { issueTokens, verifyAccessToken, verifyRefreshToken };
