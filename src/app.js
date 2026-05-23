// src/app.js
'use strict';

const express = require('express');
const path = require('path');
const reconcileRouter = require('./routes/reconcile');
const reportRouter = require('./routes/report');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.set('json spaces', 2);
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, '../public')));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/reconcile', reconcileRouter);
app.use('/report', reportRouter);

app.use((req, res) => {
  res.status(404).json({ success: false, error: `Route ${req.method} ${req.path} not found` });
});

app.use(errorHandler);

module.exports = app;
