'use strict';

function getHealth(req, res) {
  res.status(200).json({
    status: 'ok',
    message: 'Aithon Backend is running',
  });
}

module.exports = { getHealth };
