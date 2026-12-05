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
    prompt: 'I could not find a recent prescription. Can you scan the latest prescription or the medicine strips taken now?',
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
    prompt: 'I did not find an ECG. Was an ECG done at either hospital? If so, please scan it.',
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
    prompt: 'I have no recent blood pressure readings. You can tell me the last few readings and I will add them.',
  },
  {
    key: 'hba1c',
    label: 'HbA1c (diabetes control)',
    match: (f, text) => f.type === 'lab_result' && re('hba1c|glycated|a1c').test(text),
    maxAgeDays: 180,
    requiredIf: (ctx) => ctx.isDiabetic,
    prompt: 'The records mention diabetes but there is no recent HbA1c test. Do you have one?',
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
    prompt: 'The records mention a hospital admission but I do not have the discharge summary. Can you find and scan it?',
  },
  {
    key: 'allergies',
    label: 'Known allergies',
    match: (f) => f.type === 'allergy',
    special: 'allergies',
    prompt: 'Are there any allergies to medicines or food? Just tell me, or say none.',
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

// Advice or a plan ("book appointment", "advised", "refer") is not a result.
const ADVICE = /\b(book|advise|advised|advice|refer|referred|plan|planned|due|schedule|to do|recommend)/i;
const isResult = (f, text) => f.type !== 'followup' && !ADVICE.test(text);

const DIABETES = [
  CARDIOLOGY.find((i) => i.key === 'medications'),
  {
    key: 'hba1c',
    label: 'HbA1c (last 3 months)',
    match: (f, text) => f.type === 'lab_result' && re('hba1c|glycated|a1c').test(text),
    maxAgeDays: 100,
    prompt: 'There is no HbA1c test from the last three months. Do you have a recent one from the lab?',
  },
  {
    key: 'glucose',
    label: 'Fasting / post-meal blood glucose (last 3 months)',
    match: (f, text) => /glucose|sugar|\bfbs\b|\bppbs\b/i.test(text) && ['lab_result', 'vital'].includes(f.type),
    maxAgeDays: 100,
    prompt: 'There is no recent blood sugar reading. Do you have a lab report or home glucometer readings?',
  },
  {
    key: 'kidney_function',
    label: 'Kidney function (creatinine / eGFR, last 12 months)',
    match: (f, text) => f.type === 'lab_result' && re('creatinine|egfr').test(text) && !re('albumin|acr').test(text),
    maxAgeDays: 365,
    prompt: 'There is no kidney function test from the last year. Do you have a creatinine or eGFR report?',
  },
  {
    key: 'urine_acr',
    label: 'Urine albumin (ACR, last 12 months)',
    match: (f, text) => f.type === 'lab_result' && /albumin|\bacr\b|microalbumin/i.test(text),
    maxAgeDays: 365,
    prompt: 'There is no urine albumin test from the last year. Do you have a urine ACR report?',
  },
  {
    key: 'lipid_profile',
    label: 'Lipid profile (last 12 months)',
    match: (f, text) => f.type === 'lab_result' && re('cholesterol|ldl|hdl|triglycer|lipid').test(text),
    maxAgeDays: 365,
    prompt: 'There is no cholesterol test from the last year. Do you have a lipid profile report?',
  },
  {
    key: 'eye_exam',
    label: 'Eye (retina) examination',
    match: (f, text) => re('retin|fundus|ophthalm|eye').test(text) && isResult(f, text),
    advised: (f, text) => re('retin|fundus|ophthalm|eye').test(text),
    maxAgeDays: 400,
    prompt: 'I could not find an eye examination report. Has an eye doctor checked the retina? If so, please scan the report.',
  },
  {
    key: 'foot_exam',
    label: 'Foot examination',
    match: (f, text) => re('foot|feet|monofilament|neuropath|pedal pulse').test(text) && isResult(f, text),
    advised: (f, text) => re('foot|feet|monofilament|neuropath').test(text),
    maxAgeDays: 400,
    required: false,
    prompt: 'I did not find a foot examination. Has a doctor checked the feet for feeling and circulation?',
  },
  CARDIOLOGY.find((i) => i.key === 'blood_pressure'),
  CARDIOLOGY.find((i) => i.key === 'discharge_summaries'),
  CARDIOLOGY.find((i) => i.key === 'allergies'),
];

const TEMPLATES = { cardiology: CARDIOLOGY, diabetes: DIABETES, general: GENERAL };
const ALIASES = { diabetology: 'diabetes', diabetic: 'diabetes', endocrinology: 'diabetes' };

function getTemplate(specialty) {
  const key = (specialty || '').toLowerCase();
  return TEMPLATES[ALIASES[key] || key] || GENERAL;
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
