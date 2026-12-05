'use strict';

const mongoose = require('mongoose');

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

// A family member who helps the owner, e.g. the patient's wife who is with him.
// Helpers can see and add records and share them. Only the owner can delete records
// or change the family list.
const memberSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['helper'], default: 'helper' },
    relation: { type: String, trim: true, maxlength: 50 },
    city: { type: String, trim: true, maxlength: 80 },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

// The person being cared for. Owned by the caregiver who created it.
const patientSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    members: { type: [memberSchema], default: [] },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    dob: { type: Date },
    sex: { type: String, enum: ['male', 'female', 'other', 'unknown'], default: 'unknown' },
    // How the caregiver is related, e.g. "father".
    relation: { type: String, trim: true, maxlength: 50 },
    knownConditions: [{ type: String, trim: true, maxlength: 120 }],
    allergies: [{ type: String, trim: true, maxlength: 120 }],
    // Caregiver confirmed there are no known allergies (satisfies the allergy checklist item).
    noKnownAllergies: { type: Boolean, default: false },
    bloodGroup: { type: String, enum: [...BLOOD_GROUPS, null], default: null },
  },
  { timestamps: true },
);

patientSchema.index({ 'members.userId': 1 });

// "owner", "helper", or null when this user has no access.
patientSchema.methods.roleOf = function roleOf(userId) {
  if (!userId) return null;
  const id = String(userId);
  if (String(this.ownerId) === id) return 'owner';
  return this.members.some((m) => String(m.userId) === id) ? 'helper' : null;
};

// viewerId is optional: when given, the result says whether that user is the owner or a helper.
patientSchema.methods.toPublic = function toPublic(viewerId) {
  return {
    id: this._id.toString(),
    name: this.name,
    dob: this.dob,
    sex: this.sex,
    relation: this.relation,
    knownConditions: this.knownConditions,
    allergies: this.allergies,
    noKnownAllergies: this.noKnownAllergies,
    bloodGroup: this.bloodGroup || null,
    ...(viewerId ? { role: this.roleOf(viewerId) } : {}),
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.models.Patient || mongoose.model('Patient', patientSchema);
module.exports.BLOOD_GROUPS = BLOOD_GROUPS;
