'use strict';

const mongoose = require('mongoose');

const MIN_AGE = 13;
const MAX_AGE = 120;

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // Indian mobile number, always stored as +91 and 10 digits, e.g. +919876543210
    // (or the demo number +911234567890). See normalizePhone in src/utils/phone.js.
    phone: { type: String, required: true, trim: true, match: /^\+91([6-9]\d{9}|1234567890)$/ },
    age: { type: Number, required: true, min: MIN_AGE, max: MAX_AGE },
    // "admin" can use the admin routes. New sign ups are always "user";
    // make an admin with: npm run create-admin
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    // Bumped on logout. Refresh tokens carry this number, so old ones stop working.
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// One account per phone number. Partial, so older users saved before phone
// numbers existed (no phone field) do not clash with each other.
userSchema.index(
  { phone: 1 },
  { unique: true, partialFilterExpression: { phone: { $type: 'string' } } },
);

// Shape sent to clients.
userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    name: this.name,
    phone: this.phone,
    age: this.age,
    role: this.role,
    createdAt: this.createdAt,
  };
};

const User = mongoose.models.User || mongoose.model('User', userSchema);

module.exports = User;
module.exports.MIN_AGE = MIN_AGE;
module.exports.MAX_AGE = MAX_AGE;
