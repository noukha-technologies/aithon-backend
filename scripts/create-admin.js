'use strict';

// Creates an admin user, or makes an existing user an admin.
//
//   npm run create-admin -- --phone 9876543210 --name "Your Name" --age 30
//
// Login is phone + OTP, so no password is needed.
// Uses MONGODB_URI and MONGODB_DB_NAME from .env or the environment.

const mongoose = require('mongoose');
const config = require('../src/config/env');
const User = require('../src/models/user.model');
const { normalizePhone } = require('../src/utils/phone');

function readArg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const phone = normalizePhone(readArg('phone') || '');
  const name = (readArg('name') || '').trim();
  const age = Number(readArg('age'));

  if (!phone) throw new Error('Usage: npm run create-admin -- --phone 9876543210 [--name "Your Name" --age 30]');
  if (!config.mongodbUri) throw new Error('MONGODB_URI is not set');

  await mongoose.connect(config.mongodbUri, {
    dbName: config.mongodbDbName,
    serverSelectionTimeoutMS: 10000,
  });

  const existing = await User.findOne({ phone });
  if (existing) {
    existing.role = 'admin';
    await existing.save();
    console.log(`Done: ${phone} is now an admin.`);
    return;
  }

  if (!name) throw new Error('No user with this phone number yet. Add --name "Your Name" and --age to create one.');
  if (!Number.isInteger(age) || age < User.MIN_AGE || age > User.MAX_AGE) {
    throw new Error(`--age must be a whole number from ${User.MIN_AGE} to ${User.MAX_AGE}`);
  }

  await User.create({
    name,
    phone,
    age,
    role: 'admin',
  });
  console.log(`Done: created admin ${phone} in database "${config.mongodbDbName}".`);
}

main()
  .catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
