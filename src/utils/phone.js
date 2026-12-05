'use strict';

// Turns an Indian mobile number into one fixed form: +91 and 10 digits.
// Accepts "9876543210", "+919876543210", "919876543210", "09876543210",
// with or without spaces and dashes. Returns '' when it is not a valid number.
function normalizePhone(value) {
  if (typeof value !== 'string') return '';
  const compact = value.replace(/[\s-]/g, '');
  const match = /^(?:\+91|91|0)?([6-9]\d{9})$/.exec(compact);
  return match ? `+91${match[1]}` : '';
}

module.exports = { normalizePhone };
