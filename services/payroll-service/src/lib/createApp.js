const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const fs = require('fs');
const path = require('path');
const { notFound, errorHandler } = require('./errorHandler');
const { pool } = require('./db');

// Tep OpenAPI nam o goc service (canh package.json): src/lib -> ../../openapi.yaml
const SPEC_FILE = path.join(__dirname, '..', '..', 'openapi.yaml');

// Doc spec va chen them server cua ban deploy (neu co PUBLIC_API_URL) len DAU danh
// sach, de nut "Try it out" cua Swagger UI goi dung gateway dang chay. Muc localhost
// van giu nguyen phia duoi cho ban chay may.
function readSpec() {
  const text = fs.readFileSync(SPEC_FILE, 'utf8');
  const pub = (process.env.PUBLIC_API_URL || '').trim();
  if (!pub) return text;
  const extra = ['servers:', '  - url: ' + pub, '    description: API Gateway (ban deploy)'].join('\n');
  return text.replace(/^servers:$/m, extra);
}

// Trang tai lieu API dung Swagger UI tai tu CDN.
const docsHtml = (name) => `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${name} - Tai lieu API</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css">
  <style>body { margin: 0 } .swagger-ui .topbar { display: none }</style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    SwaggerUIBundle({
      url: '/openapi.yaml',
      dom_id: '#swagger-ui',
      deepLinking: true,
      tryItOutEnabled: true,
      persistAuthorization: true,
      docExpansion: 'list',
    });
  </script>
</body>
</html>`;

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

  // --- Tai lieu API (cong khai, khong can JWT vi dang ky truoc requireAuth) ---
  app.get('/openapi.yaml', (req, res) => {
    try { res.type('text/yaml; charset=utf-8').send(readSpec()); }
    catch { res.status(404).json({ error: 'Khong tim thay tep openapi.yaml' }); }
  });
  app.get('/docs', (req, res) => {
    if (!fs.existsSync(SPEC_FILE)) return res.status(404).json({ error: 'Khong tim thay tep openapi.yaml' });
    res.type('html').send(docsHtml(name || 'HCNS service'));
  });

  if (mount) mount(app);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
