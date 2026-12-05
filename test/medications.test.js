'use strict';

// No database needed: current vs stopped medicines, and which dose differences are real conflicts.
const { test } = require('node:test');
const assert = require('node:assert');
const { consolidateMedications } = require('../src/services/history');

let n = 0;
const med = (date, provider, data, snippet = '') => ({ id: `f${++n}`, type: 'medication', date, provider, data, source: { snippet } });
const G = 'Greenfield Hospital';
const S = 'SugarWise Clinic';

test('planned dose changes are history, a stopped medicine is past', () => {
  const { medications, pastMedications, conflicts } = consolidateMedications([
    med('2023-12-08', G, { name: 'Metformin', dose: '500 mg', frequency: 'twice daily (1-0-1)' }),
    med('2024-06-14', G, { name: 'Glimepiride', dose: '1 mg', frequency: 'once daily (1-0-0)', notes: 'NEW' }),
    med('2024-12-16', G, { name: 'Metformin', dose: '500 mg', frequency: 'BD' }),
    med('2025-01-08', S, { name: 'Metformin', dose: '1000 mg', frequency: 'twice daily' }, 'Increase Tab Metformin to 1000 mg twice daily.'),
    med('2025-01-08', S, { name: 'Glimepiride', dose: '1 mg', frequency: 'once daily' }, 'Continue Tab Glimepiride 1 mg once daily.'),
    med('2025-01-08', S, { name: 'Atorvastatin', dose: '10 mg', frequency: 'at night' }),
    med('2025-06-12', S, { name: 'Glimepiride', notes: 'STOP' }, 'Tab. Glimepiride - STOP'),
    med('2025-06-12', S, { name: 'Sitagliptin', dose: '100 mg', frequency: 'once daily (1-0-0)' }),
    med('2026-06-11', S, { name: 'Metformin', dose: '1000 mg', frequency: 'twice daily (BD)' }),
    med('2026-06-11', S, { name: 'Atorvastatin', dose: '10 mg', frequency: 'at night (HS)' }),
    med('2026-06-11', S, { name: 'Sitagliptin', dose: '100 mg', frequency: 'OD' }),
  ]);

  assert.deepStrictEqual(medications.map((m) => m.name).sort(), ['Atorvastatin', 'Metformin', 'Sitagliptin']);
  assert.ok(medications.every((m) => !m.hasConflict && m.status === 'current'));
  assert.strictEqual(conflicts.length, 0);
  const metformin = medications.find((m) => m.name === 'Metformin');
  assert.strictEqual(metformin.dose, '1000 mg');
  assert.deepStrictEqual(metformin.history.map((h) => h.dose), ['500 mg', '1000 mg']);

  assert.strictEqual(pastMedications.length, 1);
  assert.strictEqual(pastMedications[0].name, 'Glimepiride');
  assert.strictEqual(pastMedications[0].status, 'stopped');
  assert.strictEqual(pastMedications[0].stoppedOn, '2025-06-12');
});

test('two providers with different doses and no stated change is a conflict', () => {
  const { medications, conflicts } = consolidateMedications([
    med('2026-03-21', 'Lakeview', { name: 'Amlodipine', dose: '10 mg', frequency: 'once daily (1-0-0)' }),
    med('2026-09-14', 'City General', { name: 'Amlodipine', dose: '5 mg', frequency: 'once daily (1-0-0)' }),
    med('2026-03-21', 'Lakeview', { name: 'Metformin', dose: '500 mg', frequency: 'twice daily (1-0-1)' }),
    med('2026-09-14', 'City General', { name: 'Metformin', dose: '500mg', frequency: 'BD' }),
  ]);
  assert.strictEqual(conflicts.length, 1);
  assert.strictEqual(conflicts[0].name, 'Amlodipine');
  assert.strictEqual(conflicts[0].variants.length, 2);
  assert.strictEqual(medications.find((m) => m.name === 'Amlodipine').hasConflict, true);
  assert.strictEqual(medications.find((m) => m.name === 'Metformin').hasConflict, false);
});

test('a medicine left off the same prescriber\'s later list is not current', () => {
  const { medications, pastMedications } = consolidateMedications([
    med('2025-01-01', G, { name: 'Pantoprazole', dose: '40 mg', frequency: 'OD' }),
    med('2025-01-01', G, { name: 'Metformin', dose: '500 mg', frequency: 'BD' }),
    med('2025-04-01', G, { name: 'Metformin', dose: '500 mg', frequency: 'BD' }),
  ]);
  assert.deepStrictEqual(medications.map((m) => m.name), ['Metformin']);
  assert.strictEqual(pastMedications[0].name, 'Pantoprazole');
  assert.strictEqual(pastMedications[0].status, 'not_continued');
});

test('"do not stop" is not a stop', () => {
  const { medications } = consolidateMedications([
    med('2025-01-01', G, { name: 'Clopidogrel', dose: '75 mg', frequency: 'OD', notes: 'Do not stop without advice' }),
  ]);
  assert.strictEqual(medications.length, 1);
});
