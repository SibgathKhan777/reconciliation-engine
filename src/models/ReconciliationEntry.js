// src/models/ReconciliationEntry.js
'use strict';

const mongoose = require('mongoose');

const txSnapshotSchema = new mongoose.Schema(
  {
    transactionId: String,
    timestamp: Date,
    rawTimestamp: String,
    type: String,
    asset: String,
    quantity: Number,
    priceUsd: Number,
    fee: Number,
    note: String,
    source: String,
    rawRowIndex: Number,
  },
  { _id: false }
);

const discrepancySchema = new mongoose.Schema(
  {
    field: { type: String, required: true },
    userValue: { type: mongoose.Schema.Types.Mixed },
    exchangeValue: { type: mongoose.Schema.Types.Mixed },
    diff: { type: Number },
    diffPct: { type: Number },
    withinTolerance: { type: Boolean },
  },
  { _id: false }
);

const reconciliationEntrySchema = new mongoose.Schema(
  {
    runId: { type: mongoose.Schema.Types.ObjectId, ref: 'ReconciliationRun', required: true, index: true },
    category: {
      type: String,
      enum: ['matched', 'conflicting', 'unmatched_user', 'unmatched_exchange'],
      required: true,
      index: true,
    },
    userTransaction: { type: txSnapshotSchema, default: null },
    exchangeTransaction: { type: txSnapshotSchema, default: null },
    userTransactionDbId: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', default: null },
    exchangeTransactionDbId: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', default: null },
    reason: { type: String, required: true },
    discrepancies: { type: [discrepancySchema], default: [] },
    matchScore: { type: Number, default: null },
  },
  {
    timestamps: true,
    collection: 'reconciliation_entries',
  }
);

reconciliationEntrySchema.index({ runId: 1, category: 1 });

module.exports = mongoose.model('ReconciliationEntry', reconciliationEntrySchema);
