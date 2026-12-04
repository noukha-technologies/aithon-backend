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

const TEST_EMAIL_RE = /@test\.aithon\.dev$/;
const email = `user${Date.now()}@test.aithon.dev`;
const password = 'correct-horse-9';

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
    await User.init(); // make sure the unique email index exists
    await User.deleteMany({ email: TEST_EMAIL_RE });
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await User.deleteMany({ email: TEST_EMAIL_RE });
    await new Promise((r) => server.close(r));
    await disconnectDB();
  });

  let tokens;

  test('register creates a user and returns tokens', async () => {
    const { status, body } = await call('POST', '/auth/register', {
      name: 'Test User', email: email.toUpperCase(), password,
    });
    assert.strictEqual(status, 201);
    assert.strictEqual(body.data.user.email, email); // stored lowercase
    assert.ok(body.data.access_token);
    assert.ok(body.data.refresh_token);
    assert.strictEqual(body.data.user.passwordHash, undefined);
  });

  test('register rejects a duplicate email', async () => {
    const { status } = await call('POST', '/auth/register', { name: 'X', email, password });
    assert.strictEqual(status, 409);
  });

  test('register validates input', async () => {
    assert.strictEqual((await call('POST', '/auth/register', { name: 'X', email: 'bad', password })).status, 400);
    assert.strictEqual((await call('POST', '/auth/register', { name: 'X', email: 'n@test.aithon.dev', password: 'short' })).status, 400);
    assert.strictEqual((await call('POST', '/auth/register', { email: 'n@test.aithon.dev', password })).status, 400);
  });

  test('login rejects a wrong password and unknown email with the same message', async () => {
    const wrongPw = await call('POST', '/auth/login', { email, password: 'wrong-password' });
    const noUser = await call('POST', '/auth/login', { email: 'nobody@test.aithon.dev', password });
    assert.strictEqual(wrongPw.status, 401);
    assert.strictEqual(noUser.status, 401);
    assert.strictEqual(wrongPw.body.message, noUser.body.message);
  });

  test('login ignores NoSQL injection objects', async () => {
    const { status } = await call('POST', '/auth/login', { email: { $gt: '' }, password: { $gt: '' } });
    assert.strictEqual(status, 400);
  });

  test('login returns tokens', async () => {
    const { status, body } = await call('POST', '/auth/login', { email, password });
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
    assert.strictEqual(ok.body.data.user.email, email);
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
      name: 'Sneaky', email: `sneaky${Date.now()}@test.aithon.dev`, password, role: 'admin',
    });
    assert.strictEqual(status, 201);
    assert.strictEqual(body.data.user.role, 'user');
  });

  test('/admin/users: 401 without token, 403 for a normal user, 200 for an admin', async () => {
    assert.strictEqual((await call('GET', '/admin/users')).status, 401);
    assert.strictEqual((await call('GET', '/admin/users', undefined, tokens.access_token)).status, 403);

    await User.updateOne({ email }, { role: 'admin' });
    const ok = await call('GET', '/admin/users', undefined, tokens.access_token);
    assert.strictEqual(ok.status, 200);
    assert.ok(ok.body.data.total >= 1);
    assert.ok(ok.body.data.users.some((u) => u.email === email));
    assert.ok(ok.body.data.users.every((u) => u.passwordHash === undefined));

    // Role is checked in the database, so removing it works at once.
    await User.updateOne({ email }, { role: 'user' });
    assert.strictEqual((await call('GET', '/admin/users', undefined, tokens.access_token)).status, 403);
  });

  test('logout cancels refresh tokens', async () => {
    const out = await call('POST', '/auth/logout', {}, tokens.access_token);
    assert.strictEqual(out.status, 200);
    const again = await call('POST', '/auth/refresh', { refresh_token: tokens.refresh_token });
    assert.strictEqual(again.status, 401);
  });
});
