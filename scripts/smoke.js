'use strict';

// End-to-end check of the CareBridge demo flow against any running backend.
//   npm run smoke                                   -> http://localhost:5000
//   npm run smoke -- https://hackathon-api.noukha.in
//   npm run smoke -- <url> ./samples                -> uploads every pdf/jpg/png in ./samples
// Creates a throwaway user each run. Exit code 1 on the first failure.

const fs = require('fs');
const path = require('path');

const BASE = (process.argv[2] || process.env.API_URL || 'http://localhost:5000').replace(/\/$/, '');
const SAMPLES = process.argv[3];
const MIME = { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

let token;
const t0 = Date.now();

function step(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) {
    process.exitCode = 1;
    throw new Error(`stopped at: ${name}`);
  }
}

async function call(method, p, body) {
  const headers = {};
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${p}`, { method, headers, body: payload });
  const json = await res.json().catch(() => null);
  return { status: res.status, data: json?.data ?? json, raw: json };
}

function uploads() {
  if (SAMPLES) {
    return fs.readdirSync(SAMPLES)
      .filter((f) => MIME[path.extname(f).toLowerCase()])
      .map((f) => ({ name: f, mime: MIME[path.extname(f).toLowerCase()], bytes: fs.readFileSync(path.join(SAMPLES, f)) }));
  }
  // Placeholders: only meaningful while the backend uses mock extraction.
  const fake = Buffer.from('%PDF-1.4 synthetic placeholder');
  return ['prescription-city-general.pdf', 'lipid-lab-report.pdf', 'discharge-summary-lakeview.pdf']
    .map((name) => ({ name, mime: 'application/pdf', bytes: fake }));
}

async function main() {
  console.log(`CareBridge smoke test -> ${BASE}\n`);

  const health = await call('GET', '/health');
  step('health', health.status === 200 && health.raw?.database === 'connected', `database ${health.raw?.database}`);

  const stamp = Date.now();
  const reg = await call('POST', '/auth/register', { name: 'Smoke Tester', phone: `9${String(stamp).slice(-9).padStart(9, '0')}`, age: 30, otp: process.env.SMOKE_OTP || '1234' });
  token = reg.data?.access_token;
  step('register', [200, 201].includes(reg.status) && !!token, reg.raw?.message);

  const p = await call('POST', '/patients', { name: 'Raman Krishnan', relation: 'father', sex: 'male', dob: '1961-04-02' });
  step('create patient', p.status === 201, p.raw?.message);

  const s = await call('POST', '/sessions', { patientId: p.data.patient.id, specialty: 'cardiology', doctorName: 'Dr. Meera Iyer' });
  step('create session + checklist', s.status === 201 && s.data.session.checklist.length > 0, `${s.data?.gaps?.length} gaps`);
  const sid = s.data.session.id;

  for (const f of uploads()) {
    const form = new FormData();
    form.append('file', new Blob([f.bytes], { type: f.mime }), f.name);
    form.append('source', f.mime === 'application/pdf' ? 'pdf' : 'scan');
    const u = await call('POST', `/sessions/${sid}/documents`, form);
    step(`upload ${f.name}`, u.status === 202, u.raw?.message);
  }

  let docs = [];
  const started = Date.now();
  while (Date.now() - started < 180000) {
    docs = (await call('GET', `/sessions/${sid}/documents`)).data.documents;
    if (docs.every((d) => d.status !== 'processing')) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  const failed = docs.filter((d) => d.status !== 'extracted');
  step('extraction finished', failed.length === 0,
    failed.length ? failed.map((d) => `${d.file.name}: ${d.status} ${d.error || ''}`).join('; ') : `${Math.round((Date.now() - started) / 1000)}s`);
  for (const d of docs) console.log(`      ${d.file.name}: ${d.kind}, ${d.provider.name || 'no provider'}, ${d.docDate?.slice(0, 10) || 'no date'}, ${d.factCount} facts`);

  const facts = (await call('GET', `/sessions/${sid}/facts`)).data.facts;
  step('facts extracted with sources', facts.length > 0 && facts.every((f) => f.documentId), `${facts.length} facts`);

  const gaps = await call('GET', `/sessions/${sid}/gaps`);
  console.log(`      checklist: ${gaps.data.checklist.map((c) => `${c.key}=${c.status}`).join(', ')}`);

  const v = await call('POST', `/sessions/${sid}/facts/bulk-verify`, { all: true });
  step('verify all', v.status === 200, `${v.data?.updated} verified`);

  const h = await call('GET', `/sessions/${sid}/history`);
  step('history', h.status === 200 && h.data.timeline.length > 0,
    `${h.data.medications.length} meds, ${h.data.medicationConflicts.length} conflicts, ${h.data.labs.length} labs`);

  const sum = await call('POST', `/sessions/${sid}/summary`);
  step('summary', sum.status === 200 && !!sum.data.summary?.text, sum.raw?.message);
  console.log(`      "${sum.data.summary.text.slice(0, 160)}..."`);

  const sh = await call('POST', `/sessions/${sid}/share`, { ttlHours: 24 });
  step('share link', sh.status === 201, sh.data?.url);

  const page = await fetch(sh.data.url);
  const html = await page.text();
  step('clinician page at the share url', page.status === 200 && html.includes('Patient history'), `${page.status} ${page.headers.get('content-type')}`);

  const saved = token;
  token = undefined;
  const pub = await call('GET', `/share/${sh.data.token}`);
  step('public clinician view', pub.status === 200 && !!pub.data.disclaimer, `${pub.data.counts?.facts} verified facts`);
  const file = await fetch(`${BASE}/share/${sh.data.token}/documents/${pub.data.documents[0].id}/file`);
  step('public original file', file.status === 200, file.headers.get('content-type'));
  token = saved;

  await call('DELETE', `/share/${sh.data.token}`);
  token = undefined;
  step('revoked link answers 410', (await call('GET', `/share/${sh.data.token}`)).status === 410);

  console.log(`\nAll steps passed in ${Math.round((Date.now() - t0) / 1000)}s. Session ${sid}`);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exitCode = 1;
});
