'use strict';

const crypto = require('crypto');
const CareSession = require('../models/careSession.model');
const { CHECKLIST_STATUSES } = require('../models/careSession.model');
const MedicalDocument = require('../models/document.model');
const { DOCUMENT_KINDS, DOCUMENT_SOURCES, PROVIDER_TYPES } = require('../models/document.model');
const Fact = require('../models/fact.model');
const { FACT_TYPES, VERIFICATION_STATES } = require('../models/fact.model');
const ShareLink = require('../models/shareLink.model');
const User = require('../models/user.model');
const httpError = require('../utils/httpError');
const config = require('../config/env');
const { getAccessiblePatient, getAccessibleSession, accessiblePatientIds } = require('../utils/access');
const { logShareEvent } = require('./family.controller');
const { initialChecklist } = require('../services/checklistTemplates');
const { refreshChecklist, listGaps } = require('../services/gaps');
const { buildHistory } = require('../services/history');
const storage = require('../services/storage');
const { queueExtraction } = require('../services/extraction');
const aiClient = require('../services/aiClient');

// ---------- sessions ----------

async function create(req, res) {
  const { patientId, specialty = 'cardiology', doctorName, appointmentAt } = req.body || {};
  const patient = await getAccessiblePatient(req.userId, patientId);
  const session = await CareSession.create({
    // The patient's owner owns the data, even when a helper creates the session.
    ownerId: patient.ownerId,
    patientId: patient._id,
    specialty,
    doctorName,
    appointmentAt,
    checklist: initialChecklist(specialty),
  });
  const result = await refreshChecklist(session._id);
  res.status(201).json({ session: result.session.toPublic(), gaps: result.gaps });
}

// Sessions of every patient this user owns or helps with (or of one patient, with ?patientId=).
async function list(req, res) {
  const filter = {};
  if (req.query.patientId) {
    filter.patientId = (await getAccessiblePatient(req.userId, String(req.query.patientId)))._id;
  } else {
    filter.patientId = { $in: await accessiblePatientIds(req.userId) };
  }
  const sessions = await CareSession.find(filter).sort({ createdAt: -1 });
  res.json({ sessions: sessions.map((s) => s.toPublic()) });
}

async function get(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  const [documents, pending, facts] = await Promise.all([
    MedicalDocument.countDocuments({ sessionId: session._id }),
    Fact.countDocuments({ sessionId: session._id, verification: 'pending' }),
    Fact.countDocuments({ sessionId: session._id, verification: { $ne: 'rejected' } }),
  ]);
  res.json({ session: session.toPublic(), counts: { documents, facts, pendingVerification: pending } });
}

async function update(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  for (const k of ['doctorName', 'appointmentAt', 'status']) {
    if (req.body?.[k] !== undefined) session[k] = req.body[k];
  }
  // A new specialty means a new checklist; the caregiver's manual answers for keys that stay are kept.
  const specialty = typeof req.body?.specialty === 'string' ? req.body.specialty.trim().toLowerCase() : '';
  const specialtyChanged = specialty && specialty !== session.specialty;
  if (specialtyChanged) {
    const manual = new Map(session.checklist.filter((c) => c.manual).map((c) => [c.key, c.toObject ? c.toObject() : c]));
    session.specialty = specialty;
    session.checklist = initialChecklist(specialty).map((c) => manual.get(c.key) || c);
  }
  await session.save();
  if (specialtyChanged) {
    const refreshed = await refreshChecklist(session._id);
    return res.json({ session: refreshed.session.toPublic() });
  }
  res.json({ session: session.toPublic() });
}

// ---------- checklist & gaps ----------

async function checklist(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  res.json({ checklist: session.toPublic().checklist });
}

async function updateChecklistItem(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  const item = session.checklist.find((c) => c.key === req.params.key);
  if (!item) throw httpError(404, 'Checklist item not found');
  const { status, reason } = req.body || {};
  if (!CHECKLIST_STATUSES.includes(status)) throw httpError(400, `status must be one of ${CHECKLIST_STATUSES.join(', ')}`);
  item.status = status;
  item.manual = status !== 'pending';
  if (reason !== undefined) item.reason = reason;
  await session.save();
  res.json({ item: session.toPublic().checklist.find((c) => c.key === item.key), gaps: listGaps(session) });
}

