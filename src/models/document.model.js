'use strict';

const mongoose = require('mongoose');

const DOCUMENT_KINDS = ['prescription', 'lab_report', 'discharge_summary', 'imaging', 'other'];
const DOCUMENT_SOURCES = ['scan', 'pdf', 'digital'];
const DOCUMENT_STATUSES = ['uploaded', 'processing', 'extracted', 'failed'];
const PROVIDER_TYPES = ['hospital', 'lab', 'clinic', 'pharmacy', 'other'];

// One uploaded record (a phone scan, a PDF, or a digital file). The bytes live in GridFS.
const documentSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'CareSession', required: true, index: true },
    kind: { type: String, enum: DOCUMENT_KINDS, default: 'other' },
    source: { type: String, enum: DOCUMENT_SOURCES, default: 'scan' },
    provider: {
      name: { type: String, trim: true, maxlength: 150 },
      type: { type: String, enum: PROVIDER_TYPES, default: 'other' },
    },
    docDate: { type: Date },
    file: {
      gridfsId: { type: mongoose.Schema.Types.ObjectId, required: true },
      name: { type: String },
      mime: { type: String },
      size: { type: Number },
    },
    status: { type: String, enum: DOCUMENT_STATUSES, default: 'uploaded', index: true },
    error: { type: String },
    extractedAt: { type: Date },
    factCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

documentSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    sessionId: this.sessionId.toString(),
    patientId: this.patientId.toString(),
    kind: this.kind,
    source: this.source,
    provider: { name: this.provider?.name || null, type: this.provider?.type || 'other' },
    docDate: this.docDate,
    file: { name: this.file.name, mime: this.file.mime, size: this.file.size },
    status: this.status,
    error: this.error || null,
    extractedAt: this.extractedAt || null,
    factCount: this.factCount,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.models.MedicalDocument || mongoose.model('MedicalDocument', documentSchema);
Object.assign(module.exports, { DOCUMENT_KINDS, DOCUMENT_SOURCES, DOCUMENT_STATUSES, PROVIDER_TYPES });
