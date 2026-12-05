'use strict';

// Swaps the demo record images in the existing Dhanam visit for freshly generated ones, through the
// app's own API: deletes only the documents whose file name is in manifest.json, uploads the new
// files to the same patient and visit, waits for AI extraction, repairs day/month swaps in extracted
// dates (e.g. 09/12/2024 read as 12 Sep), then confirms the facts so the doctor's link shows them.
//   node scripts/demo-data/replace_dhanam_records.js [apiUrl]
// Same account, patient and visit. Nothing else is changed.

const fs = require('fs');
const path = require('path');

const BASE = (process.argv[2] || 'https://hackathon-api.noukha.in').replace(/\/$/, '');
const DIR = path.join(__dirname, '..', '..', 'samples', 'dhanam');
const PHONE = process.env.DEMO_PHONE || '8508508508';
const OTP = process.env.DEMO_OTP || '1234';
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg' };
const DAY = 24 * 3600 * 1000;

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

// 2024-12-09 read from "09/12/2024" as 2024-09-12: swap back if that lands nearer the record's date.
function fixedDate(factDate, docDate) {
  if (!factDate || !docDate) return null;
  const f = new Date(factDate);
  const d = new Date(docDate);
  if (f.getUTCDate() > 12) return null;
  const swapped = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCDate() - 1, f.getUTCMonth() + 1));
  if (swapped.getUTCMonth() !== f.getUTCDate() - 1) return null;
  const before = Math.abs(f - d);
  const after = Math.abs(swapped - d);
  return before > 20 * DAY && after < before && after <= 60 * DAY ? swapped.toISOString().slice(0, 10) : null;
}

async function main() {
  const { sessionId, patientId } = JSON.parse(fs.readFileSync(path.join(DIR, 'loaded.json'), 'utf8'));
  token = (await call('POST', '/auth/login', { phone: PHONE, otp: OTP })).access_token;

  const { patient } = await call('GET', `/patients/${patientId}`);
  console.log(`patient ${patient.name} (${patient.relation}), visit ${sessionId}`);

  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
  const names = new Set(manifest.map((r) => r.file));
  const existing = (await call('GET', `/sessions/${sessionId}/documents`)).documents;
  const old = existing.filter((d) => names.has(d.file?.name));
  console.log(`replacing ${old.length} of ${existing.length} documents`);
  for (const d of old) await call('DELETE', `/documents/${d.id}`);

  for (const r of manifest) {
    const form = new FormData();
    form.append('file', new Blob([fs.readFileSync(path.join(DIR, r.file))], { type: MIME[path.extname(r.file)] }), r.file);
    for (const k of ['kind', 'source', 'providerName', 'providerType', 'category', 'doctorName']) form.append(k, r[k]);
    form.append('docDate', r.date);
    form.append('note', 'Synthetic demo record');
    await call('POST', `/sessions/${sessionId}/documents`, form);
    process.stdout.write('.');
    await new Promise((res) => setTimeout(res, 400));
  }

  const t0 = Date.now();
  let docs = [];
  while (Date.now() - t0 < 600000) {
    docs = (await call('GET', `/sessions/${sessionId}/documents`)).documents;
    if (docs.every((d) => d.status !== 'processing')) break;
    await new Promise((res) => setTimeout(res, 5000));
  }
  console.log(`\nextraction finished in ${Math.round((Date.now() - t0) / 1000)}s`);
  for (const d of docs.sort((a, b) => String(a.docDate).localeCompare(String(b.docDate)))) {
    console.log(`  ${String(d.docDate).slice(0, 10)}  ${d.status.padEnd(9)} ${String(d.factCount).padStart(2)} facts  ${d.file?.name}${d.error ? `  ERROR ${d.error}` : ''}`);
  }

  const docDate = new Map(docs.map((d) => [d.id, d.docDate]));
  const facts = (await call('GET', `/sessions/${sessionId}/facts`)).facts;
  let fixed = 0;
  for (const f of facts) {
    const date = fixedDate(f.date, docDate.get(f.documentId));
    if (!date) continue;
    await call('PATCH', `/facts/${f.id}`, { date });
    fixed += 1;
  }
  console.log(`fixed ${fixed} day/month swapped dates`);

  const pending = facts.filter((f) => f.verification === 'pending').map((f) => f.id);
  if (pending.length) await call('POST', `/sessions/${sessionId}/facts/bulk-verify`, { ids: pending, verification: 'confirmed' });
  console.log(`confirmed ${pending.length} facts (${facts.length} total)`);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
