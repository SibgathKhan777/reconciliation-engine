// src/ingestion/normalizer.js
'use strict';

const config = require('../config');

function normalizeAsset(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  return config.assetAliases[upper] || upper;
}

function normalizeType(raw) {
  if (!raw || typeof raw !== 'string') return null;
  return raw.trim().toUpperCase();
}

function typesCompatible(userType, exchangeType) {
  if (!userType || !exchangeType) return false;
  const u = normalizeType(userType);
  const e = normalizeType(exchangeType);
  if (u === e) return true;
  return config.typePerspectiveFlip[u] === e;
}

module.exports = { normalizeAsset, normalizeType, typesCompatible };
