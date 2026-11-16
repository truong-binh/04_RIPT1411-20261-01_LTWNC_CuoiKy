require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const jwt = require('jsonwebtoken');
const { createProxyMiddleware } = require('http-proxy-middleware');

// ============================================================================
// API GATEWAY — điểm vào duy nhất của hệ thống HCNS microservices.
//  - Xác thực JWT tập trung (chung JWT_SECRET với các service).
//  - Định tuyến request tới đúng service theo prefix đường dẫn.
//  - Timeout + circuit breaker; phân biệt 503 (service chết) / 504 (timeout).
//  - KHÔNG chứa luật nghiệp vụ — chỉ điều phối.
// ============================================================================

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('Thiếu JWT_SECRET trong .env');

const TARGETS = {
  employee: process.env.EMPLOYEE_URL || 'http://employee-service:4001',
  attendance: process.env.ATTENDANCE_URL || 'http://attendance-service:4002',
  leave: process.env.LEAVE_URL || 'http://leave-service:4003',
  payroll: process.env.PAYROLL_URL || 'http://payroll-service:4004',
};
const TIMEOUT = Number(process.env.GATEWAY_TIMEOUT_MS) || 8000;
const CB_THRESHOLD = Number(process.env.CB_THRESHOLD) || 5;
const CB_COOLDOWN = Number(process.env.CB_COOLDOWN_MS) || 15000;

// Chọn service theo đường dẫn. Chấp nhận cả dạng có '/api' (router của proxy) lẫn
// đã bỏ '/api' (middleware mount tại '/api') -> bỏ tiền tố '/api' nếu còn.
function pickService(p) {
  if (p.startsWith('/api/')) p = p.slice(4);
  if (p.startsWith('/auth')) return 'employee';
  if (p.startsWith('/webhooks')) return 'leave';
  if (p.startsWith('/hr/leave') || p.startsWith('/hr/approvals')) return 'leave';
  if (p.startsWith('/hr')) return 'payroll';
  if (p.startsWith('/settings/departments')) return 'employee';
  if (p.startsWith('/settings')) return 'attendance';
  if (p.startsWith('/employees') || p.startsWith('/files')) return 'employee';
  if (p.startsWith('/attendance') || p.startsWith('/device')) return 'attendance';
  if (p.startsWith('/payroll') || p.startsWith('/salaries') || p.startsWith('/dashboard')) return 'payroll';
  return 'employee';
}
const PUBLIC = (p) => p.startsWith('/auth') || p.startsWith('/webhooks');

const app = express();
const corsOrigin = process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()) : true;
app.use(cors({ origin: corsOrigin }));
app.use(morgan('dev'));

// ---- Circuit breaker đơn giản theo từng service ----
const breakers = {};
const cb = (s) => (breakers[s] = breakers[s] || { fails: 0, openUntil: 0 });
const cbOpen = (s) => Date.now() < cb(s).openUntil;
function cbFail(s) { const b = cb(s); b.fails += 1; if (b.fails >= CB_THRESHOLD) { b.openUntil = Date.now() + CB_COOLDOWN; b.fails = 0; } }
function cbReset(s) { const b = cb(s); b.fails = 0; b.openUntil = 0; }

// ---- Xác thực JWT ----
function requireJwt(req, res, next) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!t) return res.status(401).json({ error: 'Chưa đăng nhập' });
  try { req.user = jwt.verify(t, JWT_SECRET); next(); }
  catch { return res.status(401).json({ error: 'Phiên đăng nhập hết hạn' }); }
}

// ---- Health tổng hợp (gọi /health từng service) ----
app.get('/api/health', async (req, res) => {
  const out = { gateway: 'ok', services: {} };
  await Promise.all(Object.entries(TARGETS).map(async ([name, base]) => {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2500);
      const r = await fetch(base.replace(/\/$/, '') + '/health', { signal: ctrl.signal });
      clearTimeout(timer);
      out.services[name] = r.ok ? 'ok' : 'down';
    } catch { out.services[name] = 'down'; }
  }));
  const allOk = Object.values(out.services).every((s) => s === 'ok');
  res.status(allOk ? 200 : 503).json(out);
});

// ---- Tài liệu API gộp (Swagger UI) ----
// Gateway không tự sinh tài liệu: nó LẤY LẠI openapi.yaml của từng service rồi
// phục vụ chung một trang Swagger UI có dropdown chọn service. Làm vậy vì trên
// docker-compose các service chỉ nghe trong mạng nội bộ (không publish cổng ra
// ngoài), nên trình duyệt không gọi thẳng /docs của service được.
app.get('/api/docs/:svc.yaml', async (req, res) => {
  const base = TARGETS[req.params.svc];
  if (!base) return res.status(404).json({ error: 'Service khong ton tai' });
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60000);
    const r = await fetch(base.replace(/\/$/, '') + '/openapi.yaml', { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) return res.status(502).json({ error: `Service ${req.params.svc} khong tra ve spec (${r.status})` });
    // Chen server = chinh dia chi gateway dang phuc vu request nay, de nut "Try it out"
    // luon goi dung noi (localhost khi chay may, onrender.com khi deploy) ma khong
    // phai cau hinh them bien moi truong.
    const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    const here = `${proto}://${req.get('host')}/api`;
    const extra = ['servers:', '  - url: ' + here, '    description: API Gateway (dang dung)'].join('\n');
    res.type('text/yaml; charset=utf-8').send((await r.text()).replace(/^servers:$/m, extra));
  } catch (e) {
    res.status(503).json({ error: `Khong lay duoc spec tu ${req.params.svc}: ${e.message}` });
  }
});

