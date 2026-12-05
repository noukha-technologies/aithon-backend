'use strict';

// Creates (or resets) the demo caregiver, patient and cardiology session.
//   npm run seed:demo            -> empty session, ready for the live upload demo
// Login: demo@carebridge.app / carebridge-demo (override with DEMO_EMAIL / DEMO_PASSWORD)

const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/user.model');
const Patient = require('../src/models/patient.model');
const CareSession = require('../src/models/careSession.model');
const MedicalDocument = require('../src/models/document.model');
const Fact = require('../src/models/fact.model');
const ShareLink = require('../src/models/shareLink.model');
const storage = require('../src/services/storage');
const { initialChecklist } = require('../src/services/checklistTemplates');
const { refreshChecklist } = require('../src/services/gaps');

const EMAIL = process.env.DEMO_EMAIL || 'demo@carebridge.app';
const PASSWORD = process.env.DEMO_PASSWORD || 'carebridge-demo';

async function main() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) throw new Error('MongoDB not connected (check MONGODB_URI)');

  let user = await User.findOne({ email: EMAIL });
  if (!user) {
    user = await User.create({ name: 'Priya (caregiver)', email: EMAIL, passwordHash: await bcrypt.hash(PASSWORD, 10) });
  }

  // Wipe this user's previous demo data, files included.
  const docs = await MedicalDocument.find({ ownerId: user._id });
  await Promise.all(docs.map((d) => storage.deleteFile(d.file.gridfsId)));
  await Promise.all([
    MedicalDocument.deleteMany({ ownerId: user._id }),
    Fact.deleteMany({ ownerId: user._id }),
    ShareLink.deleteMany({ ownerId: user._id }),
    CareSession.deleteMany({ ownerId: user._id }),
    Patient.deleteMany({ ownerId: user._id }),
  ]);

  const patient = await Patient.create({
    ownerId: user._id,
    name: 'Raman Krishnan',
    relation: 'father',
    sex: 'male',
    dob: new Date('1961-04-02'),
    knownConditions: ['High blood pressure'],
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
  console.log(`  login     ${EMAIL} / ${PASSWORD}`);
  console.log(`  patient   ${patient._id}`);
  console.log(`  session   ${session._id}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
