'use strict';

const app = require('./app');
const config = require('./config/env');

// 0.0.0.0 is required by Render; it also works fine locally.
const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`Aithon Backend listening on port ${config.port} [${config.nodeEnv}]`);
});

function shutdown(signal) {
  console.log(`${signal} received, shutting down.`);
  server.close(() => process.exit(0));
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