async function gaps(req, res) {
  await getAccessibleSession(req.userId, req.params.id);
  const result = await refreshChecklist(req.params.id);
  res.json({ gaps: result.gaps, checklist: result.session.toPublic().checklist });
}

// ---------- documents ----------

// Optional fields the app sends when filing a record (Flow-Review F1-3). Multipart fields are strings.
const RECORD_TEXT_FIELDS = { recordId: 64, category: 50, doctorName: 100, note: 500 };

function readRecordFields(body) {
  const out = {};
  for (const [field, max] of Object.entries(RECORD_TEXT_FIELDS)) {
    const value = body[field];
    if (value === undefined || value === null || value === '') continue;
    if (typeof value !== 'string') throw httpError(400, `${field} must be text`);
    const text = value.trim();
    if (text.length > max) throw httpError(400, `${field} must be at most ${max} characters`);
    if (text) out[field] = text;
  }
  if (body.page !== undefined && body.page !== '') {
    const page = Number(body.page);
    if (!Number.isInteger(page) || page < 0 || page > 999) throw httpError(400, 'page must be a whole number from 0 to 999');
    out.page = page;
  }
  return out;
}

async function uploadDocument(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  if (!req.file) throw httpError(400, 'file is required (multipart field "file")');

  const { kind, source, providerName, providerType, docDate } = req.body || {};
  const record = readRecordFields(req.body || {});
  const mime = req.file.mimetype;
  const gridfsId = await storage.saveFile(req.file.buffer, {
    filename: req.file.originalname,
    mime,
    metadata: { sessionId: session._id.toString(), ownerId: req.userId },
  });

  const uploader = await User.findById(req.userId).select('name');
  const finalKind = DOCUMENT_KINDS.includes(kind) ? kind : 'other';
  // Bills hold no medical facts, so they are filed as they are (no extraction).
  const extract = finalKind !== 'bill';
  const doc = await MedicalDocument.create({
    ownerId: session.ownerId,
    patientId: session.patientId,
    sessionId: session._id,
    kind: finalKind,
    source: DOCUMENT_SOURCES.includes(source) ? source : (mime === 'application/pdf' ? 'pdf' : 'scan'),
    provider: providerName ? { name: providerName, type: PROVIDER_TYPES.includes(providerType) ? providerType : 'other' } : undefined,
    docDate: docDate ? new Date(docDate) : undefined,
    ...record,
    addedBy: { userId: req.userId, name: uploader?.name },
    file: { gridfsId, name: req.file.originalname, mime, size: req.file.size },
    status: extract ? 'processing' : 'uploaded',
  });

  if (extract) queueExtraction(doc._id);
  res.status(202).json({ document: doc.toPublic() });
}

async function listDocuments(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  const docs = await MedicalDocument.find({ sessionId: session._id }).sort({ createdAt: -1 });
  res.json({ documents: docs.map((d) => d.toPublic()) });
}

// ---------- facts ----------

async function listFacts(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  const filter = { sessionId: session._id };
  if (req.query.type) filter.type = req.query.type;
  if (req.query.verification) filter.verification = req.query.verification;
  if (req.query.documentId) filter.documentId = req.query.documentId;
  const facts = await Fact.find(filter).sort({ date: -1, createdAt: 1 });
  res.json({ facts: facts.map((f) => f.toPublic()) });
}

async function addFact(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  const { type, data, date, note } = req.body || {};
  if (!FACT_TYPES.includes(type)) throw httpError(400, `type must be one of ${FACT_TYPES.join(', ')}`);
  if (!data || typeof data !== 'object' || !data.name) throw httpError(400, 'data.name is required');
  const fact = await Fact.create({
    ownerId: session.ownerId,
    patientId: session.patientId,
    sessionId: session._id,
    type,
    data,
    date: date ? new Date(date) : undefined,
    confidence: 1,
    source: { by: 'caregiver', snippet: note || 'Reported by caregiver' },
    verification: 'confirmed',
    verifiedAt: new Date(),
  });
  const result = await refreshChecklist(session._id);
  res.status(201).json({ fact: fact.toPublic(), gaps: result.gaps });
}

