'use strict';

const mongoose = require('mongoose');

const CHECKLIST_STATUSES = ['pending', 'found', 'missing', 'skipped'];

const checklistItemSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    required: { type: Boolean, default: true },
    status: { type: String, enum: CHECKLIST_STATUSES, default: 'pending' },
    // Set when the caregiver changes the status by hand (voice or tap).
    // The gaps engine leaves manual "skipped" items alone.
    manual: { type: Boolean, default: false },
    reason: { type: String },
    prompt: { type: String },
    documentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'MedicalDocument' }],
  },
  { _id: false },
);

// One care moment: one patient preparing for one specialist visit.
const careSessionSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    specialty: { type: String, required: true, trim: true, lowercase: true, default: 'cardiology' },
    doctorName: { type: String, trim: true, maxlength: 100 },
    appointmentAt: { type: Date },
    status: {
      type: String,
      enum: ['collecting', 'reviewing', 'ready', 'shared'],
      default: 'collecting',
    },
    checklist: [checklistItemSchema],
    summary: {
      text: { type: String },
      generatedAt: { type: Date },
    },
  },
  { timestamps: true },
);

careSessionSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    patientId: this.patientId.toString(),
    specialty: this.specialty,
    doctorName: this.doctorName,
    appointmentAt: this.appointmentAt,
    status: this.status,
    checklist: this.checklist.map((c) => ({
      key: c.key,
      label: c.label,
      required: c.required,
      status: c.status,
      manual: c.manual,
      reason: c.reason,
      prompt: c.prompt,
      documentIds: c.documentIds.map(String),
    })),
    summary: this.summary && this.summary.text ? this.summary : null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.models.CareSession || mongoose.model('CareSession', careSessionSchema);
module.exports.CHECKLIST_STATUSES = CHECKLIST_STATUSES;
