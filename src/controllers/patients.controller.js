'use strict';

const Patient = require('../models/patient.model');
const { BLOOD_GROUPS } = require('../models/patient.model');
const httpError = require('../utils/httpError');
const { getAccessiblePatient } = require('../utils/access');

const EDITABLE = ['name', 'dob', 'sex', 'relation', 'knownConditions', 'allergies', 'noKnownAllergies', 'bloodGroup'];

function pick(body) {
  const out = {};
  for (const k of EDITABLE) if (body[k] !== undefined) out[k] = body[k];
  // "" or null clears the blood group; anything else must be a real group like "O+".
  if (out.bloodGroup === '' || out.bloodGroup === null) out.bloodGroup = null;
  else if (out.bloodGroup !== undefined && !BLOOD_GROUPS.includes(out.bloodGroup)) {
    throw httpError(400, `bloodGroup must be one of ${BLOOD_GROUPS.join(', ')}`);
  }
  return out;
}

async function create(req, res) {
  const data = pick(req.body || {});
  if (!data.name) throw httpError(400, 'name is required');
  const patient = await Patient.create({ ...data, ownerId: req.userId });
  res.status(201).json({ patient: patient.toPublic(req.userId) });
}

// Patients this user owns, and patients whose family they were added to.
async function list(req, res) {
  const patients = await Patient.find({ $or: [{ ownerId: req.userId }, { 'members.userId': req.userId }] })
    .sort({ createdAt: -1 });
  res.json({ patients: patients.map((p) => p.toPublic(req.userId)) });
}

async function get(req, res) {
  const patient = await getAccessiblePatient(req.userId, req.params.id);
  res.json({ patient: patient.toPublic(req.userId) });
}

// Owner and helpers can both edit the profile: the family fills in allergies and conditions.
async function update(req, res) {
  const patient = await getAccessiblePatient(req.userId, req.params.id);
  Object.assign(patient, pick(req.body || {}));
  await patient.save();
  res.json({ patient: patient.toPublic(req.userId) });
}

module.exports = { create, list, get, update };
