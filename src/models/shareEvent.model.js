'use strict';

const mongoose = require('mongoose');

// One line in the sharing history (Flow-Review F3-3), e.g. "Doctor Mode opened by Lakshmi".
// Every share is logged: link creation is logged by the server, the rest by the app.
const SHARE_ACTIONS = ['link_created', 'qr_shown', 'whatsapp_sent', 'pdf_sent', 'doctor_mode_opened', 'other'];

const ACTION_TEXT = {
  link_created: 'Share link created',
  qr_shown: 'QR shown',
  whatsapp_sent: 'Summary sent via WhatsApp',
  pdf_sent: 'PDF sent',
  doctor_mode_opened: 'Doctor Mode opened',
  other: 'Shared',
};

const shareEventSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'CareSession' },
    action: { type: String, enum: SHARE_ACTIONS, required: true },
    // Short extra detail, e.g. a masked number "+91 ••••• 4410". Never a full phone number.
    detail: { type: String, trim: true, maxlength: 200 },
    by: {
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      name: { type: String, trim: true, maxlength: 100 },
    },
  },
  { timestamps: true },
);

shareEventSchema.methods.toPublic = function toPublic() {
  const who = this.by?.name || 'family';
  return {
    id: this._id.toString(),
    action: this.action,
    detail: this.detail || null,
    by: { id: this.by.userId.toString(), name: this.by?.name || null },
    // Ready-made line for the sharing history list.
    text: `${ACTION_TEXT[this.action]}${this.detail ? ` (${this.detail})` : ''} by ${who}`,
    at: this.createdAt,
  };
};

module.exports = mongoose.models.ShareEvent || mongoose.model('ShareEvent', shareEventSchema);
module.exports.SHARE_ACTIONS = SHARE_ACTIONS;
