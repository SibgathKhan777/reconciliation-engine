// src/models/ReconciliationRun.js
'use strict';

const mongoose = require('mongoose');

const reconciliationRunSchema = new mongoose.Schema(
  {
    runId: { type: String, required: true, unique: true, index: true },
    status: {
      type: String,
      enum: ['pending', 'running', 'completed', 'failed'],
      default: 'pending',
    },
    config: {
      timestampToleranceSecs: { type: Number, required: true },
      quantityTolerancePct: { type: Number, required: true },
      userCsvPath: { type: String },
      exchangeCsvPath: { type: String },
    },
    inputFiles: {
      userFile: { type: String },
      exchangeFile: { type: String },
      userRowCount: { type: Number },
      exchangeRowCount: { type: Number },
    },
    summary: {
      matched: { type: Number, default: 0 },
      conflicting: { type: Number, default: 0 },
      unmatchedUser: { type: Number, default: 0 },
      unmatchedExchange: { type: Number, default: 0 },
      flaggedUser: { type: Number, default: 0 },
      flaggedExchange: { type: Number, default: 0 },
      totalUserRows: { type: Number, default: 0 },
      totalExchangeRows: { type: Number, default: 0 },
    },
    error: { type: String, default: null },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  {
    timestamps: true,
    collection: 'reconciliation_runs',
  }
);

module.exports = mongoose.model('ReconciliationRun', reconciliationRunSchema);
