'use strict';

// Runs without MongoDB: checks the API fails safely when the DB or secrets are missing.
process.env.MONGODB_URI = '';
process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const app = require('../src/app');

let server;
let base;

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((r) => server.close(r)));

test('auth routes answer 503 when the database is not connected', async () => {
  const res = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: '9876543210', password: 'password123' }),
  });
  assert.strictEqual(res.status, 503);
  const body = await res.json();
  assert.strictEqual(body.message, 'Database is not available');
});

test('/health reports database not_configured', async () => {
  const body = await (await fetch(`${base}/health`)).json();
  assert.strictEqual(body.database, 'not_configured');
});

test('/demo/ping still works without a database', async () => {
  const res = await fetch(`${base}/demo/ping`);
  assert.strictEqual(res.status, 200);
});
