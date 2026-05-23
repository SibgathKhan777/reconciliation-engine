// src/server.js — local development entry point
'use strict';

require('dotenv').config();
const { connect } = require('./db/connection');
const config = require('./config');
const app = require('./app');

connect().then(() => {
  app.listen(config.port, () => {
    console.log(`[App] Reconciliation Engine running on http://localhost:${config.port}`);
    console.log(`[App] Default tolerances: timestamp=${config.matching.timestampToleranceSecs}s, qty=${config.matching.quantityTolerancePct}%`);
  });
}).catch((err) => {
  console.error('[App] Failed to start:', err.message);
  process.exit(1);
});
