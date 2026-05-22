// src/models/Transaction.js
'use strict';

const mongoose = require('mongoose');

const dataQualityIssueSchema = new mongoose.Schema(
  {
    field: { type: String, required: true },
    issue: { type: String, required: true },
    severity: { type: String, enum: ['warning', 'error'], default: 'warning' },
  },
  { _id: false }
);

const transactionSchema = new mongoose.Schema(
  {
    runId: { type: mongoose.Schema.Types.ObjectId, ref: 'ReconciliationRun', required: true, index: true },
    source: { type: String, enum: ['user', 'exchange'], required: true, index: true },
    rawRowIndex: { type: Number, required: true },
    raw: {
      transactionId: { type: String },
      timestamp: { type: String },
      type: { type: String },
      asset: { type: String },
      quantity: { type: String },
      priceUsd: { type: String },
      fee: { type: String },
      note: { type: String },
    },
    transactionId: { type: String, index: true },
    timestamp: { type: Date, default: null },
    type: { type: String, uppercase: true },
    asset: { type: String, uppercase: true },
    quantity: { type: Number, default: null },
    priceUsd: { type: Number, default: null },
    fee: { type: Number, default: null },
    note: { type: String, default: null },
    dataQualityIssues: { type: [dataQualityIssueSchema], default: [] },
    isValid: { type: Boolean, default: true, index: true },
    isDuplicate: { type: Boolean, default: false, index: true },
  },
  {
    timestamps: true,
    collection: 'transactions',
  }
);

transactionSchema.index({ runId: 1, source: 1, isValid: 1, isDuplicate: 1 });
transactionSchema.index({ runId: 1, source: 1, asset: 1, type: 1, timestamp: 1 });

module.exports = mongoose.model('Transaction', transactionSchema);
