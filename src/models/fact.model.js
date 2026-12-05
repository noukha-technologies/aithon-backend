'use strict';

const mongoose = require('mongoose');

const FACT_TYPES = [
  'medication', 'diagnosis', 'lab_result', 'procedure', 'allergy', 'vital', 'admission', 'followup',
];
const VERIFICATION_STATES = ['pending', 'confirmed', 'edited', 'rejected'];

// One extracted detail (a drug, a lab value, a diagnosis...). Always keeps its source document.
const factSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'CareSession', required: true, index: true },
    // Null when the caregiver added it by voice or by hand.
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalDocument', default: null, index: true },
    type: { type: String, enum: FACT_TYPES, required: true },
    // Free-form by type: { name, dose, frequency, route, value, unit, refRange, flag, notes }
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    date: { type: Date },
    confidence: { type: Number, min: 0, max: 1 },
    source: {
      page: { type: Number },
      snippet: { type: String, maxlength: 1000 },
      by: { type: String, enum: ['extraction', 'caregiver'], default: 'extraction' },
    },
    verification: { type: String, enum: VERIFICATION_STATES, default: 'pending', index: true },
    editedData: { type: mongoose.Schema.Types.Mixed },
    verifiedAt: { type: Date },
  },
  { timestamps: true, minimize: false },
);

// The values to show: the caregiver's correction wins over the extraction.
factSchema.methods.effectiveData = function effectiveData() {
  return this.verification === 'edited' && this.editedData
    ? { ...this.data, ...this.editedData }
    : this.data;
};

factSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    sessionId: this.sessionId.toString(),
    documentId: this.documentId ? this.documentId.toString() : null,
    type: this.type,
    data: this.effectiveData(),
    originalData: this.data,
    date: this.date || null,
    confidence: this.confidence ?? null,
    source: this.source,
    verification: this.verification,
    verifiedAt: this.verifiedAt || null,
  };
};

module.exports = mongoose.models.Fact || mongoose.model('Fact', factSchema);
Object.assign(module.exports, { FACT_TYPES, VERIFICATION_STATES });
