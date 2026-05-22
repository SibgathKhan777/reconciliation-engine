// src/reporting/generator.js
'use strict';

const { Parser } = require('json2csv');
const ReconciliationEntry = require('../models/ReconciliationEntry');
const DataQualityLog = require('../models/DataQualityLog');

async function generateCsvReport(runId) {
  const entries = await ReconciliationEntry.find({ runId }).lean();

  const rows = entries.map((entry) => flattenEntry(entry));

  if (rows.length === 0) {
    return 'No reconciliation entries found for this run.';
  }

  const fields = [
    'category',
    'reason',
    'user_transaction_id',
    'user_timestamp',
    'user_type',
    'user_asset',
    'user_quantity',
    'user_price_usd',
    'user_fee',
    'user_note',
    'user_raw_row_index',
    'exchange_transaction_id',
    'exchange_timestamp',
    'exchange_type',
    'exchange_asset',
    'exchange_quantity',
    'exchange_price_usd',
    'exchange_fee',
    'exchange_note',
    'exchange_raw_row_index',
    'timestamp_diff_secs',
    'quantity_diff_pct',
    'fee_discrepancy',
    'match_score',
  ];

  const parser = new Parser({ fields, defaultValue: '' });
  return parser.parse(rows);
}

async function generateDqLogCsv(runId) {
  const logs = await DataQualityLog.find({ runId }).lean();

  if (logs.length === 0) {
    return 'No data quality issues found for this run.';
  }

  const rows = logs.map((log) => ({
    source: log.source,
    raw_row_index: log.rawRowIndex,
    transaction_id: log.transactionId || '',
    action: log.action,
    issues: log.issues.map((i) => `[${i.severity}] ${i.field}: ${i.issue}`).join(' | '),
    raw_row: JSON.stringify(log.rawRow),
  }));

  const fields = ['source', 'raw_row_index', 'transaction_id', 'action', 'issues', 'raw_row'];
  const parser = new Parser({ fields, defaultValue: '' });
  return parser.parse(rows);
}

function flattenEntry(entry) {
  const u = entry.userTransaction || {};
  const e = entry.exchangeTransaction || {};

  const tsDisc = (entry.discrepancies || []).find((d) => d.field === 'timestamp');
  const qtyDisc = (entry.discrepancies || []).find((d) => d.field === 'quantity');
  const feeDisc = (entry.discrepancies || []).find((d) => d.field === 'fee');

  return {
    category: entry.category,
    reason: entry.reason,

    user_transaction_id: u.transactionId || '',
    user_timestamp: u.rawTimestamp || (u.timestamp ? new Date(u.timestamp).toISOString() : ''),
    user_type: u.type || '',
    user_asset: u.asset || '',
    user_quantity: u.quantity ?? '',
    user_price_usd: u.priceUsd ?? '',
    user_fee: u.fee ?? '',
    user_note: u.note || '',
    user_raw_row_index: u.rawRowIndex ?? '',

    exchange_transaction_id: e.transactionId || '',
    exchange_timestamp: e.rawTimestamp || (e.timestamp ? new Date(e.timestamp).toISOString() : ''),
    exchange_type: e.type || '',
    exchange_asset: e.asset || '',
    exchange_quantity: e.quantity ?? '',
    exchange_price_usd: e.priceUsd ?? '',
    exchange_fee: e.fee ?? '',
    exchange_note: e.note || '',
    exchange_raw_row_index: e.rawRowIndex ?? '',

    timestamp_diff_secs: tsDisc ? tsDisc.diff?.toFixed(1) ?? '' : '',
    quantity_diff_pct: qtyDisc ? qtyDisc.diffPct?.toFixed(4) ?? '' : '',
    fee_discrepancy: feeDisc ? `user=${feeDisc.userValue} exchange=${feeDisc.exchangeValue}` : '',
    match_score: entry.matchScore !== null && entry.matchScore !== undefined
      ? entry.matchScore.toFixed(4)
      : '',
  };
}

module.exports = { generateCsvReport, generateDqLogCsv };
