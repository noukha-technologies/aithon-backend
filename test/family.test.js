'use strict';

// Flow-Review v0.2 backend: record details (category, doctor, note, bill), family helpers,
// owner-only actions and the sharing history. Real MongoDB ("aithon_test"), mock AI.
// Skipped when MONGODB_URI is not set.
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
const Patient = require('../src/models/patient.model');
const CareSession = require('../src/models/careSession.model');
const MedicalDocument = require('../src/models/document.model');
const ShareLink = require('../src/models/shareLink.model');
const ShareEvent = require('../src/models/shareEvent.model');

const testPhones = [];
let server;
let base;

async function call(method, path, body, auth) {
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
  return { status: res.status, body: json && json.status === 'ok' && 'data' in json ? json.data : json };
}

async function register(name) {
  const phone = `7${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  testPhones.push(`+91${phone}`);
  const r = await call('POST', '/auth/register', { name, phone, age: 40, password: 'correct-horse-9' });
  assert.strictEqual(r.status, 201, JSON.stringify(r.body));
  return { token: r.body.access_token, id: r.body.user.id, phone };
}

function upload(sessionId, token, fields = {}) {
  const form = new FormData();
  form.append('file', new Blob([Buffer.from('%PDF-1.4 synthetic')], { type: 'application/pdf' }), 'record.pdf');
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  return call('POST', `/sessions/${sessionId}/documents`, form, token);
}

async function waitSettled(sessionId, token) {
  for (let i = 0; i < 50; i += 1) {
    const r = await call('GET', `/sessions/${sessionId}/documents`, undefined, token);
    if (r.body.documents.every((d) => d.status !== 'processing')) return r.body.documents;
    await new Promise((res) => setTimeout(res, 100));
  }
  throw new Error('extraction did not finish');
}

describe('family records flow', { skip: !config.mongodbUri && 'MONGODB_URI not set' }, () => {
  let owner;
  let helper;
  let stranger;
  let patientId;
  let sessionId;
  let billId;
  let helperDocId;

  before(async () => {
    await connectDB();
    assert.strictEqual(mongoose.connection.readyState, 1, 'could not connect to MongoDB');
    await User.init();
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
    owner = await register('Priya');
    helper = await register('Lakshmi');
    stranger = await register('Stranger');
  });

  after(async () => {
    if (patientId) {
      await Promise.all([
        ShareEvent.deleteMany({ patientId }),
        ShareLink.deleteMany({ sessionId }),
        MedicalDocument.deleteMany({ patientId }),
        CareSession.deleteMany({ patientId }),
        Patient.deleteMany({ _id: patientId }),
      ]);
    }
    await User.deleteMany({ phone: { $in: testPhones } });
    await new Promise((r) => server.close(r));
    await disconnectDB();
  });

  test('patient keeps a blood group, and the owner sees role "owner"', async () => {
    const bad = await call('POST', '/patients', { name: 'Raghavan S', bloodGroup: 'Z+' }, owner.token);
    assert.strictEqual(bad.status, 400);

    const r = await call('POST', '/patients', {
      name: 'Raghavan S', sex: 'male', bloodGroup: 'O+', allergies: ['Penicillin'],
    }, owner.token);
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.body.patient.bloodGroup, 'O+');
    assert.strictEqual(r.body.patient.role, 'owner');
    patientId = r.body.patient.id;

    const s = await call('POST', '/sessions', { patientId, specialty: 'cardiology' }, owner.token);
    assert.strictEqual(s.status, 201);
    sessionId = s.body.session.id;
  });

  test('upload keeps category, doctor, note, record id, page and who added it', async () => {
    const r = await upload(sessionId, owner.token, {
      kind: 'bill', providerName: 'Hospital B', recordId: 'rec-1', page: 0,
      category: 'Heart', doctorName: 'Dr. Rao', note: 'Paid at discharge',
    });
    assert.strictEqual(r.status, 202, JSON.stringify(r.body));
    const d = r.body.document;
    assert.strictEqual(d.kind, 'bill');
    assert.strictEqual(d.recordId, 'rec-1');
    assert.strictEqual(d.page, 0);
    assert.strictEqual(d.category, 'Heart');
    assert.strictEqual(d.doctorName, 'Dr. Rao');
    assert.strictEqual(d.note, 'Paid at discharge');
    assert.strictEqual(d.addedBy.name, 'Priya');
    // Bills are not sent to the (mock) AI, so no made-up medical facts appear.
    assert.strictEqual(d.status, 'uploaded');
    billId = d.id;

    const again = await call('POST', `/documents/${billId}/reextract`, undefined, owner.token);
    assert.strictEqual(again.status, 400);
    const stored = await MedicalDocument.findById(billId);
    assert.strictEqual(stored.factCount, 0);
  });

  test('upload rejects bad record fields', async () => {
    assert.strictEqual((await upload(sessionId, owner.token, { note: 'x'.repeat(501) })).status, 400);
    assert.strictEqual((await upload(sessionId, owner.token, { page: 'two' })).status, 400);
    assert.strictEqual((await upload(sessionId, owner.token, { page: -1 })).status, 400);
  });

  test('before being added, the helper cannot see anything', async () => {
    assert.strictEqual((await call('GET', `/patients/${patientId}`, undefined, helper.token)).status, 404);
    assert.strictEqual((await call('GET', `/sessions/${sessionId}`, undefined, helper.token)).status, 404);
    assert.strictEqual((await call('GET', `/patients/${patientId}/family`, undefined, helper.token)).status, 404);
    const list = await call('GET', '/patients', undefined, helper.token);
    assert.strictEqual(list.body.patients.length, 0);
  });

  test('owner adds the helper by phone number', async () => {
    const add = (body) => call('POST', `/patients/${patientId}/family`, body, owner.token);
    assert.strictEqual((await add({ phone: '12345' })).status, 400);
    assert.strictEqual((await add({ phone: '9999999999' })).status, 404); // no account
    assert.strictEqual((await add({ phone: owner.phone })).status, 400); // owner already

    const r = await add({ phone: `+91 ${helper.phone}`, relation: 'wife', city: 'Coimbatore' });
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    assert.strictEqual(r.body.member.name, 'Lakshmi');
    assert.strictEqual(r.body.member.role, 'helper');
    assert.strictEqual(r.body.member.relation, 'wife');

    assert.strictEqual((await add({ phone: `0${helper.phone}` })).status, 409);

    const fam = await call('GET', `/patients/${patientId}/family`, undefined, helper.token);
    assert.strictEqual(fam.status, 200);
    assert.deepStrictEqual(fam.body.family.map((f) => [f.name, f.role]), [['Priya', 'owner'], ['Lakshmi', 'helper']]);
    assert.strictEqual(fam.body.family[1].isYou, true);
  });

  test('helper sees the patient and records, and can add and view records', async () => {
    const list = await call('GET', '/patients', undefined, helper.token);
    assert.strictEqual(list.body.patients.length, 1);
    assert.strictEqual(list.body.patients[0].role, 'helper');

    const sessions = await call('GET', `/sessions?patientId=${patientId}`, undefined, helper.token);
    assert.deepStrictEqual(sessions.body.sessions.map((s) => s.id), [sessionId]);
    const all = await call('GET', '/sessions', undefined, helper.token);
    assert.deepStrictEqual(all.body.sessions.map((s) => s.id), [sessionId]);

    const up = await upload(sessionId, helper.token, {
      kind: 'prescription', providerName: 'Hospital A', recordId: 'rec-2', page: 0,
      category: 'Brain & Nerves', doctorName: 'Dr. Kumar',
    });
    assert.strictEqual(up.status, 202);
    assert.strictEqual(up.body.document.addedBy.name, 'Lakshmi');
    helperDocId = up.body.document.id;

    const docs = await waitSettled(sessionId, helper.token);
    assert.deepStrictEqual(docs.map((d) => d.id).sort(), [billId, helperDocId].sort());

    const file = await fetch(`${base}/documents/${billId}/file`, { headers: { Authorization: `Bearer ${helper.token}` } });
    assert.strictEqual(file.status, 200);

    // The family fills in the profile, so helpers can edit it.
    const edit = await call('PATCH', `/patients/${patientId}`, { knownConditions: ['Stroke 2025'] }, helper.token);
    assert.strictEqual(edit.status, 200);
    assert.deepStrictEqual(edit.body.patient.knownConditions, ['Stroke 2025']);
  });

  test('only the owner can delete records or manage family', async () => {
    assert.strictEqual((await call('DELETE', `/documents/${helperDocId}`, undefined, helper.token)).status, 403);
    assert.strictEqual((await call('POST', `/patients/${patientId}/family`, { phone: stranger.phone }, helper.token)).status, 403);
    assert.strictEqual((await call('DELETE', `/patients/${patientId}/family/${helper.id}`, undefined, helper.token)).status, 403);
    // The owner can delete a record the helper added.
    assert.strictEqual((await call('DELETE', `/documents/${helperDocId}`, undefined, owner.token)).status, 204);
  });

  test('strangers get 404 everywhere', async () => {
    const t = stranger.token;
    assert.strictEqual((await call('GET', `/patients/${patientId}`, undefined, t)).status, 404);
    assert.strictEqual((await call('GET', `/sessions?patientId=${patientId}`, undefined, t)).status, 404);
    assert.strictEqual((await call('GET', `/sessions/${sessionId}/documents`, undefined, t)).status, 404);
    assert.strictEqual((await call('GET', `/documents/${billId}`, undefined, t)).status, 404);
    assert.strictEqual((await call('GET', `/patients/${patientId}/share-log`, undefined, t)).status, 404);
    assert.strictEqual((await call('POST', `/patients/${patientId}/share-log`, { action: 'qr_shown' }, t)).status, 404);
  });

  test('sharing history: link creation is logged by the server, the rest by the app', async () => {
    const link = await call('POST', `/sessions/${sessionId}/share`, { ttlHours: 24 }, helper.token);
    assert.strictEqual(link.status, 201);

    const bad = await call('POST', `/patients/${patientId}/share-log`, { action: 'hacked' }, helper.token);
    assert.strictEqual(bad.status, 400);
    const r = await call('POST', `/patients/${patientId}/share-log`, { action: 'doctor_mode_opened', sessionId }, helper.token);
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.body.event.text, 'Doctor Mode opened by Lakshmi');

    const log = await call('GET', `/patients/${patientId}/share-log`, undefined, owner.token);
    assert.strictEqual(log.status, 200);
    assert.deepStrictEqual(log.body.events.map((e) => e.action), ['doctor_mode_opened', 'link_created']);
    assert.strictEqual(log.body.events[1].text, 'Share link created (valid 24 h) by Lakshmi');

    // The owner can revoke a link a helper made.
    assert.strictEqual((await call('DELETE', `/share/${link.body.token}`, undefined, owner.token)).status, 204);
  });

  test('after removal, the helper loses access', async () => {
    const r = await call('DELETE', `/patients/${patientId}/family/${helper.id}`, undefined, owner.token);
    assert.strictEqual(r.status, 204);
    assert.strictEqual((await call('GET', `/patients/${patientId}`, undefined, helper.token)).status, 404);
    assert.strictEqual((await call('DELETE', `/patients/${patientId}/family/${helper.id}`, undefined, owner.token)).status, 404);
  });
});
