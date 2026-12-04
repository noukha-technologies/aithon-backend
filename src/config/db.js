'use strict';

const mongoose = require('mongoose');
const config = require('./env');

// Connects to MongoDB once at startup.
// The API keeps running if the database is missing or down, so /health
// can still report what is wrong instead of the pod crash-looping.
async function connectDB() {
  if (!config.mongodbUri) {
    console.warn('[db] MONGODB_URI is not set. Running without a database.');
    return;
  }

  mongoose.connection.on('connected', () => {
    console.log(`[db] Connected to MongoDB database "${config.mongodbDbName}"`);
  });
  mongoose.connection.on('disconnected', () => {
    console.warn('[db] Disconnected from MongoDB');
  });
  mongoose.connection.on('error', (err) => {
    // Never log the URI itself: it contains the password.
    console.error('[db] MongoDB error:', err.message);
  });

  try {
    await mongoose.connect(config.mongodbUri, {
      dbName: config.mongodbDbName,
      serverSelectionTimeoutMS: 10000,
    });
  } catch (err) {
    console.error('[db] Could not connect to MongoDB:', err.message);
  }
}

// Text status for /health.
function getDbStatus() {
  if (!config.mongodbUri) return 'not_configured';
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return states[mongoose.connection.readyState] || 'unknown';
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = { connectDB, disconnectDB, getDbStatus };
