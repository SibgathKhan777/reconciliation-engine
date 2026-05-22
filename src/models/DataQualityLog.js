// src/models/DataQualityLog.js
'use strict';

const mongoose = require('mongoose');

const dataQualityLogSchema = new mongoose.Schema(
  {
    runId: { type: mongoose.Schema.Types.ObjectId, ref: 'ReconciliationRun', required: true, index: true },
    source: { type: String, enum: ['user', 'exchange'], required: true },
    rawRowIndex: { type: Number, required: true },
    transactionId: { type: String },
    issues: [
      {
        field: { type: String, required: true },
        issue: { type: String, required: true },
        rawValue: { type: String },
        severity: { type: String, enum: ['warning', 'error'], default: 'error' },
        _id: false,
      },
    ],
    rawRow: { type: mongoose.Schema.Types.Mixed },
    action: {
      type: String,
      enum: ['flagged_invalid', 'flagged_duplicate', 'flagged_warning'],
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'data_quality_logs',
  }
);

module.exports = mongoose.model('DataQualityLog', dataQualityLogSchema);
