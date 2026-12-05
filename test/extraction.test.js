'use strict';

// No database needed: checks the AI category codes map to the names the app shows.
const { test } = require('node:test');
const assert = require('node:assert');
const { categoryLabel } = require('../src/services/extraction');

test('AI category codes map to app folder names', () => {
  assert.strictEqual(categoryLabel('brain_nerves'), 'Brain & Nerves');
  assert.strictEqual(categoryLabel('BLOOD_TESTS'), 'Blood tests');
  assert.strictEqual(categoryLabel('heart'), 'Heart');
  assert.strictEqual(categoryLabel('unknown'), null);
  assert.strictEqual(categoryLabel(undefined), null);
});
