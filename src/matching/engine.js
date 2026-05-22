// src/matching/engine.js
'use strict';

const Transaction = require('../models/Transaction');
const ReconciliationEntry = require('../models/ReconciliationEntry');
const { typesCompatible } = require('../ingestion/normalizer');

async function runMatching(runId, matchingConfig) {
  const { timestampToleranceSecs, quantityTolerancePct, candidateWindowMultiplier = 12 } = matchingConfig;
  const candidateWindowSecs = timestampToleranceSecs * candidateWindowMultiplier;

  const userTxns = await Transaction.find({
    runId,
    source: 'user',
    isValid: true,
    isDuplicate: false,
  }).lean();

  const exchangeTxns = await Transaction.find({
    runId,
    source: 'exchange',
    isValid: true,
  }).lean();

  const entries = [];
  const matchedExchangeIds = new Set();

  for (const userTx of userTxns) {
    if (!userTx.timestamp) {
      entries.push(
        buildEntry(runId, 'unmatched_user', userTx, null, null,
          'User transaction has invalid/missing timestamp — cannot perform time-based matching',
          []
        )
      );
      continue;
    }

    const candidates = exchangeTxns.filter((exTx) => {
      if (matchedExchangeIds.has(String(exTx._id))) return false;
      if (!exTx.timestamp) return false;
      if (exTx.asset !== userTx.asset) return false;
      if (!typesCompatible(userTx.type, exTx.type)) return false;

      const timeDiffSecs = Math.abs(
        new Date(exTx.timestamp).getTime() - new Date(userTx.timestamp).getTime()
      ) / 1000;

      return timeDiffSecs <= candidateWindowSecs;
    });

    if (candidates.length === 0) {
      entries.push(
        buildEntry(runId, 'unmatched_user', userTx, null, null,
          `No matching exchange transaction found for asset=${userTx.asset}, type=${userTx.type}, ` +
          `timestamp=${userTx.timestamp} within ${candidateWindowSecs}s window`,
          []
        )
      );
      continue;
    }

    const scored = candidates.map((exTx) => {
      const timeDiffSecs = Math.abs(
        new Date(exTx.timestamp).getTime() - new Date(userTx.timestamp).getTime()
      ) / 1000;

      const qtyA = userTx.quantity ?? 0;
      const qtyB = exTx.quantity ?? 0;
      const baseQty = Math.max(Math.abs(qtyA), Math.abs(qtyB), 1e-10);
      const qtyDiffPct = (Math.abs(qtyA - qtyB) / baseQty) * 100;

      const timeScore = timeDiffSecs / timestampToleranceSecs;
      const qtyScore = quantityTolerancePct > 0 ? qtyDiffPct / quantityTolerancePct : (qtyDiffPct > 0 ? Infinity : 0);

      return {
        exTx,
        timeDiffSecs,
        qtyDiffPct,
        score: timeScore + qtyScore,
      };
    });

    scored.sort((a, b) => a.score - b.score);
    const best = scored[0];

    const withinTimestamp = best.timeDiffSecs <= timestampToleranceSecs;
    const withinQty = best.qtyDiffPct <= quantityTolerancePct;

    const discrepancies = buildDiscrepancies(userTx, best.exTx, {
      timestampToleranceSecs,
      quantityTolerancePct,
      timeDiffSecs: best.timeDiffSecs,
      qtyDiffPct: best.qtyDiffPct,
    });

    if (withinTimestamp && withinQty) {
      matchedExchangeIds.add(String(best.exTx._id));
      const reason = buildMatchReason(userTx, best.exTx, best.timeDiffSecs, best.qtyDiffPct, discrepancies);
      entries.push(
        buildEntry(runId, 'matched', userTx, best.exTx, best.score, reason, discrepancies)
      );
    } else {
      matchedExchangeIds.add(String(best.exTx._id));
      const failReasons = [];
      if (!withinTimestamp) {
        failReasons.push(
          `timestamp difference ${best.timeDiffSecs.toFixed(1)}s exceeds tolerance of ${timestampToleranceSecs}s`
        );
      }
      if (!withinQty) {
        failReasons.push(
          `quantity difference ${best.qtyDiffPct.toFixed(4)}% exceeds tolerance of ${quantityTolerancePct}%`
        );
      }
      const reason =
        `Candidate match found (${userTx.transactionId} ↔ ${best.exTx.transactionId}) ` +
        `but classified as CONFLICTING because: ${failReasons.join('; ')}`;
      entries.push(
        buildEntry(runId, 'conflicting', userTx, best.exTx, best.score, reason, discrepancies)
      );
    }
  }

  const unmatchedExchangeTxns = exchangeTxns.filter(
    (exTx) => !matchedExchangeIds.has(String(exTx._id))
  );

  for (const exTx of unmatchedExchangeTxns) {
    entries.push(
      buildEntry(runId, 'unmatched_exchange', null, exTx, null,
        `Exchange transaction ${exTx.transactionId} (asset=${exTx.asset}, type=${exTx.type}) ` +
        `has no matching user transaction`,
        []
      )
    );
  }

  if (entries.length > 0) {
    await ReconciliationEntry.insertMany(entries);
  }

  const summary = {
    matched: entries.filter((e) => e.category === 'matched').length,
    conflicting: entries.filter((e) => e.category === 'conflicting').length,
    unmatchedUser: entries.filter((e) => e.category === 'unmatched_user').length,
    unmatchedExchange: entries.filter((e) => e.category === 'unmatched_exchange').length,
  };

  console.log(`[Matching] Run ${runId}: matched=${summary.matched}, conflicting=${summary.conflicting}, ` +
    `unmatched_user=${summary.unmatchedUser}, unmatched_exchange=${summary.unmatchedExchange}`);

  return summary;
}

