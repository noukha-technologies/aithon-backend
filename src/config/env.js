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

  // JWT signing secrets. Secret: keep only in .env / the k8s secret, never in code.
  // When missing, the /auth endpoints answer 503 instead of signing with a weak key.
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || '',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',

  // Login is phone + OTP. There is no SMS provider yet, so every number uses this fixed code
  // (simulated OTP, for the demo with synthetic data). Set OTP_DEV_CODE to "" to turn OTP login off.
  otpDevCode: process.env.OTP_DEV_CODE ?? '1234',

  // CareBridge AI service (OCR/extraction + summaries). Empty URL = built-in mock answers.
  aiServiceUrl: process.env.AI_SERVICE_URL || '',
  aiServiceKey: process.env.AI_SERVICE_KEY || '',
  aiMock: process.env.AI_MOCK === 'true',

  // Base of the clinician share page; links look like {shareBaseUrl}/s/{token}.
  // Empty = the backend's own address (it serves the page at /s/:token).
  shareBaseUrl: process.env.SHARE_BASE_URL || '',

  // Largest upload accepted (one scan or PDF).
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB) || 15,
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
