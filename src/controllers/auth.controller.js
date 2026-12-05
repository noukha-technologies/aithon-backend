'use strict';

const crypto = require('crypto');
const config = require('../config/env');
const User = require('../models/user.model');
const httpError = require('../utils/httpError');
const { normalizePhone } = require('../utils/phone');
const { issueTokens, verifyRefreshToken } = require('../utils/tokens');

const { MIN_AGE, MAX_AGE } = User;

// Only accept plain strings: blocks objects like {"$gt": ""} (NoSQL injection).
function readString(body, field) {
  const value = body?.[field];
  return typeof value === 'string' ? value.trim() : '';
}

// Whole number like 25 or "25". Returns NaN for anything else (25.5, "abc", objects).
function readAge(body) {
  const value = body?.age;
  if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
  if (typeof value === 'string' && /^\d{1,3}$/.test(value.trim())) return Number(value.trim());
  return NaN;
}

function authResponse(res, status, user) {
  res.status(status).json({
    status: 'ok',
    data: { user: user.toPublic(), ...issueTokens(user) },
  });
}

// OTP is simulated: no SMS provider yet, so every number uses config.otpDevCode (default 1234).
function ensureOtpEnabled() {
  if (!config.otpDevCode) throw httpError(503, 'OTP login is not configured on the server');
}

function otpMatches(otp) {
  const a = Buffer.from(String(otp));
  const b = Buffer.from(config.otpDevCode);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function readOtp(body) {
  const otp = readString(body, 'otp');
  if (!/^\d{4,6}$/.test(otp)) throw httpError(400, 'Enter the OTP (4 to 6 digits)');
  return otp;
}

// Step 1 of login and sign up. Would send an SMS; for now the code is always the fixed demo OTP.
async function requestOtp(req, res) {
  ensureOtpEnabled();
  const phone = normalizePhone(req.body?.phone);
  if (!phone) throw httpError(400, 'A valid 10 digit Indian mobile number is required');
  res.status(200).json({ status: 'ok', message: 'OTP sent', data: { phone, simulated: true } });
}

async function register(req, res) {
  ensureOtpEnabled();
  const name = readString(req.body, 'name');
  const phone = normalizePhone(req.body?.phone);
  const age = readAge(req.body);

  if (!name || name.length > 100) throw httpError(400, 'Name is required (max 100 characters)');
  if (!phone) throw httpError(400, 'A valid 10 digit Indian mobile number is required');
  if (!(age >= MIN_AGE && age <= MAX_AGE)) {
    throw httpError(400, `Age must be a whole number from ${MIN_AGE} to ${MAX_AGE}`);
  }
  const otp = readOtp(req.body);
  if (!otpMatches(otp)) throw httpError(401, 'Wrong OTP');

  let user;
  try {
    user = await User.create({ name, phone, age });
  } catch (err) {
    if (err.code === 11000) throw httpError(409, 'An account with this phone number already exists. Please log in');
    throw err;
  }

  authResponse(res, 201, user);
}

async function login(req, res) {
  ensureOtpEnabled();
  const phone = normalizePhone(req.body?.phone);
  if (!phone) throw httpError(400, 'A valid 10 digit Indian mobile number is required');
  const otp = readOtp(req.body);
  if (!otpMatches(otp)) throw httpError(401, 'Wrong OTP');

  const user = await User.findOne({ phone });
  if (!user) throw httpError(404, 'No account with this phone number. Please sign up first');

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

// The caregiver edits their own name or age. Phone stays fixed (it is the login).
async function updateMe(req, res) {
  const update = {};
  if (req.body?.name !== undefined) {
    const name = readString(req.body, 'name');
    if (!name || name.length > 100) throw httpError(400, 'Name is required (max 100 characters)');
    update.name = name;
  }
  if (req.body?.age !== undefined) {
    const age = readAge(req.body);
    if (!(age >= MIN_AGE && age <= MAX_AGE)) throw httpError(400, `Age must be a whole number from ${MIN_AGE} to ${MAX_AGE}`);
    update.age = age;
  }
  if (!Object.keys(update).length) throw httpError(400, 'Send name or age to update');
  const user = await User.findByIdAndUpdate(req.userId, update, { returnDocument: 'after', runValidators: true });
  if (!user) throw httpError(404, 'User not found');
  res.status(200).json({ status: 'ok', data: { user: user.toPublic() } });
}

module.exports = { requestOtp, register, login, refresh, logout, me, updateMe };
