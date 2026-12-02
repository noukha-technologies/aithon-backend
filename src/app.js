'use strict';

const express = require('express');
const cors = require('cors');

const config = require('./config/env');
const routes = require('./routes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.use(cors({
  origin: config.corsOrigin === '*'
    ? '*'
    : config.corsOrigin.split(',').map((o) => o.trim()),
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/', (req, res) => {
  res.json({
    name: 'aithon-backend',
    status: 'ok',
    docs: '/health',
  });
});

app.use('/', routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
