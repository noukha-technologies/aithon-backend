'use strict';

const mongoose = require('mongoose');

// "bill" is filed like any record but never sent for extraction (no medical facts in it).
const DOCUMENT_KINDS = ['prescription', 'lab_report', 'discharge_summary', 'imaging', 'bill', 'other'];
const DOCUMENT_SOURCES = ['scan', 'pdf', 'digital'];
const DOCUMENT_STATUSES = ['uploaded', 'processing', 'extracted', 'failed'];
const PROVIDER_TYPES = ['hospital', 'lab', 'clinic', 'pharmacy', 'other'];

// One uploaded file (a phone scan, a PDF, or a digital file). The bytes live in GridFS.
// Several files saved together (e.g. 3 photos of one prescription) share one recordId.
const documentSchema = new mongoose.Schema(
  {
    // The patient's owner, even when a helper uploaded it (see addedBy).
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
    // Set by the app when filing the record (Flow-Review F1-3).
    recordId: { type: String, trim: true, maxlength: 64, index: true },
    page: { type: Number, min: 0 },
    category: { type: String, trim: true, maxlength: 50 },
    doctorName: { type: String, trim: true, maxlength: 100 },
    note: { type: String, trim: true, maxlength: 500 },
    // Who uploaded it. Name is copied so the record still says "added by Priya" later.
    addedBy: {
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      name: { type: String, trim: true, maxlength: 100 },
    },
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
    recordId: this.recordId || null,
    page: this.page ?? null,
    category: this.category || null,
    doctorName: this.doctorName || null,
    note: this.note || null,
    addedBy: this.addedBy?.userId
      ? { id: this.addedBy.userId.toString(), name: this.addedBy.name || null }
      : null,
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
