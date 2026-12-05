'use strict';

// No database needed: the diabetes checklist rules.
const { test } = require('node:test');
const assert = require('node:assert');
const { getTemplate, initialChecklist } = require('../src/services/checklistTemplates');

const rule = (key) => getTemplate('diabetes').find((r) => r.key === key);

test('diabetes visits get the diabetes checklist (and its aliases)', () => {
  const keys = initialChecklist('diabetology').map((c) => c.key);
  for (const k of ['hba1c', 'glucose', 'kidney_function', 'urine_acr', 'lipid_profile', 'eye_exam', 'foot_exam', 'allergies']) {
    assert.ok(keys.includes(k), k);
  }
});

test('a doctor advising an eye check is not an eye exam result', () => {
  const eye = rule('eye_exam');
  const advice = 'procedure eye check-up (dilated fundus) book appointment.';
  assert.strictEqual(eye.match({ type: 'procedure' }, advice), false);
  assert.strictEqual(eye.advised({ type: 'procedure' }, advice), true);
  assert.strictEqual(eye.match({ type: 'procedure' }, 'procedure dilated fundus examination no diabetic retinopathy'), true);
});

test('urine albumin does not count as kidney function, and vice versa', () => {
  const acr = 'lab_result urine albumin / creatinine ratio (acr) 34';
  assert.strictEqual(rule('kidney_function').match({ type: 'lab_result' }, acr), false);
  assert.strictEqual(rule('urine_acr').match({ type: 'lab_result' }, acr), true);
  assert.strictEqual(rule('glucose').match({ type: 'lab_result' }, 'lab_result fbs 131'), true);
});

test('prompts do not assume the patient is male', () => {
  for (const s of ['cardiology', 'diabetes', 'general']) {
    for (const c of initialChecklist(s)) assert.doesNotMatch(c.prompt, /\b(he|his|him|father)\b/i, c.key);
  }
});
