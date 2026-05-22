// src/ingestion/validator.js
'use strict';

const VALID_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

const REQUIRED_FIELDS = ['transaction_id', 'timestamp', 'type', 'asset', 'quantity'];

function validateRow(row, source) {
  const issues = [];
  let isValid = true;

  for (const field of REQUIRED_FIELDS) {
    const val = row[field];
    if (val === undefined || val === null || String(val).trim() === '') {
      issues.push({
        field,
        issue: `Required field '${field}' is missing or empty`,
        rawValue: String(val ?? ''),
        severity: 'error',
      });
      isValid = false;
    }
  }

  const ts = row['timestamp'];
  if (ts && String(ts).trim() !== '') {
    if (!VALID_TIMESTAMP_RE.test(String(ts).trim())) {
      issues.push({
        field: 'timestamp',
        issue: `Malformed timestamp: expected ISO 8601 UTC format (e.g. 2024-03-01T09:00:00Z), got '${ts}'`,
        rawValue: String(ts),
        severity: 'error',
      });
      isValid = false;
    }
  }

  const qty = row['quantity'];
  if (qty !== undefined && qty !== null && String(qty).trim() !== '') {
    const parsed = parseFloat(qty);
    if (isNaN(parsed)) {
      issues.push({
        field: 'quantity',
        issue: `Quantity is not a valid number: '${qty}'`,
        rawValue: String(qty),
        severity: 'error',
      });
      isValid = false;
    } else if (parsed <= 0) {
      issues.push({
        field: 'quantity',
        issue: `Quantity must be positive, got ${parsed}`,
        rawValue: String(qty),
        severity: 'error',
      });
      isValid = false;
    }
  }

  if (!row['price_usd'] || String(row['price_usd']).trim() === '') {
    issues.push({
      field: 'price_usd',
      issue: 'price_usd is missing (acceptable for TRANSFER type transactions)',
      rawValue: '',
      severity: 'warning',
    });
  }

  return { issues, isValid };
}

module.exports = { validateRow };
