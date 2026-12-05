'use strict';

const path = require('path');
const express = require('express');
const cors = require('cors');

const config = require('./config/env');
const routes = require('./routes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// Behind the cluster's ingress: trust X-Forwarded-Proto so share links come out as https.
app.set('trust proxy', true);

app.use(cors({
  origin: config.corsOrigins,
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

// Clinician page: public, read-only. The page reads the token from its URL and calls /share/:token.
app.get('/s/:token', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.sendFile(path.join(__dirname, 'public', 'clinician.html'));
});

app.use('/', routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
