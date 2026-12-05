'use strict';

// Loads the synthetic Lakshmi Devi records into the demo account through the app's own API
// (sign up / log in, patient, care visit, record uploads -> GridFS + AI extraction).
//   node scripts/demo-data/load_lakshmi_records.js [apiUrl]
// Refuses to run if the account already has a patient, so it never duplicates or changes data.

const fs = require('fs');
const path = require('path');

const BASE = (process.argv[2] || 'https://hackathon-api.noukha.in').replace(/\/$/, '');
const DIR = path.join(__dirname, '..', '..', 'samples', 'lakshmi-devi');
const PHONE = process.env.DEMO_PHONE || '8508508508';
const OTP = process.env.DEMO_OTP || '1234';
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg' };

let token;
async function call(method, p, body) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  let payload = body;
  if (body !== undefined && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${p}`, { method, headers, body: payload });
  const json = await res.json().catch(() => null);
  if (res.status >= 400) throw new Error(`${method} ${p} -> ${res.status} ${json?.message || ''}`);
  return json?.data;
}

async function main() {
  let auth;
  try {
    auth = await call('POST', '/auth/login', { phone: PHONE, otp: OTP });
    console.log(`logged in as existing user ${PHONE}`);
  } catch (err) {
    if (!/404/.test(err.message)) throw err;
    auth = await call('POST', '/auth/register', { name: 'Arun Kumar', phone: PHONE, age: 29, otp: OTP });
    console.log(`created caregiver account ${PHONE} (Arun Kumar, son)`);
  }
  token = auth.access_token;

  const existing = (await call('GET', '/patients')).patients;
  if (existing.length) {
    throw new Error(`account ${PHONE} already has ${existing.length} patient(s): ${existing.map((p) => p.name).join(', ')}. Not changing anything.`);
  }

  const { patient } = await call('POST', '/patients', {
    name: 'Lakshmi Devi', relation: 'mother', sex: 'female', dob: '1972-08-10',
    knownConditions: ['Type 2 Diabetes Mellitus'],
  });
  const { session } = await call('POST', '/sessions', {
    patientId: patient.id, specialty: 'general', doctorName: 'New diabetologist (first visit)',
    appointmentAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
  });
  console.log(`patient ${patient.id} (Lakshmi Devi, mother)  visit ${session.id}`);

  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
  for (const r of manifest) {
    const form = new FormData();
    const bytes = fs.readFileSync(path.join(DIR, r.file));
    form.append('file', new Blob([bytes], { type: MIME[path.extname(r.file)] }), r.file);
    for (const k of ['kind', 'source', 'providerName', 'providerType', 'category', 'doctorName']) form.append(k, r[k]);
    form.append('docDate', r.date);
    form.append('note', 'Synthetic demo record');
    const { document } = await call('POST', `/sessions/${session.id}/documents`, form);
    console.log(`uploaded ${r.file} -> ${document.id}`);
    await new Promise((res) => setTimeout(res, 400));
  }

  const t0 = Date.now();
  let docs = [];
  while (Date.now() - t0 < 300000) {
    docs = (await call('GET', `/sessions/${session.id}/documents`)).documents;
    if (docs.every((d) => d.status !== 'processing')) break;
    await new Promise((res) => setTimeout(res, 4000));
  }
  console.log(`\nextraction finished in ${Math.round((Date.now() - t0) / 1000)}s`);
  for (const d of docs.sort((a, b) => String(a.docDate).localeCompare(String(b.docDate)))) {
    console.log(`  ${String(d.docDate).slice(0, 10)}  ${d.status.padEnd(9)} ${String(d.factCount).padStart(2)} facts  ${d.kind.padEnd(17)} ${d.provider?.name}  ${d.file?.name}${d.error ? `  ERROR ${d.error}` : ''}`);
  }
  fs.writeFileSync(path.join(DIR, 'loaded.json'), JSON.stringify({ base: BASE, phone: PHONE, patientId: patient.id, sessionId: session.id }, null, 2));
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
