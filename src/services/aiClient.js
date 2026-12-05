'use strict';

const config = require('../config/env');
const httpError = require('../utils/httpError');

// Calls the AI service. When AI_SERVICE_URL is empty (or AI_MOCK=true) it answers with
// realistic fake data, so the mobile and web apps can be built before the AI side is ready.

function headers(extra = {}) {
  return config.aiServiceKey ? { 'X-Service-Key': config.aiServiceKey, ...extra } : extra;
}

function useMock() {
  return config.aiMock || !config.aiServiceUrl;
}

async function callAi(path, init, timeoutMs) {
  let res;
  try {
    res = await fetch(`${config.aiServiceUrl.replace(/\/$/, '')}${path}`, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw httpError(502, `AI service unreachable: ${err.message}`);
  }
  const text = await res.text();
  if (!res.ok) throw httpError(502, `AI service ${path} answered ${res.status}: ${text.slice(0, 300)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw httpError(502, `AI service ${path} returned invalid JSON`);
  }
}

// Contract: returns { kind, provider: {name, type}, docDate, facts: [{type, data, date, confidence, source: {page, snippet}}] }
async function extract(buffer, { filename, mime, kind, providerName, providerType }) {
  if (useMock()) return mockExtract({ filename, kind, providerName, providerType });

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mime }), filename || 'upload');
  if (kind) form.append('kind', kind);
  if (providerName) form.append('providerName', providerName);
  if (providerType) form.append('providerType', providerType);
  return callAi('/v1/extract', { method: 'POST', headers: headers(), body: form }, 120000);
}

// Contract: body { patient, specialty, facts } -> { text }
async function summarize(payload) {
  if (useMock()) return mockSummarize(payload);
  return callAi('/v1/summarize', {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  }, 60000);
}

// ---------- mock data (synthetic, for development only) ----------

function guessKind(filename = '', kind) {
  if (kind && kind !== 'other') return kind;
  const n = filename.toLowerCase();
  if (/discharge/.test(n)) return 'discharge_summary';
  if (/lab|lipid|report|blood|test/.test(n)) return 'lab_report';
  if (/echo|ecg|xray|scan/.test(n)) return 'imaging';
  return 'prescription';
}

function mockExtract({ filename, kind, providerName, providerType }) {
  const k = guessKind(filename, kind);
  const samples = {
    prescription: {
      provider: { name: providerName || 'City General Hospital', type: providerType || 'hospital' },
      docDate: '2026-09-14',
      category: 'heart',
      doctor: { name: 'Dr. R. Kumar' },
      facts: [
        { type: 'diagnosis', data: { name: 'Hypertension' }, confidence: 0.93, source: { page: 1, snippet: 'Dx: HTN' } },
        { type: 'diagnosis', data: { name: 'Type 2 diabetes mellitus' }, confidence: 0.9, source: { page: 1, snippet: 'T2DM on OHA' } },
        { type: 'medication', data: { name: 'Amlodipine', dose: '5 mg', frequency: 'once daily' }, confidence: 0.91, source: { page: 1, snippet: 'Tab Amlodipine 5mg OD' } },
        { type: 'medication', data: { name: 'Metformin', dose: '500 mg', frequency: 'twice daily' }, confidence: 0.88, source: { page: 1, snippet: 'Tab Metformin 500 BD' } },
        { type: 'vital', data: { name: 'Blood pressure', value: '150/94', unit: 'mmHg' }, confidence: 0.86, source: { page: 1, snippet: 'BP 150/94' } },
      ],
    },
    lab_report: {
      provider: { name: providerName || 'Precision Diagnostics Lab', type: providerType || 'lab' },
      docDate: '2026-10-02',
      category: 'blood_tests',
      facts: [
        { type: 'lab_result', data: { name: 'LDL cholesterol', value: '162', unit: 'mg/dL', refRange: '<100', flag: 'high' }, confidence: 0.95, source: { page: 1, snippet: 'LDL Cholesterol 162 mg/dL' } },
        { type: 'lab_result', data: { name: 'HDL cholesterol', value: '38', unit: 'mg/dL', refRange: '>40', flag: 'low' }, confidence: 0.94, source: { page: 1, snippet: 'HDL 38' } },
        { type: 'lab_result', data: { name: 'Triglycerides', value: '210', unit: 'mg/dL', refRange: '<150', flag: 'high' }, confidence: 0.93, source: { page: 1, snippet: 'Triglycerides 210' } },
        { type: 'lab_result', data: { name: 'Serum creatinine', value: '1.1', unit: 'mg/dL', refRange: '0.7-1.3', flag: 'normal' }, confidence: 0.92, source: { page: 2, snippet: 'Creatinine 1.1' } },
      ],
    },
    discharge_summary: {
      provider: { name: providerName || 'Lakeview Heart & Multispeciality Hospital', type: providerType || 'hospital' },
      docDate: '2026-03-21',
      category: 'heart',
      doctor: { name: 'Dr. S. Meena' },
      facts: [
        { type: 'admission', data: { name: 'Admitted for chest pain, unstable angina', notes: '18-21 Mar 2026' }, date: '2026-03-18', confidence: 0.9, source: { page: 1, snippet: 'Admitted with c/o chest pain' } },
        { type: 'procedure', data: { name: 'ECG', notes: 'ST depression V4-V6' }, date: '2026-03-18', confidence: 0.87, source: { page: 1, snippet: 'ECG: ST depression' } },
        { type: 'medication', data: { name: 'Atorvastatin', dose: '40 mg', frequency: 'at night' }, confidence: 0.9, source: { page: 2, snippet: 'Tab Atorvastatin 40 HS' } },
        { type: 'medication', data: { name: 'Amlodipine', dose: '10 mg', frequency: 'once daily' }, confidence: 0.85, source: { page: 2, snippet: 'Tab Amlodipine 10 OD' } },
        { type: 'allergy', data: { name: 'Sulfa drugs', notes: 'rash' }, confidence: 0.8, source: { page: 1, snippet: 'Allergy: Sulpha' } },
        { type: 'followup', data: { name: 'Cardiology review in 6 weeks' }, confidence: 0.8, source: { page: 2, snippet: 'Review after 6 wks' } },
      ],
    },
    imaging: {
      provider: { name: providerName || 'Lakeview Heart & Multispeciality Hospital', type: providerType || 'hospital' },
      docDate: '2026-03-19',
      category: 'heart',
      facts: [
        { type: 'procedure', data: { name: '2D Echocardiogram', value: 'LVEF 50%', notes: 'mild LV hypertrophy' }, confidence: 0.88, source: { page: 1, snippet: '2D Echo: LVEF 50%' } },
      ],
    },
  };
  const s = samples[k] || samples.prescription;
  return Promise.resolve({ kind: k, ...s, mock: true });
}

function mockSummarize({ patient, specialty, facts }) {
  const pick = (type) => facts.filter((f) => f.type === type).map((f) => f.data?.name).filter(Boolean);
  const meds = facts.filter((f) => f.type === 'medication').map((f) => `${f.data.name} ${f.data.dose || ''}`.trim());
  const text = [
    `${patient?.name || 'The patient'} is being seen for a ${specialty} consultation.`,
    pick('diagnosis').length ? `Known conditions: ${[...new Set(pick('diagnosis'))].join(', ')}.` : '',
    pick('admission').length ? `Past admissions: ${pick('admission').join('; ')}.` : '',
    meds.length ? `Current medicines per records: ${[...new Set(meds)].join(', ')}.` : '',
    pick('allergy').length ? `Allergies: ${pick('allergy').join(', ')}.` : '',
    '(Draft summary generated from caregiver-verified records. Not a diagnosis.)',
  ].filter(Boolean).join(' ');
  return Promise.resolve({ text, mock: true });
}

module.exports = { extract, summarize, useMock };
