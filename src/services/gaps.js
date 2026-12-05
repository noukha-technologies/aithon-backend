'use strict';

const CareSession = require('../models/careSession.model');
const Patient = require('../models/patient.model');
const MedicalDocument = require('../models/document.model');
const Fact = require('../models/fact.model');
const { getTemplate } = require('./checklistTemplates');

const DAY_MS = 24 * 60 * 60 * 1000;

// Lower-case searchable text for one fact.
function factText(fact) {
  const d = fact.effectiveData ? fact.effectiveData() : fact.data || {};
  return [fact.type, d.name, d.value, d.unit, d.notes, d.test, fact.source?.snippet]
    .filter((v) => v !== undefined && v !== null)
    .join(' ')
    .toLowerCase();
}

function isRecent(date, maxAgeDays, now) {
  if (!maxAgeDays) return true;
  if (!date) return true; // undated record: give the benefit of the doubt, flagged by the reason text
  return now - new Date(date).getTime() <= maxAgeDays * DAY_MS;
}

// Runs the specialty rules over the session's documents and non-rejected facts,
// writes the computed statuses back onto the session checklist, and returns the gaps.
async function refreshChecklist(sessionId, { now = Date.now() } = {}) {
  const session = await CareSession.findById(sessionId);
  if (!session) return null;

  const [patient, documents, facts] = await Promise.all([
    Patient.findById(session.patientId),
    MedicalDocument.find({ sessionId, status: { $ne: 'failed' } }),
    Fact.find({ sessionId, verification: { $ne: 'rejected' } }),
  ]);

  const docById = new Map(documents.map((d) => [d._id.toString(), d]));
  const factDate = (f) => f.date || docById.get(String(f.documentId))?.docDate || null;

  const conditionsText = [
    ...(patient?.knownConditions || []),
    ...facts.filter((f) => f.type === 'diagnosis').map(factText),
  ].join(' ').toLowerCase();
  const ctx = { isDiabetic: /diabet|\bdm\b|t2dm/.test(conditionsText) };

  const template = getTemplate(session.specialty);
  const byKey = new Map(session.checklist.map((c) => [c.key, c]));

  for (const rule of template) {
    let item = byKey.get(rule.key);
    if (!item) {
      session.checklist.push({ key: rule.key, label: rule.label, required: rule.required !== false, prompt: rule.prompt });
      item = session.checklist[session.checklist.length - 1];
      byKey.set(rule.key, item);
    }
    // The caregiver's own answer ("he has none", "skip it", "I gave it to the doctor") wins.
    if (item.manual && ['skipped', 'found'].includes(item.status)) continue;

    const applies = rule.requiredIf ? rule.requiredIf(ctx) : true;
    let status = 'missing';
    let reason = '';
    const matchedDocs = new Set();

    if (rule.special === 'discharge') {
      const admissions = facts.filter((f) => f.type === 'admission');
      const summaries = documents.filter((d) => d.kind === 'discharge_summary');
      summaries.forEach((d) => matchedDocs.add(d._id.toString()));
      if (summaries.length >= Math.max(admissions.length, 1)) {
        status = 'found';
      } else if (admissions.length === 0) {
        status = 'skipped';
        reason = 'No hospital admissions found in the records so far.';
      } else {
        reason = `${admissions.length} admission(s) mentioned, ${summaries.length} discharge summary document(s) uploaded.`;
      }
    } else {
      const okFacts = facts.filter((f) => rule.match && rule.match(f, factText(f)) && isRecent(factDate(f), rule.maxAgeDays, now));
      const okDocs = documents.filter((d) => (rule.docKinds || []).includes(d.kind) && isRecent(d.docDate, rule.maxAgeDays, now));
      okFacts.forEach((f) => f.documentId && matchedDocs.add(String(f.documentId)));
      okDocs.forEach((d) => matchedDocs.add(d._id.toString()));

      if (okFacts.length || okDocs.length) {
        status = 'found';
      } else if (rule.special === 'allergies' && (patient?.allergies?.length || patient?.noKnownAllergies)) {
        status = 'found';
        reason = patient.noKnownAllergies ? 'Caregiver confirmed no known allergies.' : 'Recorded on the patient profile.';
      } else {
        const stale = facts.some((f) => rule.match && rule.match(f, factText(f)));
        // A doctor asked for it ("eye check-up: book appointment") but no result was uploaded.
        const advice = rule.advised && facts
          .filter((f) => rule.advised(f, factText(f)))
          .sort((a, b) => new Date(factDate(b) || 0) - new Date(factDate(a) || 0))[0];
        const by = advice && docById.get(String(advice.documentId))?.provider?.name;
        const on = advice && factDate(advice) ? new Date(factDate(advice)).toISOString().slice(0, 10) : null;
        reason = stale && rule.maxAgeDays
          ? `Only older than ${rule.maxAgeDays} days was found.`
          : advice
            ? `Advised${by ? ` by ${by}` : ''}${on ? ` on ${on}` : ''}, but no report was found.`
            : 'Not found in any uploaded record.';
      }
    }

    if (!applies && status !== 'found') {
      status = 'skipped';
      reason = 'Not needed for this patient.';
    }

    item.status = status;
    item.reason = reason;
    item.manual = false;
    item.documentIds = [...matchedDocs];
  }

  await session.save();
  return { session, gaps: listGaps(session) };
}

function listGaps(session) {
  return session.checklist
    .filter((c) => c.status === 'missing' || c.status === 'pending')
    .map((c) => ({
      key: c.key,
      label: c.label,
      required: c.required,
      reason: c.reason || 'Not checked yet.',
      prompt: c.prompt,
    }));
}

module.exports = { refreshChecklist, listGaps, factText };
