'use strict';

// Gets an access token for testing the AI console / voice agent, with a care session that has data.
//   node scripts/console-login.js [apiUrl] [samplesDir]
// Uses (or creates) the console test caregiver, phone 9000000417. First run adds a patient, a cardiology session
// and uploads the sample records. Prints the access token (valid ~15 min; run again for a new one).

const fs = require('fs');
const path = require('path');

const BASE = (process.argv[2] || 'https://hackathon-api.noukha.in').replace(/\/$/, '');
const SAMPLES = process.argv[3] || 'samples';
const PHONE = process.env.CONSOLE_PHONE || '9000000417';
const PASSWORD = process.env.CONSOLE_PASSWORD || 'carebridge-console-1';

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
  return { status: res.status, data: json?.data, message: json?.message };
}

async function main() {
  let r = await call('POST', '/auth/login', { phone: PHONE, password: PASSWORD });
  if (r.status !== 200) r = await call('POST', '/auth/register', { name: 'Priya (console test)', phone: PHONE, age: 34, password: PASSWORD });
  if (!r.data?.access_token) throw new Error(`login failed: ${r.status} ${r.message}`);
  token = r.data.access_token;

  let sessions = (await call('GET', '/sessions')).data.sessions;
  if (!sessions.length) {
    const p = await call('POST', '/patients', { name: 'Raman Krishnan', relation: 'father', sex: 'male', dob: '1961-04-02' });
    await call('POST', '/sessions', { patientId: p.data.patient.id, specialty: 'cardiology', doctorName: 'Dr. Meera Iyer' });
    sessions = (await call('GET', '/sessions')).data.sessions;
    for (const f of fs.readdirSync(SAMPLES).filter((n) => n.endsWith('.pdf'))) {
      const form = new FormData();
      form.append('file', new Blob([fs.readFileSync(path.join(SAMPLES, f))], { type: 'application/pdf' }), f);
      form.append('source', 'pdf');
      await call('POST', `/sessions/${sessions[0].id}/documents`, form);
      console.error(`uploaded ${f}`);
    }
  }
  const s = sessions[0];
  console.error(`caregiver ${PHONE}  session ${s.id} (${s.specialty}, ${s.doctorName || 'no doctor'})`);
  console.log(token);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
