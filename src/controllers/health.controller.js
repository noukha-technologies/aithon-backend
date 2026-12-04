'use strict';

const { getDbStatus } = require('../config/db');

function getHealth(req, res) {
  res.status(200).json({
    status: 'ok',
    message: 'Aithon Backend is running',
    database: getDbStatus(),
  });
}

module.exports = { getHealth };
