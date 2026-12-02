'use strict';

require('dotenv').config();

// Render injects PORT at runtime. Locally we fall back to 5000.
const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,

  // Comma separated list, or "*" to allow every origin.
  corsOrigin: process.env.CORS_ORIGIN || '*',
};

config.isProduction = config.nodeEnv === 'production';

module.exports = config;
