'use strict';

const bcrypt = require('bcryptjs');
const User = require('../models/user.model');
const httpError = require('../utils/httpError');
const { issueTokens, verifyRefreshToken } = require('../utils/tokens');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BCRYPT_ROUNDS = 10;

// Used when the email is unknown, so a wrong email and a wrong password take
// about the same time and attackers cannot tell which emails exist.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_ROUNDS);

// Only accept plain strings: blocks objects like {"$gt": ""} (NoSQL injection).
function readString(body, field) {
  const value = body?.[field];
  return typeof value === 'string' ? value.trim() : '';
}

function authResponse(res, status, user) {
  res.status(status).json({
    status: 'ok',
    data: { user: user.toPublic(), ...issueTokens(user) },
  });
}

async function register(req, res) {
  const name = readString(req.body, 'name');
  const email = readString(req.body, 'email').toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!name || name.length > 100) throw httpError(400, 'Name is required (max 100 characters)');
  if (!EMAIL_RE.test(email) || email.length > 254) throw httpError(400, 'A valid email is required');
  // bcrypt only uses the first 72 bytes, so cap the length.
  if (password.length < 8 || password.length > 72) {
    throw httpError(400, 'Password must be 8 to 72 characters');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  let user;
  try {
    user = await User.create({ name, email, passwordHash });
  } catch (err) {
    if (err.code === 11000) throw httpError(409, 'An account with this email already exists');
    throw err;
  }

  authResponse(res, 201, user);
}

async function login(req, res) {
  const email = readString(req.body, 'email').toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) throw httpError(400, 'Email and password are required');

  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);

  // Same message for both cases, so it does not reveal which emails exist.
  if (!user || !ok) throw httpError(401, 'Invalid email or password');

  authResponse(res, 200, user);
}

async function refresh(req, res) {
  const token = readString(req.body, 'refresh_token');
  if (!token) throw httpError(400, 'refresh_token is required');

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch (err) {
    if (err.status) throw err;
    throw httpError(401, 'Invalid or expired refresh token');
  }

  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.ver) {
    throw httpError(401, 'Invalid or expired refresh token');
  }

  // Rotate: the app gets a fresh pair every time it refreshes.
  res.status(200).json({ status: 'ok', data: issueTokens(user) });
}

async function logout(req, res) {
  // Cancels every refresh token this user has (all devices).
  await User.updateOne({ _id: req.userId }, { $inc: { tokenVersion: 1 } });
  res.status(200).json({ status: 'ok', message: 'Logged out' });
}

async function me(req, res) {
  const user = await User.findById(req.userId);
  if (!user) throw httpError(404, 'User not found');
  res.status(200).json({ status: 'ok', data: { user: user.toPublic() } });
}

module.exports = { register, login, refresh, logout, me };
