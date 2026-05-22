// src/ingestion/csvParser.js
'use strict';

const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse');
const Transaction = require('../models/Transaction');
const DataQualityLog = require('../models/DataQualityLog');
const { normalizeAsset, normalizeType } = require('./normalizer');
const { validateRow } = require('./validator');

async function ingestCsv(filePath, source, runId) {
  const absolutePath = path.resolve(filePath);

  if (!fs.existsSync(absolutePath)) {
    throw new Error(`CSV file not found: ${absolutePath}`);
  }

  const rawRows = await parseCsvFile(absolutePath);
  const transactions = [];
  const qualityLogs = [];

  const seenIds = new Map();

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    const rawTransactionId = row['transaction_id'] ? String(row['transaction_id']).trim() : null;

    const { issues, isValid } = validateRow(row, source);

    let isDuplicate = false;
    if (rawTransactionId) {
      if (seenIds.has(rawTransactionId)) {
        isDuplicate = true;
        issues.push({
          field: 'transaction_id',
          issue: `Duplicate transaction_id '${rawTransactionId}' — first seen at row ${seenIds.get(rawTransactionId)}`,
          rawValue: rawTransactionId,
          severity: 'error',
        });
      } else {
        seenIds.set(rawTransactionId, i);
      }
    }

    const normalizedAsset = normalizeAsset(row['asset']);
    const normalizedType = normalizeType(row['type']);
    const rawTimestamp = row['timestamp'] ? String(row['timestamp']).trim() : null;
    const parsedTimestamp = parseTimestamp(rawTimestamp);
    const parsedQuantity = parseFloat(row['quantity']);
    const parsedPrice = row['price_usd'] ? parseFloat(row['price_usd']) : null;
    const parsedFee = row['fee'] ? parseFloat(row['fee']) : null;

    const txDoc = new Transaction({
      runId,
      source,
      rawRowIndex: i,
      raw: {
        transactionId: row['transaction_id'] ?? null,
        timestamp: row['timestamp'] ?? null,
        type: row['type'] ?? null,
        asset: row['asset'] ?? null,
        quantity: row['quantity'] ?? null,
        priceUsd: row['price_usd'] ?? null,
        fee: row['fee'] ?? null,
        note: row['note'] ?? null,
      },
      transactionId: rawTransactionId,
      timestamp: parsedTimestamp,
      type: normalizedType,
      asset: normalizedAsset,
      quantity: isNaN(parsedQuantity) ? null : parsedQuantity,
      priceUsd: parsedPrice !== null && !isNaN(parsedPrice) ? parsedPrice : null,
      fee: parsedFee !== null && !isNaN(parsedFee) ? parsedFee : null,
      note: row['note'] ? String(row['note']).trim() || null : null,
      dataQualityIssues: issues.map((iss) => ({
        field: iss.field,
        issue: iss.issue,
        severity: iss.severity,
      })),
      isValid: isValid && !isDuplicate,
      isDuplicate,
    });

    transactions.push(txDoc);

    if (issues.length > 0) {
      const action = isDuplicate
        ? 'flagged_duplicate'
        : !isValid
        ? 'flagged_invalid'
        : 'flagged_warning';

      qualityLogs.push(
        new DataQualityLog({
          runId,
          source,
          rawRowIndex: i,
          transactionId: rawTransactionId,
          issues,
          rawRow: row,
          action,
        })
      );
    }
  }

  await Transaction.insertMany(transactions);

  if (qualityLogs.length > 0) {
    await DataQualityLog.insertMany(qualityLogs);
  }

  const flaggedCount = transactions.filter((t) => !t.isValid || t.isDuplicate).length;

  console.log(
    `[Ingestion] ${source}: ${transactions.length} rows ingested, ` +
    `${flaggedCount} flagged (${qualityLogs.length} quality log entries)`
  );

  return {
    transactions,
    flaggedCount,
    totalRows: transactions.length,
  };
}

function parseCsvFile(filePath) {
  return new Promise((resolve, reject) => {
    const results = [];
    const stream = fs.createReadStream(filePath);
    const parser = parse({
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    });

    parser.on('readable', () => {
      let record;
      while ((record = parser.read()) !== null) {
        results.push(record);
      }
    });

    parser.on('error', (err) => reject(new Error(`CSV parse error in ${filePath}: ${err.message}`)));
    parser.on('end', () => resolve(results));

    stream.on('error', (err) => reject(new Error(`File read error: ${err.message}`)));
    stream.pipe(parser);
  });
}

function parseTimestamp(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
}

module.exports = { ingestCsv };
