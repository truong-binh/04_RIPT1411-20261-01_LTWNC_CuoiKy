// Goi lien service tin cay: timeout, retry co backoff, phan biet loi nghiep vu (4xx)
// voi loi ha tang (503/504). Dia chi service lay tu bien moi truong.
const BASES = {
  employee:   process.env.EMPLOYEE_URL,
  attendance: process.env.ATTENDANCE_URL,
  leave:      process.env.LEAVE_URL,
  payroll:    process.env.PAYROLL_URL,
};
const TIMEOUT = Number(process.env.SVC_TIMEOUT_MS) || 3000;
const RETRIES = Number(process.env.SVC_RETRIES) || 2;

function qs(q) {
  if (!q) return '';
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null) s.append(k, v);
  const str = s.toString();
  return str ? '?' + str : '';
}

async function call(service, path, opts = {}) {
  const base = BASES[service];
  if (!base) throw Object.assign(new Error('Chua cau hinh URL cho service ' + service), { status: 500 });
  const url = base.replace(/\/$/, '') + path + qs(opts.query);
  const method = opts.method || 'GET';
  let lastErr;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeout || TIMEOUT);
    try {
      const res = await fetch(url, {
        method, signal: ctrl.signal,
        headers: { 'content-type': 'application/json', ...(opts.headers || {}) },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
      clearTimeout(timer);
      const text = await res.text();
      const data = text ? JSON.parse(text) : null;
      if (res.ok) return data;
      if (res.status >= 400 && res.status < 500) {
        // Loi nghiep vu: nem ngay, KHONG retry
        throw Object.assign(new Error(data?.error || ('Loi ' + res.status)), { status: res.status, business: true, errors: data?.errors });
      }
      lastErr = Object.assign(new Error(data?.error || ('Service ' + service + ' loi ' + res.status)), { status: 503, infra: true });
    } catch (e) {
      clearTimeout(timer);
      if (e.business) throw e; // 4xx: khong retry
      const isTimeout = e.name === 'AbortError';
      lastErr = Object.assign(
        new Error(isTimeout ? ('Service ' + service + ' qua thoi gian (timeout)') : ('Khong goi duoc service ' + service + ': ' + e.message)),
        { status: isTimeout ? 504 : 503, infra: true });
    }
    if (attempt < RETRIES) await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
  }
  throw lastErr;
}

const get = (s, p, o) => call(s, p, { ...o, method: 'GET' });
const post = (s, p, body, o) => call(s, p, { ...o, method: 'POST', body });
const put = (s, p, body, o) => call(s, p, { ...o, method: 'PUT', body });
const del = (s, p, o) => call(s, p, { ...o, method: 'DELETE' });

module.exports = { call, get, post, put, del, BASES };
