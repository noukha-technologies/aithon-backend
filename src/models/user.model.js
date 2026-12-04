'use strict';

const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    // bcrypt hash. Never returned to clients (select: false).
    passwordHash: { type: String, required: true, select: false },
    // Bumped on logout. Refresh tokens carry this number, so old ones stop working.
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// Shape sent to clients.
userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
