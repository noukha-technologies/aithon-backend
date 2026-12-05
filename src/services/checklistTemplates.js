'use strict';

// What a specialist needs to see, per specialty. Each rule is deterministic so the
// app can explain exactly why something is "missing".
//
// match(fact, text)   -> does this (non-rejected) fact satisfy the item?
// docKinds            -> a document of one of these kinds also satisfies it
// maxAgeDays          -> the satisfying fact or document must be at most this old
// requiredIf(ctx)     -> item only applies when this returns true (e.g. HbA1c if diabetic)
// prompt              -> what the voice assistant says when it is missing

const re = (pattern) => new RegExp(pattern, 'i');

const CARDIOLOGY = [
  {
    key: 'medications',
    label: 'Current medication list',
    match: (f) => f.type === 'medication',
    docKinds: ['prescription'],
    maxAgeDays: 365,
    prompt: 'I could not find a recent prescription. Can you scan his latest prescription or the medicine strips he takes now?',
  },
  {
    key: 'lipid_profile',
    label: 'Lipid profile (last 12 months)',
    match: (f, text) => f.type === 'lab_result' && re('cholesterol|ldl|hdl|triglycer|lipid').test(text),
    maxAgeDays: 365,
    prompt: 'There is no lipid profile from the last 12 months. Do you have a cholesterol test report from the lab?',
  },
  {
    key: 'ecg',
    label: 'ECG report',
    match: (f, text) => re('\\becg\\b|\\bekg\\b|electrocardiogra').test(text),
    prompt: 'I did not find an ECG. Has he had an ECG at either hospital? If so, please scan it.',
  },
  {
    key: 'echo',
    label: 'Echocardiogram (2D Echo)',
    match: (f, text) => re('echo|ejection fraction|\\blvef\\b|\\bef\\b').test(text),
    required: false,
    prompt: 'An echocardiogram report would help the cardiologist. Do you have a 2D Echo report?',
  },
  {
    key: 'blood_pressure',
    label: 'Recent blood pressure readings',
    match: (f, text) => f.type === 'vital' && re('bp|blood pressure|systolic|\\d{2,3}\\s*/\\s*\\d{2,3}').test(text),
    maxAgeDays: 180,
    prompt: 'I have no recent blood pressure readings. You can tell me his last few readings and I will add them.',
  },
  {
    key: 'hba1c',
    label: 'HbA1c (diabetes control)',
    match: (f, text) => f.type === 'lab_result' && re('hba1c|glycated|a1c').test(text),
    maxAgeDays: 180,
    requiredIf: (ctx) => ctx.isDiabetic,
    prompt: 'His records mention diabetes but there is no recent HbA1c test. Do you have one?',
  },
  {
    key: 'kidney_function',
    label: 'Kidney function (creatinine / eGFR)',
    match: (f, text) => f.type === 'lab_result' && re('creatinine|egfr|urea').test(text),
    maxAgeDays: 365,
    required: false,
    prompt: 'A kidney function test such as creatinine helps the doctor choose medicines. Do you have one?',
  },
  {
    key: 'discharge_summaries',
    label: 'Discharge summary for each hospital stay',
    // Special rule handled in gaps.js: every admission needs a discharge summary document.
    docKinds: ['discharge_summary'],
    special: 'discharge',
    prompt: 'His records mention a hospital admission but I do not have the discharge summary. Can you find and scan it?',
  },
  {
    key: 'allergies',
    label: 'Known allergies',
    match: (f) => f.type === 'allergy',
    special: 'allergies',
    prompt: 'Does your father have any allergies to medicines or food? Just tell me, or say none.',
  },
];

const GENERAL = [
  CARDIOLOGY.find((i) => i.key === 'medications'),
  CARDIOLOGY.find((i) => i.key === 'discharge_summaries'),
  CARDIOLOGY.find((i) => i.key === 'allergies'),
  {
    key: 'recent_labs',
    label: 'Recent lab reports (last 6 months)',
    match: (f) => f.type === 'lab_result',
    docKinds: ['lab_report'],
    maxAgeDays: 180,
    prompt: 'Do you have any lab reports from the last six months?',
  },
];

const TEMPLATES = { cardiology: CARDIOLOGY, general: GENERAL };

function getTemplate(specialty) {
  return TEMPLATES[(specialty || '').toLowerCase()] || GENERAL;
}

// Initial checklist stored on a new session.
function initialChecklist(specialty) {
  return getTemplate(specialty).map((item) => ({
    key: item.key,
    label: item.label,
    required: item.required !== false,
    status: 'pending',
    prompt: item.prompt,
  }));
}

module.exports = { getTemplate, initialChecklist, SPECIALTIES: Object.keys(TEMPLATES) };
