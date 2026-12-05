'use strict';

// CareBridge demo flow against a real MongoDB ("aithon_test" database), with the built-in
// mock AI extractor. Skipped when MONGODB_URI is not set.
process.env.MONGODB_DB_NAME = 'aithon_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
process.env.AI_SERVICE_URL = '';

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const config = require('../src/config/env');
const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/user.model');
const ShareLink = require('../src/models/shareLink.model');

// Phone numbers this run registers, so only they are cleaned up.
const testPhones = [];

let server;
let base;
let token;
let otherToken;

async function call(method, path, body, auth = token) {
  const headers = {};
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (auth) headers.Authorization = `Bearer ${auth}`;
  const res = await fetch(`${base}${path}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, body: json && json.status === 'ok' && 'data' in json ? json.data : json, headers: res.headers };
}

async function register(tag) {
  const phone = `8${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  testPhones.push(`+91${phone}`);
  const r = await call('POST', '/auth/register', { name: tag, phone, age: 40, password: 'correct-horse-9' }, null);
  assert.ok([200, 201].includes(r.status), JSON.stringify(r.body));
  return r.body.access_token;
}

function upload(sessionId, filename, fields = {}) {
  const form = new FormData();
  form.append('file', new Blob([Buffer.from('%PDF-1.4 synthetic')], { type: 'application/pdf' }), filename);
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return call('POST', `/sessions/${sessionId}/documents`, form);
}

async function waitExtracted(sessionId) {
  for (let i = 0; i < 50; i += 1) {
    const r = await call('GET', `/sessions/${sessionId}/documents`);
    if (r.body.documents.every((d) => d.status !== 'processing')) return r.body.documents;
    await new Promise((res) => setTimeout(res, 100));
  }
  throw new Error('extraction did not finish');
}

describe('carebridge flow', { skip: !config.mongodbUri && 'MONGODB_URI not set' }, () => {
  before(async () => {
    await connectDB();
    assert.strictEqual(mongoose.connection.readyState, 1, 'could not connect to MongoDB');
    await User.init();
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
    token = await register('daughter');
    otherToken = await register('stranger');
  });

  after(async () => {
    await User.deleteMany({ phone: { $in: testPhones } });
    await new Promise((r) => server.close(r));
    await disconnectDB();
  });

  let patientId;
  let sessionId;
  let shareToken;

  test('requires login', async () => {
    const r = await call('GET', '/patients', undefined, null);
    assert.strictEqual(r.status, 401);
  });

  test('create patient and cardiology session with checklist', async () => {
    const p = await call('POST', '/patients', { name: 'Raman (Appa)', relation: 'father', sex: 'male', dob: '1961-04-02' });
    assert.strictEqual(p.status, 201);
    patientId = p.body.patient.id;

    const s = await call('POST', '/sessions', { patientId, specialty: 'cardiology', doctorName: 'Dr. Iyer', appointmentAt: '2026-12-12T10:00:00Z' });
    assert.strictEqual(s.status, 201, JSON.stringify(s.body));
    sessionId = s.body.session.id;
    assert.ok(s.body.session.checklist.length >= 8);
    assert.ok(s.body.gaps.some((g) => g.key === 'lipid_profile'));
  });

  test('other users cannot see the session', async () => {
    const r = await call('GET', `/sessions/${sessionId}`, undefined, otherToken);
    assert.strictEqual(r.status, 404);
  });

  test('upload records from three providers and extract facts', async () => {
    const a = await upload(sessionId, 'prescription-hospital-a.jpg.pdf', { source: 'scan', providerName: 'City General Hospital', providerType: 'hospital' });
    assert.strictEqual(a.status, 202, JSON.stringify(a.body));
    await upload(sessionId, 'lipid-lab-report.pdf');
    await upload(sessionId, 'discharge-summary.pdf', { kind: 'discharge_summary' });

    const docs = await waitExtracted(sessionId);
    assert.strictEqual(docs.length, 3);
    assert.ok(docs.every((d) => d.status === 'extracted'), JSON.stringify(docs));
    assert.ok(docs.every((d) => d.provider.name));

    const facts = await call('GET', `/sessions/${sessionId}/facts?verification=pending`);
    assert.ok(facts.body.facts.length > 10);
    assert.ok(facts.body.facts.every((f) => f.documentId && f.source.snippet));
  });

  test('gaps reflect what was found', async () => {
    const r = await call('GET', `/sessions/${sessionId}/gaps`);
    const byKey = Object.fromEntries(r.body.checklist.map((c) => [c.key, c.status]));
    assert.strictEqual(byKey.lipid_profile, 'found');
    assert.strictEqual(byKey.ecg, 'found');
    assert.strictEqual(byKey.discharge_summaries, 'found');
    assert.strictEqual(byKey.echo, 'missing');
    assert.strictEqual(byKey.hba1c, 'missing'); // diabetic, no HbA1c uploaded
  });

  test('caregiver verifies, edits and rejects facts', async () => {
    const { body } = await call('GET', `/sessions/${sessionId}/facts`);
    const metformin = body.facts.find((f) => f.data.name === 'Metformin');
    const bp = body.facts.find((f) => f.type === 'vital');

    const edit = await call('PATCH', `/facts/${metformin.id}`, { editedData: { dose: '1000 mg' } });
    assert.strictEqual(edit.body.fact.verification, 'edited');
    assert.strictEqual(edit.body.fact.data.dose, '1000 mg');

    await call('PATCH', `/facts/${bp.id}`, { verification: 'rejected' });
    const bulk = await call('POST', `/sessions/${sessionId}/facts/bulk-verify`, { all: true });
    assert.ok(bulk.body.updated > 5);

    const added = await call('POST', `/sessions/${sessionId}/facts`, { type: 'vital', data: { name: 'Blood pressure', value: '138/86', unit: 'mmHg' }, date: '2026-12-01' });
    assert.strictEqual(added.status, 201);
    assert.ok(!added.body.gaps.some((g) => g.key === 'blood_pressure'));

    const bad = await call('PATCH', '/facts/not-an-id', { verification: 'confirmed' });
    assert.strictEqual(bad.status, 404);
  });

  test('history consolidates medications and flags conflicts', async () => {
    const r = await call('GET', `/sessions/${sessionId}/history`);
    assert.strictEqual(r.status, 200);
    const amlo = r.body.medications.find((m) => m.name === 'Amlodipine');
    assert.ok(amlo.hasConflict);
    assert.ok(r.body.medicationConflicts.some((c) => c.name === 'Amlodipine'));
    assert.ok(r.body.labs.some((l) => /LDL/.test(l.name)));
    assert.ok(r.body.timeline.length >= 3);
    assert.ok(r.body.allergies.some((a) => /Sulfa/.test(a.name)));
  });

  test('summary from verified facts', async () => {
    const r = await call('POST', `/sessions/${sessionId}/summary`);
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.ok(r.body.summary.text.length > 20);
  });

  test('share link works publicly, hides rejected facts, serves originals', async () => {
    const s = await call('POST', `/sessions/${sessionId}/share`, { ttlHours: 24 });
    assert.strictEqual(s.status, 201);
    shareToken = s.body.token;
    assert.match(s.body.url, /\/s\//);

    const pub = await call('GET', `/share/${shareToken}`, undefined, null);
    assert.strictEqual(pub.status, 200);
    assert.ok(pub.body.disclaimer);
    assert.ok(!pub.body.vitals.some((v) => v.value === '150/94'), 'rejected fact leaked');

    const docId = pub.body.documents[0].id;
    const file = await fetch(`${base}/share/${shareToken}/documents/${docId}/file`);
    assert.strictEqual(file.status, 200);
    assert.strictEqual(file.headers.get('content-type'), 'application/pdf');

    const list = await call('GET', `/sessions/${sessionId}/share`);
    assert.strictEqual(list.body.shares[0].views, 1);
  });

  test('revoked and expired links answer 410', async () => {
    const rev = await call('DELETE', `/share/${shareToken}`);
    assert.strictEqual(rev.status, 204);
    assert.strictEqual((await call('GET', `/share/${shareToken}`, undefined, null)).status, 410);

    const s = await call('POST', `/sessions/${sessionId}/share`, {});
    await ShareLink.updateOne({ token: s.body.token }, { expiresAt: new Date(Date.now() - 1000) });
    assert.strictEqual((await call('GET', `/share/${s.body.token}`, undefined, null)).status, 410);
  });

  test('accepts mobile-style mime types by extension', async () => {
    for (const [type, name] of [['image/jpg', 'scan.jpg'], ['application/octet-stream', 'report.pdf']]) {
      const form = new FormData();
      form.append('file', new Blob([Buffer.from('x')], { type }), name);
      const r = await call('POST', `/sessions/${sessionId}/documents`, form);
      assert.strictEqual(r.status, 202, `${type} ${name}: ${JSON.stringify(r.body)}`);
    }
  });

  test('rejects unsupported file types', async () => {
    const form = new FormData();
    form.append('file', new Blob(['hello'], { type: 'text/plain' }), 'note.txt');
    const r = await call('POST', `/sessions/${sessionId}/documents`, form);
    assert.strictEqual(r.status, 415);
  });
});
