'use strict';

// Creates an admin user, or makes an existing user an admin.
//
//   npm run create-admin -- --email you@example.com --name "Your Name"
//
// The password is asked for on the terminal (hidden), so it never ends up in
// shell history. For automation you can set ADMIN_PASSWORD instead.
// Uses MONGODB_URI and MONGODB_DB_NAME from .env or the environment.

const readline = require('node:readline');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const config = require('../src/config/env');
const User = require('../src/models/user.model');

function readArg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    // Print the question, then hide what is typed.
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main() {
  const email = (readArg('email') || '').trim().toLowerCase();
  const name = (readArg('name') || '').trim();

  if (!email) throw new Error('Usage: npm run create-admin -- --email you@example.com [--name "Your Name"]');
  if (!config.mongodbUri) throw new Error('MONGODB_URI is not set');

  await mongoose.connect(config.mongodbUri, {
    dbName: config.mongodbDbName,
    serverSelectionTimeoutMS: 10000,
  });

  const existing = await User.findOne({ email });
  if (existing) {
    existing.role = 'admin';
    await existing.save();
    console.log(`Done: ${email} is now an admin (password unchanged).`);
    return;
  }

  if (!name) throw new Error('No user with this email yet. Add --name "Your Name" to create one.');

  const password = process.env.ADMIN_PASSWORD || (await askHidden('Password for the new admin (8-72 characters): '));
  if (password.length < 8 || password.length > 72) throw new Error('Password must be 8 to 72 characters');

  await User.create({
    name,
    email,
    passwordHash: await bcrypt.hash(password, 10),
    role: 'admin',
  });
  console.log(`Done: created admin ${email} in database "${config.mongodbDbName}".`);
}

main()
  .catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
