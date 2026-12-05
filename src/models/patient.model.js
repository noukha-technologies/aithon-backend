'use strict';

const mongoose = require('mongoose');

// The person being cared for. Owned by the caregiver who created it.
const patientSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    dob: { type: Date },
    sex: { type: String, enum: ['male', 'female', 'other', 'unknown'], default: 'unknown' },
    // How the caregiver is related, e.g. "father".
    relation: { type: String, trim: true, maxlength: 50 },
    knownConditions: [{ type: String, trim: true, maxlength: 120 }],
    allergies: [{ type: String, trim: true, maxlength: 120 }],
    // Caregiver confirmed there are no known allergies (satisfies the allergy checklist item).
    noKnownAllergies: { type: Boolean, default: false },
  },
  { timestamps: true },
);

patientSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    name: this.name,
    dob: this.dob,
    sex: this.sex,
    relation: this.relation,
    knownConditions: this.knownConditions,
    allergies: this.allergies,
    noKnownAllergies: this.noKnownAllergies,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.models.Patient || mongoose.model('Patient', patientSchema);
