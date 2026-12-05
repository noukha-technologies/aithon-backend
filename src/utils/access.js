'use strict';

const mongoose = require('mongoose');
const httpError = require('./httpError');
const Patient = require('../models/patient.model');
const CareSession = require('../models/careSession.model');
const MedicalDocument = require('../models/document.model');
const Fact = require('../models/fact.model');

// Loads a record the caller owns. Answers 404 (not 403) for other people's records,
// so ids cannot be probed.
function ownedLoader(Model, label) {
  return async function load(userId, id) {
    if (!mongoose.isValidObjectId(id)) throw httpError(404, `${label} not found`);
    const doc = await Model.findOne({ _id: id, ownerId: userId });
    if (!doc) throw httpError(404, `${label} not found`);
    return doc;
  };
}

module.exports = {
  getOwnedPatient: ownedLoader(Patient, 'Patient'),
  getOwnedSession: ownedLoader(CareSession, 'Session'),
  getOwnedDocument: ownedLoader(MedicalDocument, 'Document'),
  getOwnedFact: ownedLoader(Fact, 'Fact'),
};
