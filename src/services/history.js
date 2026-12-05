'use strict';

const Patient = require('../models/patient.model');
const MedicalDocument = require('../models/document.model');
const Fact = require('../models/fact.model');
const { listGaps } = require('./gaps');

const dayKey = (d) => (d ? new Date(d).toISOString().slice(0, 10) : 'undated');
const norm = (s) => String(s || '').toLowerCase().replace(/\b(tab|tablet|cap|capsule|inj|syp)\.?\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const byDateDesc = (a, b) => (b.date ? new Date(b.date) : 0) - (a.date ? new Date(a.date) : 0);

const DAY_MS = 24 * 60 * 60 * 1000;
const time = (d) => (d ? new Date(d).getTime() : 0);
const STOP_RE = /\b(stop|stopped|stops|discontinue|discontinued|withdrawn|withdraw|d\/c)\b/i;
const NOT_STOP_RE = /\b(do not|don't|dont|never|not to)\s+(stop|discontinue)/i;
const CHANGE_RE = /\b(increase|increased|decrease|decreased|reduce|reduced|change|changed|switch|switched|titrate|titrated|step(ped)? up|step(ped)? down|taper|tapered)\b/i;

const medText = (f) => [f.data.name, f.data.dose, f.data.frequency, f.data.notes, f.source?.snippet].filter(Boolean).join(' ');
const isStop = (f) => STOP_RE.test(medText(f)) && !NOT_STOP_RE.test(medText(f));
const isChange = (f) => CHANGE_RE.test(medText(f));
const normDose = (s) => norm(s).replace(/\s+/g, '') || null;

// Times per day from free text: "1-0-1", "BD", "twice daily", "at night (HS)" ...
function perDay(s) {
  const t = String(s || '').toLowerCase();
  if (!t.trim()) return null;
  const pattern = t.match(/\b([0-9½]+)\s*-\s*([0-9½]+)\s*-\s*([0-9½]+)\b/);
  if (pattern) return pattern.slice(1, 4).filter((x) => x !== '0').length;
  if (/\b(four times|qid|qds|1-1-1-1)\b/.test(t)) return 4;
  if (/\b(thrice|three times|tds|tid)\b/.test(t)) return 3;
  if (/\b(twice|two times|bd|bid)\b/.test(t)) return 2;
  if (/\b(once|od|hs|daily|at night|morning|evening|bedtime|night)\b/.test(t)) return 1;
  if (/\b(weekly|sos|as needed|prn)\b/.test(t)) return t;
  return norm(t);
}
const sameDose = (a, b) => !normDose(a.data.dose) || !normDose(b.data.dose) || normDose(a.data.dose) === normDose(b.data.dose);
const sameFreq = (a, b) => perDay(a.data.frequency) === null || perDay(b.data.frequency) === null || perDay(a.data.frequency) === perDay(b.data.frequency);
const sameRegimen = (a, b) => sameDose(a, b) && sameFreq(a, b);
const variantOf = (e) => ({ dose: e.data.dose || null, frequency: e.data.frequency || null, provider: e.provider, date: e.date, factId: e.id });

// Splits medication facts into current medicines, past ones (stopped / not on a later list from the same
// prescriber) and real conflicts. A planned change over time (same prescriber, or a later prescriber who
// says "increase", "reduce", "change" ...) is the medicine's history, not a conflict. Conflicts are only
// raised between different providers for a medicine that is still current.
function consolidateMedications(facts) {
  const meds = facts.filter((x) => x.type === 'medication' && x.data?.name);
  const groups = new Map();
  for (const f of meds) {
    const key = norm(f.data.name).split(' ')[0] || norm(f.data.name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(f);
  }

  // Latest medication-list date per provider, to spot a medicine a prescriber quietly dropped.
  const latestListByProvider = new Map();
  for (const f of meds) {
    if (!f.provider || !f.date) continue;
    latestListByProvider.set(f.provider, Math.max(latestListByProvider.get(f.provider) || 0, time(f.date)));
  }

  const medications = [];
  const pastMedications = [];
  const conflicts = [];

  for (const entries of groups.values()) {
    entries.sort(byDateDesc);
    const active = entries.filter((e) => !isStop(e));
    const stops = entries.filter(isStop);
    const latestActive = active.find((e) => normDose(e.data.dose)) || active[0] || null;
    const latestActiveTime = active.length ? time(active[0].date) : -1;
    const latestStop = stops[0] || null;
    const sources = entries.map((e) => ({ factId: e.id, documentId: e.documentId, provider: e.provider, date: e.date }));

    // The medicine's dose history, oldest first, one row per change.
    const history = [];
    for (const e of [...entries].reverse()) {
      const prev = history[history.length - 1];
      const stopped = isStop(e);
      if (prev && prev.stopped === stopped && !stopped && sameRegimen(prev.entry, e)) continue;
      if (prev && prev.stopped && stopped) continue;
      history.push({ entry: e, stopped });
    }
    const historyOut = history.map(({ entry, stopped }) => ({
      ...variantOf(entry), status: stopped ? 'stopped' : 'taking', note: entry.data.notes || null,
    }));

    const base = latestActive || entries[0];
    const item = {
      name: base.data.name,
      dose: latestActive?.data.dose || null,
      frequency: latestActive?.data.frequency || null,
      lastSeen: entries[0].date,
      provider: base.provider,
      sources,
      history: historyOut,
      hasConflict: false,
    };

    if (latestStop && (!active.length || time(latestStop.date) >= latestActiveTime)) {
      pastMedications.push({ ...item, status: 'stopped', stoppedOn: latestStop.date || null, stoppedBy: latestStop.provider || null,
        statusNote: `Marked stop${latestStop.provider ? ` by ${latestStop.provider}` : ''}${latestStop.date ? ` on ${dayKey(latestStop.date)}` : ''}.` });
      continue;
    }

    const lastProvider = active[0].provider;
    const providerLatestList = latestListByProvider.get(lastProvider) || 0;
    if (lastProvider && active[0].date && providerLatestList - latestActiveTime > 3 * DAY_MS) {
      pastMedications.push({ ...item, status: 'not_continued', stoppedOn: null, stoppedBy: null,
        statusNote: `Not on the later medicine list from ${lastProvider} (${dayKey(providerLatestList)}). Please confirm if it was stopped.` });
      continue;
    }

    // Conflict: another provider's latest entry differs from the newest one, and nothing in the
    // newer prescriber's records says the dose was deliberately changed.
    const latestPerProvider = new Map();
    for (const e of active) if (!latestPerProvider.has(e.provider || '?')) latestPerProvider.set(e.provider || '?', e);
    const newest = active[0];
    const newestProviderEntries = active.filter((e) => e.provider === newest.provider);
    const acknowledged = newestProviderEntries.some(isChange);
    const differing = [...latestPerProvider.values()].filter((e) => e !== newest && e.provider !== newest.provider && !sameRegimen(e, newest)
      && !newestProviderEntries.some((n) => sameRegimen(n, e)));
    if (differing.length && !acknowledged) {
      item.hasConflict = true;
      const variants = [newest, ...differing].map(variantOf);
      conflicts.push({
        name: item.name,
        variants,
        message: `${item.name} is recorded differently by ${variants.map((v) => `${v.provider || 'an unknown source'} (${[v.dose, v.frequency].filter(Boolean).join(', ') || 'no dose'})`).join(' and ')}. Please confirm which one is taken now.`,
      });
    }
    medications.push({ ...item, status: 'current' });
  }

  return { medications, pastMedications, conflicts };
}

// Common names for the same test, so "HbA1c" and "HbA1c (Glycated Haemoglobin)", or "TG" and
// "Triglycerides", end up in one trend. Order matters: more specific patterns first.
const LAB_ALIASES = [
  ['hba1c', 'HbA1c', /hba1c|\ba1c\b|glycated|glycosylated/],
  ['urine_acr', 'Urine albumin/creatinine ratio (ACR)', /albumin\s*\/?\s*creatinine|\bu?acr\b|microalbumin/],
  ['egfr', 'eGFR', /\begfr\b/],
  ['creatinine', 'Serum creatinine', /creatinine/],
  ['vldl', 'VLDL cholesterol', /\bvldl\b/],
  ['ldl', 'LDL cholesterol', /\bldl\b/],
  ['hdl', 'HDL cholesterol', /\bhdl\b/],
  ['tg', 'Triglycerides', /triglycer|\btg\b/],
  ['total_chol', 'Total cholesterol', /total cholesterol|^cholesterol$|serum cholesterol/],
  ['urea', 'Blood urea', /\burea\b|\bbun\b/],
  ['capillary_glucose', null, /capillary|glucometer|\bcbg\b/],
  ['ppbs', 'Post-meal blood glucose (2 hr)', /post.?prandial|\bppbs\b|\bppbg\b|\bpp (blood )?(glucose|sugar)|2 ?h(ou)?r/],
  ['fbs', 'Fasting blood glucose', /\bfbs\b|\bfbg\b|fasting (blood |plasma )?(glucose|sugar)/],
];
function labKey(name) {
  const n = String(name || '').toLowerCase();
  for (const [key, label, re] of LAB_ALIASES) if (re.test(n)) return { key, label };
  return { key: norm(name), label: null };
}

// Labs: one group per test (aliases merged), newest first, with the trend. A doctor's note that quotes
// a lab value (same value within 45 days of the lab's own report) is folded into that reading.
const QUOTE_WINDOW_MS = 45 * DAY_MS;
function consolidateLabs(facts) {
  const groups = new Map();
  for (const f of facts.filter((x) => x.type === 'lab_result' && x.data?.name)) {
    const { key, label } = labKey(f.data.name);
    if (!groups.has(key)) groups.set(key, { label, entries: [] });
    groups.get(key).entries.push(f);
  }
  return [...groups.values()].map(({ label, entries }) => {
    // Lab reports first, oldest first, so a later doctor's note quoting the value is the one dropped.
    const ordered = [...entries].sort((a, b) => ((b.documentKind === 'lab_report') - (a.documentKind === 'lab_report')) || (time(a.date) - time(b.date)));
    const kept = [];
    for (const e of ordered) {
      const dup = kept.some((k) => norm(k.data.value) === norm(e.data.value) && Math.abs(time(k.date) - time(e.date)) <= QUOTE_WINDOW_MS);
      if (!dup) kept.push(e);
    }
    kept.sort(byDateDesc);
    const latest = kept[0];
    const trend = kept.map((e) => ({ value: e.data.value, unit: e.data.unit || null, date: e.date, provider: e.provider }));
    return {
      name: label || latest.data.name,
      aliases: [...new Set(entries.map((e) => e.data.name))],
      latest: { value: latest.data.value, unit: latest.data.unit || null, flag: latest.data.flag || null, refRange: latest.data.refRange || null, date: latest.date, provider: latest.provider },
      trend,
    };
  });
}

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

  const { medications, pastMedications, conflicts } = consolidateMedications(facts);

  const labs = consolidateLabs(facts);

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
    pastMedications,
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

module.exports = { buildHistory, consolidateMedications, consolidateLabs };
