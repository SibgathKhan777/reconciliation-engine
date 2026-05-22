// src/db/connection.js
'use strict';

const mongoose = require('mongoose');
const config = require('../config');

const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 3000;

async function connect(retries = MAX_RETRIES) {
  try {
    await mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`[DB] Connected to MongoDB at ${config.mongoUri}`);
  } catch (err) {
    if (retries > 0) {
      console.warn(`[DB] Connection failed. Retrying in ${RETRY_DELAY_MS}ms... (${retries} attempts left)`);
      await new Promise((res) => setTimeout(res, RETRY_DELAY_MS));
      return connect(retries - 1);
    }
    console.error('[DB] Could not connect to MongoDB after maximum retries:', err.message);
    process.exit(1);
  }
}

async function disconnect() {
  await mongoose.disconnect();
  console.log('[DB] Disconnected from MongoDB');
}

module.exports = { connect, disconnect };
