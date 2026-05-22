# Transaction Reconciliation Engine

A Node.js/Express service that ingests crypto transaction records from two CSV sources (user wallet exports and exchange exports), normalizes and validates them, matches corresponding transactions using tolerance-based scoring, and exposes a REST API for triggering runs and querying results.

---

## Setup

### Prerequisites

- Node.js >= 18.0.0
- MongoDB running locally (default: `mongodb://localhost:27017`)

### Install

```bash
git clone <repo-url>
cd reconciliation-engine
npm install
cp .env.example .env
# Edit .env as needed
```

### Run

```bash
# Production
npm start

# Development (auto-reload)
npm run dev
```

The server starts on `http://localhost:3000` by default.

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP server port |
| `MONGODB_URI` | `mongodb://localhost:27017/reconciliation` | MongoDB connection string |
| `TIMESTAMP_TOLERANCE_SECONDS` | `300` | Max allowed timestamp difference (seconds) for a match |
| `QUANTITY_TOLERANCE_PCT` | `0.01` | Max allowed quantity difference (%) for a match |
| `USER_CSV_PATH` | `./data/user_transactions.csv` | Path to user transaction CSV |
| `EXCHANGE_CSV_PATH` | `./data/exchange_transactions.csv` | Path to exchange transaction CSV |

---

## API Usage

### Health Check

```bash
curl http://localhost:3000/health
```

### Trigger a Reconciliation Run

```bash
# Using default config from .env
curl -X POST http://localhost:3000/reconcile \
  -H "Content-Type: application/json" \
  -d '{}'

# With custom tolerances
curl -X POST http://localhost:3000/reconcile \
  -H "Content-Type: application/json" \
  -d '{
    "timestampToleranceSecs": 60,
    "quantityTolerancePct": 0.05
  }'
```

Response (202 Accepted):
```json
{
  "success": true,
  "message": "Reconciliation run started",
  "runId": "run-2024-03-01-AbCd1234",
  "config": {
    "timestampToleranceSecs": 300,
    "quantityTolerancePct": 0.01
  }
}
```

The run executes asynchronously. Poll the summary endpoint to check completion.

### Get Run Summary

```bash
curl http://localhost:3000/report/{runId}/summary
```

Response:
```json
{
  "success": true,
  "runId": "run-2024-03-01-AbCd1234",
  "status": "completed",
  "summary": {
    "matched": 18,
    "conflicting": 2,
    "unmatchedUser": 5,
    "unmatchedExchange": 3,
    "flaggedUser": 6,
    "flaggedExchange": 0,
    "totalUserRows": 25,
    "totalExchangeRows": 25
  }
}
```

### Get Full Report (JSON)

```bash
# All entries
curl http://localhost:3000/report/{runId}

# Filter by category
curl "http://localhost:3000/report/{runId}?category=conflicting"
curl "http://localhost:3000/report/{runId}?category=matched"
curl "http://localhost:3000/report/{runId}?category=unmatched_user"
curl "http://localhost:3000/report/{runId}?category=unmatched_exchange"
```

### Get Full Report (CSV Download)

```bash
curl "http://localhost:3000/report/{runId}?format=csv" \
  -o reconciliation-report.csv
```

### Get Unmatched Transactions

```bash
# All unmatched (both sides)
curl http://localhost:3000/report/{runId}/unmatched

# Only user-side unmatched
curl "http://localhost:3000/report/{runId}/unmatched?source=user"

# Only exchange-side unmatched
curl "http://localhost:3000/report/{runId}/unmatched?source=exchange"
```

### Get Data Quality Log (JSON)

```bash
curl http://localhost:3000/report/{runId}/data-quality
```

### Get Data Quality Log (CSV Download)

```bash
curl "http://localhost:3000/report/{runId}/data-quality?format=csv" \
  -o dq-report.csv
```

---

## Project Structure

```
reconciliation-engine/
├── data/
│   ├── user_transactions.csv        # User wallet export (sample)
│   └── exchange_transactions.csv    # Exchange export (sample)
├── src/
│   ├── app.js                       # Express app entry point
│   ├── config/
│   │   └── index.js                 # Centralized config (env vars + constants)
│   ├── db/
│   │   └── connection.js            # Mongoose connect/disconnect with retry
│   ├── ingestion/
│   │   ├── csvParser.js             # CSV parsing, normalization, DB insert
│   │   ├── normalizer.js            # Asset alias resolution, type normalization
│   │   └── validator.js             # Per-row validation rules
│   ├── matching/
│   │   └── engine.js                # Core matching algorithm
│   ├── middleware/
│   │   └── errorHandler.js          # Centralized Express error handler
│   ├── models/
│   │   ├── DataQualityLog.js        # Schema for data quality issues
│   │   ├── ReconciliationEntry.js   # Schema for match/unmatch results
│   │   ├── ReconciliationRun.js     # Schema for run metadata & summary
│   │   └── Transaction.js           # Schema for ingested transactions
│   ├── reporting/
│   │   └── generator.js             # CSV report generation
│   └── routes/
│       ├── reconcile.js             # POST /reconcile
│       └── report.js                # GET /report/:runId/*
├── .env
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

---

## Key Design Decisions

1. **Async run model with immediate 202 response.** `POST /reconcile` returns immediately with a `runId`; ingestion and matching run via `setImmediate` in the background. This keeps the API non-blocking for long CSV files and lets the caller poll for status.

2. **Tolerance-based scoring for matching.** Each candidate exchange transaction is scored as `(timeDiff / timestampTolerance) + (qtyDiffPct / quantityTolerancePct)`. The lowest-scoring candidate wins. This produces a stable, deterministic ranking and naturally prefers both temporal and quantity closeness simultaneously.

3. **Candidate window pre-filter.** Before scoring, candidates are filtered to a wide window (`timestampToleranceSecs * 12` by default). This avoids O(n²) scoring across all transactions while still catching matches that fall outside the strict tolerance (which then become "conflicting" entries).

4. **TRANSFER perspective flip.** A user-side `TRANSFER_OUT` and an exchange-side `TRANSFER_IN` represent the same real-world event from opposite perspectives. The `typesCompatible()` function in `normalizer.js` maps these as equivalent during matching, with a discrepancy note recorded in the result.

5. **Asset alias normalization at ingestion time.** Synonyms like `bitcoin` → `BTC` are resolved in `normalizer.js` using a configurable `assetAliases` map in `config/index.js`. Normalization happens before any transaction is persisted, so the matching engine always works with canonical ticker symbols.

6. **Invalid rows excluded from matching, not deleted.** Rows that fail validation (malformed timestamp, negative quantity, duplicate ID) are persisted to MongoDB with `isValid: false` and a full `dataQualityIssues` array. They appear in the data-quality report but are never fed to the matching engine, keeping match results clean.

7. **Separation of `conflicting` vs `unmatched`.** When the best candidate exceeds a tolerance threshold, the entry is categorized `conflicting` (not `unmatched_user`) so that operations teams can distinguish "we found something close but it does not agree" from "we found nothing at all". Both the user and exchange transaction snapshots are stored on the entry.

8. **Immutable snapshots in ReconciliationEntry.** The `userTransaction` and `exchangeTransaction` fields store full denormalized snapshots (not just ObjectId references). This means a report can be read without joining back to the transactions collection, and historical runs remain interpretable even if the transaction documents are cleaned up.

9. **Per-field discrepancy records.** Each reconciliation entry stores a `discrepancies` array breaking down timestamp diff, quantity diff percentage, fee mismatch, and type perspective flip individually. This lets downstream consumers filter or alert on specific discrepancy types without re-parsing reason strings.
