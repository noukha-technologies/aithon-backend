'use strict';

// No database needed: different names for the same lab test become one trend.
const { test } = require('node:test');
const assert = require('node:assert');
const { consolidateLabs } = require('../src/services/history');

let n = 0;
const lab = (date, name, value, documentKind = 'lab_report') => ({
  id: `l${++n}`, type: 'lab_result', date, provider: 'City Lab', documentKind, data: { name, value },
});

test('aliases merge into one test, and a doctor quoting a lab value is not a new reading', () => {
  const labs = consolidateLabs([
    lab('2023-12-06', 'HbA1c (Glycated Haemoglobin)', '8.2'),
    lab('2024-06-10', 'HbA1c', '7.8'),
    lab('2024-06-10', 'FBS', '152'),
    lab('2024-06-14', 'Fasting glucose', '152', 'prescription'),
    lab('2024-12-09', 'LDL Cholesterol', '138'),
    lab('2025-01-08', 'LDL', '138', 'prescription'),
    lab('2025-12-08', 'TG', '148'),
    lab('2025-12-08', 'Triglycerides', '148'),
    lab('2025-12-08', 'Urine Albumin / Creatinine Ratio (ACR)', '18'),
    lab('2025-12-08', 'Serum Creatinine', '0.8'),
    lab('2024-03-15', 'Capillary blood glucose (fasting)', '142', 'prescription'),
  ]);
  const by = Object.fromEntries(labs.map((l) => [l.name, l]));
  assert.deepStrictEqual(Object.keys(by).sort(), [
    'Capillary blood glucose (fasting)', 'Fasting blood glucose', 'HbA1c', 'LDL cholesterol',
    'Serum creatinine', 'Triglycerides', 'Urine albumin/creatinine ratio (ACR)',
  ]);
  assert.deepStrictEqual(by.HbA1c.trend.map((t) => t.value), ['7.8', '8.2']);
  assert.strictEqual(by.HbA1c.latest.value, '7.8');
  assert.strictEqual(by['Fasting blood glucose'].trend.length, 1);
  assert.strictEqual(by['LDL cholesterol'].trend.length, 1);
  assert.strictEqual(by.Triglycerides.trend.length, 1);
});

test('unknown tests keep their own name', () => {
  const labs = consolidateLabs([lab('2026-01-01', 'Vitamin D3', '22'), lab('2026-01-01', 'TSH', '2.1')]);
  assert.deepStrictEqual(labs.map((l) => l.name).sort(), ['TSH', 'Vitamin D3']);
});