app.get('/api/docs', (req, res) => {
  const urls = Object.keys(TARGETS).map((n) => `{ name: '${n}-service', url: '/api/docs/${n}.yaml' }`).join(', ');
  res.type('html').send(`<!doctype html>
<html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HCNS - Tai lieu API</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css">
<style>
 body{margin:0}
 .hcns-note{font-family:system-ui,sans-serif;max-width:1100px;margin:16px auto 0;padding:12px 16px;
   background:#eef6ff;border:1px solid #cfe3ff;border-radius:8px;line-height:1.6}
 .hcns-note code{background:#fff;padding:2px 6px;border-radius:4px}
</style></head><body>
<div class="hcns-note">
  <b>HCNS Microservices</b> — chọn service ở ô <i>Select a definition</i> góc trên.
  Mọi endpoint đi qua API Gateway và cần JWT: gọi <code>POST /auth/login</code>
  với <code>admin@demo.local</code> / <code>admin123</code>, copy <code>access_token</code>,
  bấm <b>Authorize</b> rồi dán vào. Trạng thái: <a href="/api/health">/api/health</a>.
</div>
<div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>
  SwaggerUIBundle({
    urls: [${urls}],
    dom_id: '#swagger-ui',
    deepLinking: true,
    tryItOutEnabled: true,
    persistAuthorization: true,
    docExpansion: 'list',
  });
</script>
</body></html>`);
});

// ---- Keep-alive cho hosting free (Render…) ----
// Gọi /health của cả 4 service để đánh thức chúng, nhưng LUÔN trả 200 để dịch vụ
// cron bên ngoài (cron-job.org, UptimeRobot…) không báo động giả.
// Khác với /api/health: endpoint kia trả 503 khi có service chết — dùng để chấm điểm
// độ tin cậy, không dùng để ping định kỳ.
// LƯU Ý (đã đo thực tế trên Render free):
// Request đi TỪ BÊN NGOÀI vào một service đang ngủ sẽ được Render giữ lại ~13-18s rồi
// trả 200 sau khi instance khởi động xong. Nhưng request đi TỪ SERVICE NÀY SANG SERVICE
// KHÁC bên trong Render thì bị trả lỗi ngay (~100ms) và KHÔNG kích hoạt đánh thức.
// => Endpoint này chỉ dùng để BÁO TRẠNG THÁI và giữ cho gateway khỏi ngủ.
//    Muốn đánh thức cả 4 service thì phải gọi từ trình duyệt: mở /wake.html trên web,
//    hoặc tạo cron riêng cho từng URL service (xem README).
// Vì vậy chỉ thử lại vài lần ngắn, không chờ lâu vô ích.
const KA_TRIES = Number(process.env.KEEPALIVE_TRIES) || 3;
const KA_GAP = Number(process.env.KEEPALIVE_GAP_MS) || 2000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.get('/api/keepalive', async (req, res) => {
  const services = {};
  await Promise.all(Object.entries(TARGETS).map(async ([name, base]) => {
    const t0 = Date.now();
    let tries = 0;
    let last = null;
    for (let i = 0; i < KA_TRIES; i++) {
      tries = i + 1;
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 20000);
        const r = await fetch(base.replace(/\/$/, '') + '/health', { signal: ctrl.signal });
        clearTimeout(timer);
        if (r.ok) {
          services[name] = { status: 'ok', ms: Date.now() - t0, tries };
          return;
        }
        last = 'HTTP ' + r.status;
      } catch (e) {
        last = e.name;
      }
      if (i < KA_TRIES - 1) await sleep(KA_GAP);
    }
    services[name] = { status: 'down', ms: Date.now() - t0, tries, error: last };
  }));
  const awake = Object.values(services).filter((s) => s.status === 'ok').length;
  res.status(200).json({ ok: true, awake: `${awake}/4`, services, at: new Date().toISOString() });
});

// ---- Mạch chính: mọi /api/* ----
// Mount tại '/api' nên req.url/req.path bên trong đã bỏ '/api' -> forward thẳng tới service.
app.use('/api',
  // 1) chọn service + circuit breaker + xác thực JWT (trừ route public)
  (req, res, next) => {
    const svc = pickService(req.path);
    req._service = svc;
    if (cbOpen(svc)) return res.status(503).json({ error: `Service ${svc} tạm ngắt (circuit breaker) — thử lại sau` });
    if (PUBLIC(req.path)) return next();
    return requireJwt(req, res, next);
  },
  // 2) proxy tới service đã chọn
  createProxyMiddleware({
    changeOrigin: true,
    pathRewrite: { '^/api': '' },     // /api/auth/login -> /auth/login
    router: (req) => TARGETS[pickService(req.path)],
    target: TARGETS.employee, // fallback (router luôn ghi đè)
    proxyTimeout: TIMEOUT,   // chỉ đặt timeout cho kết nối TỚI service (không đặt 'timeout' socket client -> tránh đóng kết nối thành 000)
    onProxyRes: (proxyRes, req) => { cbReset(req._service); },
    onError: (err, req, res) => {
      cbFail(req._service);
      const msg = err.message || '';
      // service treo/không trả lời (proxyTimeout) -> 504; service chết/từ chối -> 503
      const isTimeout = ['ETIMEDOUT', 'ECONNABORTED'].includes(err.code) || /timeout|socket hang up|aborted/i.test(msg);
      const code = isTimeout ? 504 : 503;
      if (!res.headersSent) {
        res.status(code).json({ error: `Service ${req._service} không phản hồi (${isTimeout ? 'timeout' : err.code || 'lỗi hạ tầng'})` });
      }
    },
  })
);

app.use((req, res) => res.status(404).json({ error: 'Không tìm thấy endpoint' }));

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => console.log(`API Gateway chạy tại http://localhost:${PORT}`));
