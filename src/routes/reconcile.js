// src/routes/reconcile.js
'use strict';

const express = require('express');
const router = express.Router();
const path = require('path');
const { nanoid } = require('nanoid');
const appConfig = require('../config');
const ReconciliationRun = require('../models/ReconciliationRun');
const { ingestCsv } = require('../ingestion/csvParser');
const { runMatching } = require('../matching/engine');

router.post('/', async (req, res, next) => {
  try {
    const timestampToleranceSecs = parsePositiveFloat(
      req.body?.timestampToleranceSecs,
      appConfig.matching.timestampToleranceSecs
    );
    const quantityTolerancePct = parsePositiveFloat(
      req.body?.quantityTolerancePct,
      appConfig.matching.quantityTolerancePct
    );

    const userCsvPath = req.body?.userCsvPath || appConfig.files.userCsvPath;
    const exchangeCsvPath = req.body?.exchangeCsvPath || appConfig.files.exchangeCsvPath;

    const runId = `run-${new Date().toISOString().slice(0, 10)}-${nanoid(8)}`;

    const run = await ReconciliationRun.create({
      runId,
      status: 'pending',
      config: {
        timestampToleranceSecs,
        quantityTolerancePct,
        userCsvPath,
        exchangeCsvPath,
      },
      inputFiles: {
        userFile: path.basename(userCsvPath),
        exchangeFile: path.basename(exchangeCsvPath),
      },
      startedAt: new Date(),
    });

    res.status(202).json({
      success: true,
      message: 'Reconciliation run started',
      runId,
      config: {
        timestampToleranceSecs,
        quantityTolerancePct,
      },
    });

    setImmediate(() => processRun(run, userCsvPath, exchangeCsvPath, {
      timestampToleranceSecs,
      quantityTolerancePct,
      candidateWindowMultiplier: appConfig.matching.candidateWindowMultiplier,
    }).catch((err) => {
      console.error(`[Reconcile] Run ${runId} failed:`, err);
    }));

  } catch (err) {
    next(err);
  }
});

async function processRun(run, userCsvPath, exchangeCsvPath, matchingConfig) {
  const runMongoId = run._id;
  const runId = run.runId;

  try {
    await ReconciliationRun.findByIdAndUpdate(runMongoId, { status: 'running' });

    console.log(`[Run ${runId}] Starting ingestion...`);
    const [userResult, exchangeResult] = await Promise.all([
      ingestCsv(userCsvPath, 'user', runMongoId),
      ingestCsv(exchangeCsvPath, 'exchange', runMongoId),
    ]);

    await ReconciliationRun.findByIdAndUpdate(runMongoId, {
      'inputFiles.userRowCount': userResult.totalRows,
      'inputFiles.exchangeRowCount': exchangeResult.totalRows,
    });

    console.log(`[Run ${runId}] Starting matching...`);
    const matchingSummary = await runMatching(runMongoId, matchingConfig);

    await ReconciliationRun.findByIdAndUpdate(runMongoId, {
      status: 'completed',
      completedAt: new Date(),
      summary: {
        matched: matchingSummary.matched,
        conflicting: matchingSummary.conflicting,
        unmatchedUser: matchingSummary.unmatchedUser,
        unmatchedExchange: matchingSummary.unmatchedExchange,
        flaggedUser: userResult.flaggedCount,
        flaggedExchange: exchangeResult.flaggedCount,
        totalUserRows: userResult.totalRows,
        totalExchangeRows: exchangeResult.totalRows,
      },
    });

    console.log(`[Run ${runId}] Completed successfully.`);

  } catch (err) {
    console.error(`[Run ${runId}] Failed:`, err.message);
    await ReconciliationRun.findByIdAndUpdate(runMongoId, {
      status: 'failed',
      error: err.message,
      completedAt: new Date(),
    });
  }
}

function parsePositiveFloat(value, fallback) {
  if (value === undefined || value === null) return fallback;
  const parsed = parseFloat(value);
  if (isNaN(parsed) || parsed < 0) return fallback;
  return parsed;
}

module.exports = router;
