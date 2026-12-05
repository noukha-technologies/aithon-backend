'use strict';

// Demo login number (not a real mobile number). Accepted with or without +91, saved as +911234567890.
const DEMO_PHONE = '1234567890';

// Turns an Indian mobile number into one fixed form: +91 and 10 digits.
// Accepts "9876543210", "+919876543210", "919876543210", "09876543210",
// with or without spaces and dashes. Returns '' when it is not a valid number.
// The demo number 1234567890 is also accepted.
function normalizePhone(value) {
  if (typeof value !== 'string') return '';
  const compact = value.replace(/[\s-]/g, '');
  const match = /^(?:\+91|91|0)?(\d{10})$/.exec(compact);
  if (!match) return '';
  const digits = match[1];
  return /^[6-9]/.test(digits) || digits === DEMO_PHONE ? `+91${digits}` : '';
}

module.exports = { normalizePhone, DEMO_PHONE };
