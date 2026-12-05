'use strict';

const mongoose = require('mongoose');

// A temporary, revocable, read-only link for the clinician.
const shareLinkSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'CareSession', required: true, index: true },
    token: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    views: [{ at: { type: Date, default: Date.now }, ip: String, _id: false }],
  },
  { timestamps: true },
);

shareLinkSchema.methods.isActive = function isActive(now = new Date()) {
  return !this.revokedAt && this.expiresAt > now;
};

module.exports = mongoose.models.ShareLink || mongoose.model('ShareLink', shareLinkSchema);
