'use strict';

// Simple demo endpoint so the admin panel can prove it can reach the backend.
function getPing(req, res) {
  res.status(200).json({
    status: 'ok',
    message: 'Hello from Aithon Backend',
    serverTime: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
  });
}

module.exports = { getPing };
