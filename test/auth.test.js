'use strict';

// Full login flow against a real MongoDB, in a separate "aithon_test" database.
// Skipped when MONGODB_URI is not set (e.g. in CI).
process.env.MONGODB_DB_NAME = 'aithon_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const config = require('../src/config/env');
const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/user.model');

// Random test numbers, so runs do not clash. All are cleaned up afterwards.
function randomPhone() {
  return `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
}
const phone = randomPhone(); // 10 digits, as a user would type it
const storedPhone = `+91${phone}`;
const sneakyPhone = randomPhone();
const testPhones = [storedPhone, `+91${sneakyPhone}`];
const otp = '1234'; // simulated OTP (config.otpDevCode default)

let server;
let base;

async function call(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

describe('auth flow', { skip: !config.mongodbUri && 'MONGODB_URI not set' }, () => {
  before(async () => {
    await connectDB();
    assert.strictEqual(mongoose.connection.readyState, 1, 'could not connect to MongoDB');
    await User.init(); // make sure the unique phone index exists
    await User.deleteMany({ phone: { $in: testPhones } });
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await User.deleteMany({ phone: { $in: testPhones } });
    await new Promise((r) => server.close(r));
    await disconnectDB();
  });

  let tokens;

  test('OTP request accepts a valid number (and the demo number), rejects a bad one', async () => {
    const ok = await call('POST', '/auth/otp/request', { phone: `+91 ${phone}` });
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.body.data.phone, storedPhone);
    assert.strictEqual(ok.body.data.otp, undefined); // the code is never sent back
    const demo = await call('POST', '/auth/otp/request', { phone: '1234567890' });
    assert.strictEqual(demo.status, 200);
    assert.strictEqual(demo.body.data.phone, '+911234567890');
    assert.strictEqual((await call('POST', '/auth/otp/request', { phone: '12345' })).status, 400);
    assert.strictEqual((await call('POST', '/auth/otp/request', { phone: { $gt: '' } })).status, 400);
  });

  test('login for a number without an account says to sign up', async () => {
    const r = await call('POST', '/auth/login', { phone: randomPhone(), otp });
    assert.strictEqual(r.status, 404);
  });

  test('register creates a user and returns tokens', async () => {
    const { status, body } = await call('POST', '/auth/register', {
      name: 'Test User', phone: `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`, age: 25, otp,
    });
    assert.strictEqual(status, 201);
    assert.strictEqual(body.data.user.phone, storedPhone); // stored in one fixed form
    assert.strictEqual(body.data.user.age, 25);
    assert.strictEqual(body.data.user.email, undefined);
    assert.ok(body.data.access_token);
    assert.ok(body.data.refresh_token);
    assert.strictEqual(body.data.user.passwordHash, undefined);
  });

  test('register rejects a duplicate phone number, in any format', async () => {
    const { status } = await call('POST', '/auth/register', { name: 'X', phone: `0${phone}`, age: 30, otp });
    assert.strictEqual(status, 409);
  });

  test('register validates input', async () => {
    const ok = { name: 'X', phone: randomPhone(), age: 30, otp };
    const bad = async (changes) => (await call('POST', '/auth/register', { ...ok, ...changes })).status;
    // phone
    assert.strictEqual(await bad({ phone: undefined }), 400);
    assert.strictEqual(await bad({ phone: '12345' }), 400);
    assert.strictEqual(await bad({ phone: '5876543210' }), 400); // Indian mobiles start with 6-9
    assert.strictEqual(await bad({ phone: '+14155552671' }), 400);
    assert.strictEqual(await bad({ phone: { $gt: '' } }), 400);
    // age
    assert.strictEqual(await bad({ age: undefined }), 400);
    assert.strictEqual(await bad({ age: 12 }), 400);
    assert.strictEqual(await bad({ age: 121 }), 400);
    assert.strictEqual(await bad({ age: 25.5 }), 400);
    assert.strictEqual(await bad({ age: 'abc' }), 400);
    // name and OTP
    assert.strictEqual(await bad({ name: undefined }), 400);
    assert.strictEqual(await bad({ otp: undefined }), 400);
    assert.strictEqual(await bad({ otp: '12' }), 400);
    assert.strictEqual(await bad({ otp: '9999' }), 401);
  });

  test('login rejects a wrong or missing OTP', async () => {
    assert.strictEqual((await call('POST', '/auth/login', { phone, otp: '9999' })).status, 401);
    assert.strictEqual((await call('POST', '/auth/login', { phone, otp: '12345' })).status, 401);
    assert.strictEqual((await call('POST', '/auth/login', { phone })).status, 400);
    assert.strictEqual((await call('POST', '/auth/login', { phone, password: 'old-style' })).status, 400);
  });

  test('login ignores NoSQL injection objects', async () => {
    const { status } = await call('POST', '/auth/login', { phone: { $gt: '' }, otp: { $gt: '' } });
    assert.strictEqual(status, 400);
  });

  test('login returns tokens, with the phone in any format', async () => {
    assert.strictEqual((await call('POST', '/auth/login', { phone: storedPhone, otp })).status, 200);
    const { status, body } = await call('POST', '/auth/login', { phone, otp });
    assert.strictEqual(status, 200);
    tokens = body.data;
  });

  test('/auth/me needs a valid access token', async () => {
    assert.strictEqual((await call('GET', '/auth/me')).status, 401);
    assert.strictEqual((await call('GET', '/auth/me', undefined, 'garbage')).status, 401);
    // A refresh token must not work as an access token.
    assert.strictEqual((await call('GET', '/auth/me', undefined, tokens.refresh_token)).status, 401);
    const ok = await call('GET', '/auth/me', undefined, tokens.access_token);
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.body.data.user.phone, storedPhone);
  });

  test('refresh returns a new token pair', async () => {
    const { status, body } = await call('POST', '/auth/refresh', { refresh_token: tokens.refresh_token });
    assert.strictEqual(status, 200);
    assert.ok(body.data.access_token);
    assert.ok(body.data.refresh_token);
    assert.strictEqual((await call('POST', '/auth/refresh', { refresh_token: tokens.access_token })).status, 401);
  });

  test('register ignores a role sent by the client', async () => {
    const { status, body } = await call('POST', '/auth/register', {
      name: 'Sneaky', phone: sneakyPhone, age: 20, otp, role: 'admin',
    });
    assert.strictEqual(status, 201);
    assert.strictEqual(body.data.user.role, 'user');
  });

  test('/admin/users: 401 without token, 403 for a normal user, 200 for an admin', async () => {
    assert.strictEqual((await call('GET', '/admin/users')).status, 401);
    assert.strictEqual((await call('GET', '/admin/users', undefined, tokens.access_token)).status, 403);

    await User.updateOne({ phone: storedPhone }, { role: 'admin' });
    const ok = await call('GET', '/admin/users', undefined, tokens.access_token);
    assert.strictEqual(ok.status, 200);
    assert.ok(ok.body.data.total >= 1);
    assert.ok(ok.body.data.users.some((u) => u.phone === storedPhone));
    assert.ok(ok.body.data.users.every((u) => u.passwordHash === undefined));

    // Role is checked in the database, so removing it works at once.
    await User.updateOne({ phone: storedPhone }, { role: 'user' });
    assert.strictEqual((await call('GET', '/admin/users', undefined, tokens.access_token)).status, 403);
  });

  test('logout cancels refresh tokens', async () => {
    const out = await call('POST', '/auth/logout', {}, tokens.access_token);
    assert.strictEqual(out.status, 200);
    const again = await call('POST', '/auth/refresh', { refresh_token: tokens.refresh_token });
    assert.strictEqual(again.status, 401);
  });
});
