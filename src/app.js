// src/app.js
'use strict';

require('dotenv').config();
const express = require('express');
const config = require('./config');
const { connect } = require('./db/connection');
const reconcileRouter = require('./routes/reconcile');
const reportRouter = require('./routes/report');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/reconcile', reconcileRouter);
app.use('/report', reportRouter);

app.use((req, res) => {
  res.status(404).json({ success: false, error: `Route ${req.method} ${req.path} not found` });
});

app.use(errorHandler);

async function start() {
  await connect();

  app.listen(config.port, () => {
    console.log(`[App] Reconciliation Engine running on http://localhost:${config.port}`);
    console.log(`[App] Default tolerances: timestamp=${config.matching.timestampToleranceSecs}s, qty=${config.matching.quantityTolerancePct}%`);
  });
}

start();

module.exports = app;
