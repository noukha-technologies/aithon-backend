'use strict';

const MedicalDocument = require('../models/document.model');
const Fact = require('../models/fact.model');
const { FACT_TYPES } = require('../models/fact.model');
const { DOCUMENT_KINDS, PROVIDER_TYPES } = require('../models/document.model');
const storage = require('./storage');
const aiClient = require('./aiClient');
const { refreshChecklist } = require('./gaps');

function toDate(value) {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

// AI service category codes -> the body-area names the app shows (Flow-Review F1-3).
const CATEGORY_LABELS = {
  heart: 'Heart',
  brain_nerves: 'Brain & Nerves',
  lungs: 'Lungs',
  bones_joints: 'Bones & Joints',
  kidney: 'Kidney',
  diabetes: 'Diabetes',
  blood_tests: 'Blood tests',
  general: 'General',
};

const categoryLabel = (code) => CATEGORY_LABELS[String(code || '').toLowerCase()] || null;

function clamp01(n) {
  const x = Number(n);
  return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : undefined;
}

// Runs OCR + parsing for one document through the AI service and stores the facts.
// Called in the background after upload: never throws, records failures on the document.
async function runExtraction(documentId) {
  const doc = await MedicalDocument.findById(documentId);
  if (!doc) return;

  doc.status = 'processing';
  doc.error = undefined;
  await doc.save();

  try {
    const buffer = await storage.readFile(doc.file.gridfsId);
    const result = await aiClient.extract(buffer, {
      filename: doc.file.name,
      mime: doc.file.mime,
      kind: doc.kind !== 'other' ? doc.kind : undefined,
      providerName: doc.provider?.name,
      providerType: doc.provider?.type,
    });

    // The caregiver's own labels win; the AI fills in what is missing.
    if ((!doc.kind || doc.kind === 'other') && DOCUMENT_KINDS.includes(result.kind)) doc.kind = result.kind;
    if (!doc.provider?.name && result.provider?.name) {
      doc.provider = {
        name: result.provider.name,
        type: PROVIDER_TYPES.includes(result.provider.type) ? result.provider.type : 'other',
      };
    }
    if (!doc.docDate && toDate(result.docDate)) doc.docDate = toDate(result.docDate);
    // Filing hints for the folders. Only when the caregiver chose "Auto" (sent no category / doctor).
    if (!doc.category && categoryLabel(result.category)) doc.category = categoryLabel(result.category);
    const doctor = typeof result.doctor === 'string' ? result.doctor : result.doctor?.name;
    if (!doc.doctorName && doctor) doc.doctorName = String(doctor).trim().slice(0, 100);

    const facts = (Array.isArray(result.facts) ? result.facts : [])
      .filter((f) => f && FACT_TYPES.includes(f.type))
      .map((f) => ({
        ownerId: doc.ownerId,
        patientId: doc.patientId,
        sessionId: doc.sessionId,
        documentId: doc._id,
        type: f.type,
        data: f.data && typeof f.data === 'object' ? f.data : { name: String(f.data ?? '') },
        date: toDate(f.date) || doc.docDate,
        confidence: clamp01(f.confidence),
        source: {
          page: Number.isFinite(Number(f.source?.page)) ? Number(f.source.page) : undefined,
          snippet: f.source?.snippet ? String(f.source.snippet).slice(0, 1000) : undefined,
          by: 'extraction',
        },
      }));

    // Re-extraction replaces earlier machine facts but keeps nothing stale.
    await Fact.deleteMany({ documentId: doc._id, 'source.by': 'extraction' });
    if (facts.length) await Fact.insertMany(facts);

    doc.status = 'extracted';
    doc.extractedAt = new Date();
    doc.factCount = facts.length;
    await doc.save();
  } catch (err) {
    console.error(`[extraction] document ${documentId} failed:`, err.message);
    doc.status = 'failed';
    doc.error = err.message.slice(0, 500);
    await doc.save().catch(() => {});
  }

  await refreshChecklist(doc.sessionId).catch((err) => console.error('[gaps]', err.message));
}

// Fire and forget, so the upload request answers at once.
function queueExtraction(documentId) {
  setImmediate(() => {
    runExtraction(documentId).catch((err) => console.error('[extraction]', err));
  });
}

module.exports = { runExtraction, queueExtraction, categoryLabel };