function txToSnapshot(tx) {
  if (!tx) return null;
  return {
    transactionId: tx.transactionId,
    timestamp: tx.timestamp,
    rawTimestamp: tx.raw?.timestamp,
    type: tx.type,
    asset: tx.asset,
    quantity: tx.quantity,
    priceUsd: tx.priceUsd,
    fee: tx.fee,
    note: tx.note,
    source: tx.source,
    rawRowIndex: tx.rawRowIndex,
  };
}

function buildEntry(runId, category, userTx, exchangeTx, score, reason, discrepancies) {
  return {
    runId,
    category,
    userTransaction: txToSnapshot(userTx),
    exchangeTransaction: txToSnapshot(exchangeTx),
    userTransactionDbId: userTx?._id ?? null,
    exchangeTransactionDbId: exchangeTx?._id ?? null,
    reason,
    matchScore: score,
    discrepancies,
  };
}

function buildDiscrepancies(userTx, exTx, tolerances) {
  const disc = [];

  disc.push({
    field: 'timestamp',
    userValue: userTx.timestamp,
    exchangeValue: exTx.timestamp,
    diff: tolerances.timeDiffSecs,
    diffPct: null,
    withinTolerance: tolerances.timeDiffSecs <= tolerances.timestampToleranceSecs,
  });

  disc.push({
    field: 'quantity',
    userValue: userTx.quantity,
    exchangeValue: exTx.quantity,
    diff: Math.abs((userTx.quantity ?? 0) - (exTx.quantity ?? 0)),
    diffPct: tolerances.qtyDiffPct,
    withinTolerance: tolerances.qtyDiffPct <= tolerances.quantityTolerancePct,
  });

  if (userTx.fee !== null && exTx.fee !== null && userTx.fee !== exTx.fee) {
    const feeDiff = Math.abs(userTx.fee - exTx.fee);
    const feeBase = Math.max(Math.abs(userTx.fee), Math.abs(exTx.fee), 1e-10);
    disc.push({
      field: 'fee',
      userValue: userTx.fee,
      exchangeValue: exTx.fee,
      diff: feeDiff,
      diffPct: (feeDiff / feeBase) * 100,
      withinTolerance: null,
    });
  }

  if (userTx.type !== exTx.type) {
    disc.push({
      field: 'type',
      userValue: userTx.type,
      exchangeValue: exTx.type,
      diff: null,
      diffPct: null,
      withinTolerance: true,
    });
  }

  return disc;
}

function buildMatchReason(userTx, exTx, timeDiffSecs, qtyDiffPct, discrepancies) {
  const parts = [
    `Matched: ${userTx.transactionId} (user) ↔ ${exTx.transactionId} (exchange)`,
    `asset=${userTx.asset}, type=${userTx.type}↔${exTx.type}`,
    `timestamp diff=${timeDiffSecs.toFixed(1)}s, qty diff=${qtyDiffPct.toFixed(4)}%`,
  ];

  const feeDiff = discrepancies.find((d) => d.field === 'fee');
  if (feeDiff) {
    parts.push(`Note: fee discrepancy (user=${feeDiff.userValue}, exchange=${feeDiff.exchangeValue})`);
  }

  if (userTx.type !== exTx.type) {
    parts.push(`Note: TRANSFER perspective flip applied (${userTx.type} ↔ ${exTx.type})`);
  }

  return parts.join(' | ');
}

module.exports = { runMatching };
