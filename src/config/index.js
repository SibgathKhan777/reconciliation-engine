// src/config/index.js
'use strict';

require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT, 10) || 3000,

  mongoUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/reconciliation',

  matching: {
    timestampToleranceSecs: parseFloat(process.env.TIMESTAMP_TOLERANCE_SECONDS) || 300,
    quantityTolerancePct: parseFloat(process.env.QUANTITY_TOLERANCE_PCT) || 0.01,
    candidateWindowMultiplier: 12,
  },

  files: {
    userCsvPath: process.env.USER_CSV_PATH || './data/user_transactions.csv',
    exchangeCsvPath: process.env.EXCHANGE_CSV_PATH || './data/exchange_transactions.csv',
  },

  assetAliases: {
    BITCOIN: 'BTC',
    ETHEREUM: 'ETH',
    SOLANA: 'SOL',
    POLYGON: 'MATIC',
    CHAINLINK: 'LINK',
    TETHER: 'USDT',
    'USD TETHER': 'USDT',
    RIPPLE: 'XRP',
    CARDANO: 'ADA',
    AVALANCHE: 'AVAX',
    POLKADOT: 'DOT',
  },

  typePerspectiveFlip: {
    TRANSFER_OUT: 'TRANSFER_IN',
    TRANSFER_IN: 'TRANSFER_OUT',
  },
};

module.exports = config;
