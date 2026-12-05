'use strict';

const mongoose = require('mongoose');
const httpError = require('./httpError');
const Patient = require('../models/patient.model');
const CareSession = require('../models/careSession.model');
const MedicalDocument = require('../models/document.model');
const Fact = require('../models/fact.model');

// Who can open a patient's data: the owner who created the patient, and the family
// helpers the owner added. Anyone else gets 404 (not 403), so ids cannot be probed.
// The loaded record gets record.$locals.role = "owner" or "helper" (see requireOwner).

async function getAccessiblePatient(userId, id) {
  if (!mongoose.isValidObjectId(id)) throw httpError(404, 'Patient not found');
  const patient = await Patient.findById(id);
  const role = patient ? patient.roleOf(userId) : null;
  if (!role) throw httpError(404, 'Patient not found');
  patient.$locals.role = role;
  return patient;
}

// For records that belong to a patient (sessions, documents, facts): access follows the patient.
function patientScopedLoader(Model, label) {
  return async function load(userId, id) {
    if (!mongoose.isValidObjectId(id)) throw httpError(404, `${label} not found`);
    const record = await Model.findById(id);
    if (!record) throw httpError(404, `${label} not found`);
    const patient = await Patient.findById(record.patientId).select('ownerId members');
    const role = patient ? patient.roleOf(userId) : null;
    if (!role) throw httpError(404, `${label} not found`);
    record.$locals.role = role;
    return record;
  };
}

// Ids of every patient this user owns or helps with.
async function accessiblePatientIds(userId) {
  return Patient.find({ $or: [{ ownerId: userId }, { 'members.userId': userId }] }).distinct('_id');
}

// Use after one of the loaders above, for owner-only actions.
function requireOwner(record, message = 'Only the owner can do this') {
  if (record.$locals.role !== 'owner') throw httpError(403, message);
}

module.exports = {
  getAccessiblePatient,
  getAccessibleSession: patientScopedLoader(CareSession, 'Session'),
  getAccessibleDocument: patientScopedLoader(MedicalDocument, 'Document'),
  getAccessibleFact: patientScopedLoader(Fact, 'Fact'),
  accessiblePatientIds,
  requireOwner,
};
