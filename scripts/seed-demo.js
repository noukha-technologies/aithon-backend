'use strict';

// Creates (or resets) the demo caregiver, patient (Flow-Review persona) and an empty session.
//   npm run seed:demo            -> empty session, ready for the live upload demo
// Login: phone 1234567890, OTP 1234 (override the number with DEMO_PHONE). All data is synthetic.

const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/user.model');
const { normalizePhone, DEMO_PHONE } = require('../src/utils/phone');
const Patient = require('../src/models/patient.model');
const CareSession = require('../src/models/careSession.model');
const MedicalDocument = require('../src/models/document.model');
const Fact = require('../src/models/fact.model');
const ShareLink = require('../src/models/shareLink.model');
const ShareEvent = require('../src/models/shareEvent.model');
const storage = require('../src/services/storage');
const { initialChecklist } = require('../src/services/checklistTemplates');
const { refreshChecklist } = require('../src/services/gaps');

const config = require('../src/config/env');

const PHONE = normalizePhone(process.env.DEMO_PHONE || DEMO_PHONE);

async function main() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) throw new Error('MongoDB not connected (check MONGODB_URI)');

  if (!PHONE) throw new Error('DEMO_PHONE must be a 10 digit Indian mobile number (or 1234567890)');

  let user = await User.findOne({ phone: PHONE });
  if (!user) {
    user = await User.create({ name: 'Priya (caregiver)', phone: PHONE, age: 34 });
  }

  // Wipe this user's previous demo data, files included.
  const docs = await MedicalDocument.find({ ownerId: user._id });
  await Promise.all(docs.map((d) => storage.deleteFile(d.file.gridfsId)));
  const oldPatientIds = await Patient.find({ ownerId: user._id }).distinct('_id');
  await Promise.all([
    ShareEvent.deleteMany({ patientId: { $in: oldPatientIds } }),
    MedicalDocument.deleteMany({ ownerId: user._id }),
    Fact.deleteMany({ ownerId: user._id }),
    ShareLink.deleteMany({ ownerId: user._id }),
    CareSession.deleteMany({ ownerId: user._id }),
    Patient.deleteMany({ ownerId: user._id }),
  ]);

  const patient = await Patient.create({
    ownerId: user._id,
    name: 'Raghavan S',
    relation: 'father',
    sex: 'male',
    dob: new Date('1958-06-15'),
    bloodGroup: 'O+',
    knownConditions: ['Stroke (Mar 2025)', 'Hypertension'],
    allergies: ['Penicillin'],
  });

  const appointmentAt = new Date(Date.now() + 3 * 24 * 3600 * 1000);
  const session = await CareSession.create({
    ownerId: user._id,
    patientId: patient._id,
    specialty: 'cardiology',
    doctorName: 'Dr. Meera Iyer (Cardiologist)',
    appointmentAt,
    checklist: initialChecklist('cardiology'),
  });
  await refreshChecklist(session._id);

  console.log('Demo ready');
  console.log(`  login     ${PHONE} / OTP ${config.otpDevCode || '(OTP login is off)'}`);
  console.log(`  patient   ${patient._id}`);
  console.log(`  session   ${session._id}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
