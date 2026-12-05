'use strict';

const mongoose = require('mongoose');
const User = require('../models/user.model');
const ShareEvent = require('../models/shareEvent.model');
const { SHARE_ACTIONS } = require('../models/shareEvent.model');
const httpError = require('../utils/httpError');
const { normalizePhone } = require('../utils/phone');
const { getAccessiblePatient, getAccessibleSession, requireOwner } = require('../utils/access');

const SHARE_LOG_LIMIT = 50;

function readText(body, field, max) {
  const value = body?.[field];
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw httpError(400, `${field} must be text`);
  const text = value.trim();
  if (text.length > max) throw httpError(400, `${field} must be at most ${max} characters`);
  return text || undefined;
}

// ---------- family (Flow-Review F3-3) ----------

// Owner first, then helpers. Everyone in the family can see this list.
async function listFamily(req, res) {
  const patient = await getAccessiblePatient(req.userId, req.params.id);
  const ids = [patient.ownerId, ...patient.members.map((m) => m.userId)];
  const users = await User.find({ _id: { $in: ids } }).select('name phone');
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const entry = (userId, role, extra = {}) => {
    const u = byId.get(String(userId));
    return {
      userId: String(userId),
      name: u?.name || null,
      phone: u?.phone || null,
      role,
      relation: extra.relation || null,
      city: extra.city || null,
      addedAt: extra.addedAt || null,
      isYou: String(userId) === String(req.userId),
    };
  };
  res.json({
    family: [
      entry(patient.ownerId, 'owner'),
      ...patient.members.map((m) => entry(m.userId, m.role, m)),
    ],
  });
}

// Owner adds a helper by phone number. The helper must already have signed up in the app.
async function addFamilyMember(req, res) {
  const patient = await getAccessiblePatient(req.userId, req.params.id);
  requireOwner(patient, 'Only the owner can manage family');

  const phone = normalizePhone(req.body?.phone);
  if (!phone) throw httpError(400, 'A valid 10 digit Indian mobile number is required');
  const relation = readText(req.body, 'relation', 50);
  const city = readText(req.body, 'city', 80);

  const user = await User.findOne({ phone }).select('name phone');
  if (!user) throw httpError(404, 'No account with this phone number. Ask them to sign up in the app first');
  if (patient.roleOf(user._id) === 'owner') throw httpError(400, 'You are already the owner');
  if (patient.roleOf(user._id) === 'helper') throw httpError(409, 'This person is already in the family');

  patient.members.push({ userId: user._id, role: 'helper', relation, city });
  await patient.save();
  const added = patient.members[patient.members.length - 1];

  res.status(201).json({
    member: {
      userId: String(user._id),
      name: user.name,
      phone: user.phone,
      role: added.role,
      relation: added.relation || null,
      city: added.city || null,
      addedAt: added.addedAt,
      isYou: false,
    },
  });
}

async function removeFamilyMember(req, res) {
  const patient = await getAccessiblePatient(req.userId, req.params.id);
  requireOwner(patient, 'Only the owner can manage family');
  const before = patient.members.length;
  patient.members = patient.members.filter((m) => String(m.userId) !== String(req.params.userId));
  if (patient.members.length === before) throw httpError(404, 'Family member not found');
  await patient.save();
  res.status(204).end();
}

// ---------- sharing history (Flow-Review F3-3) ----------

async function logShareEvent({ patientId, sessionId, action, detail, userId }) {
  const user = await User.findById(userId).select('name');
  return ShareEvent.create({
    patientId,
    sessionId,
    action,
    detail,
    by: { userId, name: user?.name },
  });
}

async function listShareLog(req, res) {
  const patient = await getAccessiblePatient(req.userId, req.params.id);
  const events = await ShareEvent.find({ patientId: patient._id }).sort({ createdAt: -1 }).limit(SHARE_LOG_LIMIT);
  res.json({ events: events.map((e) => e.toPublic()) });
}

// The app logs what only the phone knows: QR shown, WhatsApp sent, Doctor Mode opened.
async function addShareLog(req, res) {
  const patient = await getAccessiblePatient(req.userId, req.params.id);
  const action = req.body?.action;
  if (!SHARE_ACTIONS.includes(action)) throw httpError(400, `action must be one of ${SHARE_ACTIONS.join(', ')}`);
  const detail = readText(req.body, 'detail', 200);

  let sessionId;
  if (req.body?.sessionId !== undefined) {
    if (!mongoose.isValidObjectId(req.body.sessionId)) throw httpError(400, 'sessionId is not valid');
    const session = await getAccessibleSession(req.userId, req.body.sessionId);
    if (String(session.patientId) !== String(patient._id)) throw httpError(400, 'sessionId belongs to another patient');
    sessionId = session._id;
  }

  const event = await logShareEvent({ patientId: patient._id, sessionId, action, detail, userId: req.userId });
  res.status(201).json({ event: event.toPublic() });
}

module.exports = {
  listFamily, addFamilyMember, removeFamilyMember,
  listShareLog, addShareLog, logShareEvent,
};
