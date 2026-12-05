'use strict';

const Fact = require('../models/fact.model');
const { VERIFICATION_STATES } = require('../models/fact.model');
const CareSession = require('../models/careSession.model');
const MedicalDocument = require('../models/document.model');
const ShareLink = require('../models/shareLink.model');
const httpError = require('../utils/httpError');
const {
  getAccessibleDocument, getAccessibleFact, getAccessibleSession, requireOwner,
} = require('../utils/access');
const storage = require('../services/storage');
const { queueExtraction } = require('../services/extraction');
const { refreshChecklist } = require('../services/gaps');
const { buildHistory } = require('../services/history');

// ---------- documents ----------

async function getDocument(req, res) {
  const doc = await getAccessibleDocument(req.userId, req.params.id);
  const facts = await Fact.find({ documentId: doc._id }).sort({ createdAt: 1 });
  res.json({ document: doc.toPublic(), facts: facts.map((f) => f.toPublic()) });
}

async function documentFile(req, res, next) {
  const doc = await getAccessibleDocument(req.userId, req.params.id);
  storage.sendFile(res, doc, next);
}

// Only the owner can delete records (Flow-Review principle); helpers get 403.
async function deleteDocument(req, res) {
  const doc = await getAccessibleDocument(req.userId, req.params.id);
  requireOwner(doc, 'Only the owner can delete records');
  await Fact.deleteMany({ documentId: doc._id });
  await storage.deleteFile(doc.file.gridfsId);
  await doc.deleteOne();
  await refreshChecklist(doc.sessionId);
  res.status(204).end();
}

async function reextract(req, res) {
  const doc = await getAccessibleDocument(req.userId, req.params.id);
  if (doc.kind === 'bill') throw httpError(400, 'Bills are not sent for extraction');
  doc.status = 'processing';
  await doc.save();
  queueExtraction(doc._id);
  res.status(202).json({ document: doc.toPublic() });
}

// ---------- facts ----------

async function updateFact(req, res) {
  const fact = await getAccessibleFact(req.userId, req.params.id);
  const { verification, editedData, date } = req.body || {};

  if (editedData !== undefined) {
    if (!editedData || typeof editedData !== 'object') throw httpError(400, 'editedData must be an object');
    fact.editedData = editedData;
    fact.verification = 'edited';
  } else if (verification !== undefined) {
    if (!VERIFICATION_STATES.includes(verification) || verification === 'edited') {
      throw httpError(400, 'verification must be confirmed, rejected or pending (send editedData to edit)');
    }
    fact.verification = verification;
  }
  if (date !== undefined) fact.date = date ? new Date(date) : undefined;
  fact.verifiedAt = new Date();
  await fact.save();

  const result = await refreshChecklist(fact.sessionId);
  res.json({ fact: fact.toPublic(), gaps: result.gaps });
}

// ---------- public clinician share ----------

async function loadActiveLink(token) {
  const link = await ShareLink.findOne({ token: String(token) });
  if (!link) throw httpError(404, 'Link not found');
  if (!link.isActive()) throw httpError(410, 'This link has expired or was revoked by the caregiver');
  return link;
}

async function publicShare(req, res) {
  const link = await loadActiveLink(req.params.token);
  link.views.push({ at: new Date(), ip: req.ip });
  await link.save();
  const session = await CareSession.findById(link.sessionId);
  const history = await buildHistory(session, { verifiedOnly: true });
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ...history,
    share: { expiresAt: link.expiresAt },
    disclaimer: 'Compiled by the caregiver from the patient\'s own records and verified by them. '
      + 'Original documents are attached for every item. This is not a diagnosis.',
  });
}

async function publicShareFile(req, res, next) {
  const link = await loadActiveLink(req.params.token);
  const doc = await MedicalDocument.findOne({ _id: req.params.docId, sessionId: link.sessionId });
  if (!doc) throw httpError(404, 'Document not found');
  storage.sendFile(res, doc, next);
}

// The person who made the link, or the patient's owner, can revoke it.
async function revokeShare(req, res) {
  const link = await ShareLink.findOne({ token: String(req.params.token) });
  if (!link) throw httpError(404, 'Link not found');
  if (String(link.ownerId) !== String(req.userId)) {
    const session = await getAccessibleSession(req.userId, link.sessionId).catch(() => null);
    if (!session || session.$locals.role !== 'owner') throw httpError(404, 'Link not found');
  }
  link.revokedAt = new Date();
  await link.save();
  res.status(204).end();
}

module.exports = {
  getDocument, documentFile, deleteDocument, reextract,
  updateFact,
  publicShare, publicShareFile, revokeShare,
};
