const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const { notFound, errorHandler } = require('./errorHandler');
const { pool } = require('./db');

// Tao Express app chuan cho 1 service: cors, json, log, GET /health (kiem tra DB).
// mount(app): noi dang ky cac router cua service.
function createApp({ name, mount } = {}) {
  const app = express();
  const corsOrigin = process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()) : true;
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json({ limit: '20mb' }));
  app.use(morgan('dev'));

  app.get('/health', async (req, res) => {
    try { await pool.query('SELECT 1'); res.json({ status: 'ok', service: name }); }
    catch (e) { res.status(503).json({ status: 'down', service: name, error: e.message }); }
  });

  if (mount) mount(app);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
