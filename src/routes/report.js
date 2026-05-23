// src/routes/report.js
'use strict';

const express = require('express');
const router = express.Router();
const ReconciliationRun = require('../models/ReconciliationRun');
const ReconciliationEntry = require('../models/ReconciliationEntry');
const DataQualityLog = require('../models/DataQualityLog');
const { generateCsvReport, generateDqLogCsv } = require('../reporting/generator');

async function findRun(runIdParam) {
  const run = await ReconciliationRun.findOne({ runId: runIdParam }).lean();
  if (!run) throw Object.assign(new Error(`Run '${runIdParam}' not found`), { status: 404 });
  return run;
}

router.get('/runs', async (req, res, next) => {
  try {
    const runs = await ReconciliationRun.find()
      .select('runId status summary startedAt completedAt')
      .sort({ startedAt: -1 })
      .limit(50)
      .lean();
    res.json({ success: true, runs });
  } catch (err) {
    next(err);
  }
});

router.get('/:runId', async (req, res, next) => {
  try {
    const run = await findRun(req.params.runId);

    if (req.query.format === 'csv') {
      const csv = await generateCsvReport(run._id);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="reconciliation-${run.runId}.csv"`);
      return res.send(csv);
    }

    const filter = { runId: run._id };
    if (req.query.category) {
      const validCategories = ['matched', 'conflicting', 'unmatched_user', 'unmatched_exchange'];
      if (!validCategories.includes(req.query.category)) {
        return res.status(400).json({ success: false, error: `Invalid category. Must be one of: ${validCategories.join(', ')}` });
      }
      filter.category = req.query.category;
    }

    const entries = await ReconciliationEntry.find(filter)
      .select('-__v')
      .sort({ category: 1 })
      .lean();

    res.json({
      success: true,
      run: {
        runId: run.runId,
        status: run.status,
        config: run.config,
        summary: run.summary,
        startedAt: run.startedAt,
        completedAt: run.completedAt,
      },
      totalEntries: entries.length,
      entries,
    });

  } catch (err) {
    next(err);
  }
});

router.get('/:runId/summary', async (req, res, next) => {
  try {
    const run = await findRun(req.params.runId);

    if (run.status === 'running' || run.status === 'pending') {
      const [matched, conflicting, unmatchedUser, unmatchedExchange] = await Promise.all([
        ReconciliationEntry.countDocuments({ runId: run._id, category: 'matched' }),
        ReconciliationEntry.countDocuments({ runId: run._id, category: 'conflicting' }),
        ReconciliationEntry.countDocuments({ runId: run._id, category: 'unmatched_user' }),
        ReconciliationEntry.countDocuments({ runId: run._id, category: 'unmatched_exchange' }),
      ]);

      return res.json({
        success: true,
        runId: run.runId,
        status: run.status,
        summary: { matched, conflicting, unmatchedUser, unmatchedExchange },
      });
    }

    res.json({
      success: true,
      runId: run.runId,
      status: run.status,
      config: run.config,
      summary: run.summary,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
    });

  } catch (err) {
    next(err);
  }
});

router.get('/:runId/unmatched', async (req, res, next) => {
  try {
    const run = await findRun(req.params.runId);

    const filter = {
      runId: run._id,
      category: { $in: ['unmatched_user', 'unmatched_exchange'] },
    };

    if (req.query.source === 'user') {
      filter.category = 'unmatched_user';
    } else if (req.query.source === 'exchange') {
      filter.category = 'unmatched_exchange';
    }

    const entries = await ReconciliationEntry.find(filter)
      .select('category reason userTransaction exchangeTransaction createdAt')
      .sort({ category: 1 })
      .lean();

    res.json({
      success: true,
      runId: run.runId,
      totalUnmatched: entries.length,
      unmatchedUser: entries.filter((e) => e.category === 'unmatched_user').length,
      unmatchedExchange: entries.filter((e) => e.category === 'unmatched_exchange').length,
      entries,
    });

  } catch (err) {
    next(err);
  }
});

router.get('/:runId/data-quality', async (req, res, next) => {
  try {
    const run = await findRun(req.params.runId);

    if (req.query.format === 'csv') {
      const csv = await generateDqLogCsv(run._id);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="dq-log-${run.runId}.csv"`);
      return res.send(csv);
    }

    const logs = await DataQualityLog.find({ runId: run._id })
      .select('-__v')
      .sort({ source: 1, rawRowIndex: 1 })
      .lean();

    res.json({
      success: true,
      runId: run.runId,
      totalFlagged: logs.length,
      logs,
    });

  } catch (err) {
    next(err);
  }
});

module.exports = router;
