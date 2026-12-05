'use strict';

const Patient = require('../models/patient.model');
const httpError = require('../utils/httpError');
const { getOwnedPatient } = require('../utils/access');

const EDITABLE = ['name', 'dob', 'sex', 'relation', 'knownConditions', 'allergies', 'noKnownAllergies'];

function pick(body) {
  const out = {};
  for (const k of EDITABLE) if (body[k] !== undefined) out[k] = body[k];
  return out;
}

async function create(req, res) {
  const data = pick(req.body || {});
  if (!data.name) throw httpError(400, 'name is required');
  const patient = await Patient.create({ ...data, ownerId: req.userId });
  res.status(201).json({ patient: patient.toPublic() });
}

async function list(req, res) {
  const patients = await Patient.find({ ownerId: req.userId }).sort({ createdAt: -1 });
  res.json({ patients: patients.map((p) => p.toPublic()) });
}

async function get(req, res) {
  const patient = await getOwnedPatient(req.userId, req.params.id);
  res.json({ patient: patient.toPublic() });
}

async function update(req, res) {
  const patient = await getOwnedPatient(req.userId, req.params.id);
  Object.assign(patient, pick(req.body || {}));
  await patient.save();
  res.json({ patient: patient.toPublic() });
}

module.exports = { create, list, get, update };
