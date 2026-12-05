'use strict';

const Patient = require('../models/patient.model');
const MedicalDocument = require('../models/document.model');
const Fact = require('../models/fact.model');
const { listGaps } = require('./gaps');

const dayKey = (d) => (d ? new Date(d).toISOString().slice(0, 10) : 'undated');
const norm = (s) => String(s || '').toLowerCase().replace(/\b(tab|tablet|cap|capsule|inj|syp)\.?\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const byDateDesc = (a, b) => (b.date ? new Date(b.date) : 0) - (a.date ? new Date(a.date) : 0);

// Builds the consolidated patient history for one session.
// verifiedOnly=true is used for the clinician view: only caregiver-confirmed or edited facts.
async function buildHistory(session, { verifiedOnly = false } = {}) {
  const verification = verifiedOnly ? { $in: ['confirmed', 'edited'] } : { $ne: 'rejected' };

  const [patient, documents, factDocs] = await Promise.all([
    Patient.findById(session.patientId),
    MedicalDocument.find({ sessionId: session._id }).sort({ docDate: -1 }),
    Fact.find({ sessionId: session._id, verification }),
  ]);

  const docMap = new Map(documents.map((d) => [d._id.toString(), d]));
  const facts = factDocs.map((f) => {
    const doc = f.documentId ? docMap.get(f.documentId.toString()) : null;
    return {
      ...f.toPublic(),
      date: f.date || doc?.docDate || null,
      provider: doc?.provider?.name || (f.source?.by === 'caregiver' ? 'Reported by caregiver' : null),
      documentKind: doc?.kind || null,
    };
  });

  // Timeline: one entry per day, newest first.
  const timelineMap = new Map();
  for (const f of facts) {
    const key = dayKey(f.date);
    if (!timelineMap.has(key)) timelineMap.set(key, { date: key === 'undated' ? null : key, events: [] });
    timelineMap.get(key).events.push({
      factId: f.id,
      type: f.type,
      title: [f.data.name, f.data.value, f.data.unit].filter(Boolean).join(' '),
      detail: [f.data.dose, f.data.frequency, f.data.flag, f.data.notes].filter(Boolean).join(' · ') || null,
      provider: f.provider,
      documentId: f.documentId,
      documentKind: f.documentKind,
      verification: f.verification,
    });
  }
  const timeline = [...timelineMap.values()].sort((a, b) => {
    if (!a.date) return 1;
    if (!b.date) return -1;
    return b.date.localeCompare(a.date);
  });

  // Medications: latest entry per drug is "current"; different dose/frequency across providers is a conflict.
  const medGroups = new Map();
  for (const f of facts.filter((x) => x.type === 'medication')) {
    const key = norm(f.data.name).split(' ')[0] || norm(f.data.name);
    if (!medGroups.has(key)) medGroups.set(key, []);
    medGroups.get(key).push(f);
  }
  const medications = [];
  const conflicts = [];
  for (const entries of medGroups.values()) {
    entries.sort(byDateDesc);
    const latest = entries[0];
    const variants = [...new Map(entries.map((e) => [
      `${norm(e.data.dose)}|${norm(e.data.frequency)}`,
      { dose: e.data.dose || null, frequency: e.data.frequency || null, provider: e.provider, date: e.date, factId: e.id },
    ])).values()];
    medications.push({
      name: latest.data.name,
      dose: latest.data.dose || null,
      frequency: latest.data.frequency || null,
      lastSeen: latest.date,
      provider: latest.provider,
      sources: entries.map((e) => ({ factId: e.id, documentId: e.documentId, provider: e.provider, date: e.date })),
      hasConflict: variants.length > 1,
    });
    if (variants.length > 1) {
      conflicts.push({
        name: latest.data.name,
        variants,
        message: `${latest.data.name} appears with ${variants.length} different doses or schedules. Please confirm which one he takes now.`,
      });
    }
  }

  // Labs: grouped by test, newest first, with the trend.
  const labGroups = new Map();
  for (const f of facts.filter((x) => x.type === 'lab_result')) {
    const key = norm(f.data.name);
    if (!labGroups.has(key)) labGroups.set(key, []);
    labGroups.get(key).push(f);
  }
  const labs = [...labGroups.values()].map((entries) => {
    entries.sort(byDateDesc);
    const latest = entries[0];
    return {
      name: latest.data.name,
      latest: { value: latest.data.value, unit: latest.data.unit || null, flag: latest.data.flag || null, refRange: latest.data.refRange || null, date: latest.date, provider: latest.provider },
      trend: entries.map((e) => ({ value: e.data.value, date: e.date, provider: e.provider })),
    };
  });

  const uniqueByName = (type) => {
    const map = new Map();
    for (const f of facts.filter((x) => x.type === type).sort(byDateDesc)) {
      const key = norm(f.data.name);
      if (!map.has(key)) map.set(key, { name: f.data.name, notes: f.data.notes || null, date: f.date, provider: f.provider, factId: f.id });
    }
    return [...map.values()];
  };

  const allergies = uniqueByName('allergy');
  for (const a of patient?.allergies || []) {
    if (!allergies.some((x) => norm(x.name) === norm(a))) allergies.push({ name: a, notes: null, date: null, provider: 'Patient profile' });
  }

  const providers = [...new Map(documents.filter((d) => d.provider?.name)
    .map((d) => [norm(d.provider.name), { name: d.provider.name, type: d.provider.type }])).values()];

  return {
    patient: patient ? patient.toPublic() : null,
    session: {
      id: session._id.toString(),
      specialty: session.specialty,
      doctorName: session.doctorName,
      appointmentAt: session.appointmentAt,
      status: session.status,
    },
    summary: session.summary?.text ? session.summary : null,
    diagnoses: uniqueByName('diagnosis'),
    medications,
    medicationConflicts: conflicts,
    labs,
    allergies,
    admissions: uniqueByName('admission'),
    procedures: uniqueByName('procedure'),
    followups: uniqueByName('followup'),
    vitals: facts.filter((x) => x.type === 'vital').sort(byDateDesc)
      .map((f) => ({ name: f.data.name, value: f.data.value, unit: f.data.unit || null, date: f.date, provider: f.provider })),
    timeline,
    gaps: listGaps(session),
    providers,
    documents: documents.map((d) => d.toPublic()),
    counts: {
      documents: documents.length,
      facts: facts.length,
      pendingVerification: verifiedOnly ? 0 : facts.filter((f) => f.verification === 'pending').length,
    },
  };
}

module.exports = { buildHistory };