async function bulkVerify(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  const { ids, verification = 'confirmed', all } = req.body || {};
  if (!['confirmed', 'rejected', 'pending'].includes(verification)) {
    throw httpError(400, 'verification must be confirmed, rejected or pending');
  }
  const filter = { sessionId: session._id };
  if (all === true) filter.verification = 'pending';
  else if (Array.isArray(ids) && ids.length) filter._id = { $in: ids };
  else throw httpError(400, 'Give ids[] or all: true');

  const r = await Fact.updateMany(filter, { $set: { verification, verifiedAt: new Date() } });
  const result = await refreshChecklist(session._id);
  res.json({ updated: r.modifiedCount, gaps: result.gaps });
}

// ---------- history & summary ----------

async function history(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  res.json(await buildHistory(session));
}

async function summary(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  const facts = await Fact.find({ sessionId: session._id, verification: { $in: ['confirmed', 'edited'] } });
  if (!facts.length) throw httpError(409, 'Verify at least one record before generating a summary');
  const h = await buildHistory(session, { verifiedOnly: true });
  const out = await aiClient.summarize({
    patient: h.patient,
    specialty: session.specialty,
    facts: facts.map((f) => ({ type: f.type, data: f.effectiveData(), date: f.date })),
    history: { medications: h.medications, labs: h.labs, diagnoses: h.diagnoses, admissions: h.admissions, gaps: h.gaps },
  });
  session.summary = { text: out.text, generatedAt: new Date() };
  if (session.status === 'collecting') session.status = 'ready';
  await session.save();
  res.json({ summary: session.summary });
}

// ---------- sharing ----------

// Clinician page link. The backend serves the page itself at /s/:token, so the link uses the
// address this request came in on. SHARE_BASE_URL is ignored while it still points at the admin
// panel (old setting), which has no clinician page.
function shareUrl(req, token) {
  const configured = config.shareBaseUrl && !/hackathon\.noukha\.in\/?$/.test(config.shareBaseUrl) ? config.shareBaseUrl : '';
  const base = configured || `${req.protocol}://${req.get('host')}`;
  return `${base.replace(/\/$/, '')}/s/${token}`;
}

async function createShare(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  const ttlHours = Math.min(Math.max(Number(req.body?.ttlHours) || 48, 1), 168);
  const link = await ShareLink.create({
    ownerId: req.userId,
    sessionId: session._id,
    token: crypto.randomBytes(24).toString('base64url'),
    expiresAt: new Date(Date.now() + ttlHours * 3600 * 1000),
  });
  session.status = 'shared';
  await session.save();
  // Every share is logged (Flow-Review principle), even if the app forgets to.
  await logShareEvent({
    patientId: session.patientId, sessionId: session._id, action: 'link_created',
    detail: `valid ${ttlHours} h`, userId: req.userId,
  });
  res.status(201).json({
    token: link.token,
    url: shareUrl(req, link.token),
    apiUrl: `/share/${link.token}`,
    expiresAt: link.expiresAt,
  });
}

async function listShares(req, res) {
  const session = await getAccessibleSession(req.userId, req.params.id);
  const links = await ShareLink.find({ sessionId: session._id }).sort({ createdAt: -1 });
  res.json({
    shares: links.map((l) => ({
      token: l.token,
      url: shareUrl(req, l.token),
      expiresAt: l.expiresAt,
      revokedAt: l.revokedAt,
      active: l.isActive(),
      views: l.views.length,
      lastViewedAt: l.views.length ? l.views[l.views.length - 1].at : null,
    })),
  });
}

module.exports = {
  create, list, get, update,
  checklist, updateChecklistItem, gaps,
  uploadDocument, listDocuments,
  listFacts, addFact, bulkVerify,
  history, summary,
  createShare, listShares,
  VERIFICATION_STATES,
};
