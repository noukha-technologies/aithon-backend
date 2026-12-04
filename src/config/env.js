'use strict';

require('dotenv').config();

// Render injects PORT at runtime. Locally we fall back to 5000.
const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,

  // Comma separated list, or "*" to allow every origin.
  corsOrigin: process.env.CORS_ORIGIN || '*',

  // MongoDB connection string. Contains a password: keep it only in .env / the k8s secret.
  // When empty, the server still starts but runs without a database.
  mongodbUri: process.env.MONGODB_URI || '',
  mongodbDbName: process.env.MONGODB_DB_NAME || 'aithon',
};

config.isProduction = config.nodeEnv === 'production';

// Our own frontends are always allowed, on top of whatever CORS_ORIGIN lists.
// This keeps the hosted admin panel working even if the env secret is not updated.
const ALWAYS_ALLOWED_ORIGINS = ['https://hackathon.noukha.in'];

config.corsOrigins = config.corsOrigin === '*'
  ? '*'
  : [...new Set([
    ...config.corsOrigin.split(',').map((o) => o.trim()).filter(Boolean),
    ...ALWAYS_ALLOWED_ORIGINS,
  ])];

module.exports = config;
