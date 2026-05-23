// api/index.js — Vercel serverless entry point
'use strict';

const { connect } = require('../src/db/connection');
const app = require('../src/app');

module.exports = async (req, res) => {
  await connect();
  return app(req, res);
};
