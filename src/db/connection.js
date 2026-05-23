// src/db/connection.js
'use strict';

const mongoose = require('mongoose');
const config = require('../config');

// Cache the connection promise so serverless warm invocations reuse it
let connectionPromise = null;

async function connect() {
  if (mongoose.connection.readyState === 1) return; // already connected
  if (!connectionPromise) {
    connectionPromise = mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 10000,
    }).then(() => {
      console.log(`[DB] Connected to MongoDB`);
    }).catch((err) => {
      connectionPromise = null; // allow retry on next request
      throw err;
    });
  }
  return connectionPromise;
}

async function disconnect() {
  await mongoose.disconnect();
  console.log('[DB] Disconnected from MongoDB');
}

module.exports = { connect };
