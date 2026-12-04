'use strict';

const app = require('./app');
const config = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');

// 0.0.0.0 is required by Render; it also works fine locally.
const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`Aithon Backend listening on port ${config.port} [${config.nodeEnv}]`);
});

// Connect in the background so the API is reachable even if the DB is slow or down.
connectDB();

function shutdown(signal) {
  console.log(`${signal} received, shutting down.`);
  server.close(async () => {
    await disconnectDB().catch(() => {});
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
