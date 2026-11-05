/**
 * Tích hợp Lark Open API (bản .larksuite.com):
 *  - Lấy tenant_access_token
 *  - Giải lark_user_id từ email/điện thoại (Contact API)
 *  - Đẩy giờ chấm vào Lark Attendance (user_flows batch_create)
 *
 * Cần trong .env: LARK_APP_ID, LARK_APP_SECRET
 * (Tùy chọn) LARK_BASE = https://open.larksuite.com/open-apis  (mặc định quốc tế)
 *
 * MICROSERVICE: các hàm ĐỒNG BỘ bảng `employees` (lark_user_id / avatar_url) thuộc
 * domain employee-service. employee-service (contract v2) expose
 * `PATCH /internal/employees/:code` để ghi { enroll_id?, lark_user_id?, avatar_url? },
 * nên resolveUserIds / syncAvatars ghi qua PATCH đó (best-effort try/catch). Các hàm
 * gọi Lark thuần (token, push giờ chấm, gửi tin) giữ nguyên. Riêng
 * syncMappingFromBitable còn TẠO hồ sơ NV mới -> chưa có endpoint create, vẫn 501.
 */
const https = require('https');
const http = require('../lib/http');

const APP_ID = process.env.LARK_APP_ID;
const APP_SECRET = process.env.LARK_APP_SECRET;
const BASE = (process.env.LARK_BASE || 'https://open.larksuite.com/open-apis').replace(/\/$/, '');
const MAPPING_APP_TOKEN = process.env.LARK_MAPPING_APP_TOKEN;
const MAPPING_TABLE = process.env.LARK_MAPPING_TABLE;
// employee_type dùng cho Attendance API ('employee_id' = Lark user_id)
const EMPLOYEE_TYPE = process.env.LARK_EMPLOYEE_TYPE || 'employee_id';
const TIMEZONE = process.env.LARK_TIMEZONE || 'Asia/Ho_Chi_Minh';
const DEFAULT_LOCATION = process.env.LARK_LOCATION || '67A Trương Định';

function isConfigured() {
  return !!(APP_ID && APP_SECRET);
}

function request(method, path, { token, body, query: qs } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(BASE + path);
    if (qs) for (const [k, v] of Object.entries(qs)) url.searchParams.set(k, v);
    const payload = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json; charset=utf-8' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);
    const req = https.request(url, { method, headers, timeout: 15000 }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch { reject(new Error('Lark trả về dữ liệu lỗi')); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Lark không phản hồi')); });
    if (payload) req.write(payload);
    req.end();
  });
}

let cachedToken = null;
let tokenExpire = 0;

async function getToken() {
  if (!isConfigured()) throw new Error('Chưa cấu hình LARK_APP_ID / LARK_APP_SECRET');
  const now = Date.now();
  if (cachedToken && now < tokenExpire - 60000) return cachedToken;
  const r = await request('POST', '/auth/v3/tenant_access_token/internal', {
    body: { app_id: APP_ID, app_secret: APP_SECRET },
  });
  if (r.code !== 0) throw new Error(`Lấy token Lark lỗi: ${r.msg}`);
  cachedToken = r.tenant_access_token;
  tokenExpire = now + (r.expire || 7200) * 1000;
  return cachedToken;
}

function normalizeName(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Lấy toàn bộ user trong phạm vi app (qua Contact scopes, phân trang)
async function listAllUsers() {
  const token = await getToken();
  const openIds = [];
  let pageToken = '';
  for (let guard = 0; guard < 100; guard++) {
    const r = await request('GET', '/contact/v3/scopes', {
      token,
      query: { user_id_type: 'open_id', page_size: 100, ...(pageToken ? { page_token: pageToken } : {}) },
    });
    if (r.code !== 0) break;
    openIds.push(...(r.data?.user_ids || []));
    if (!r.data?.has_more) break;
    pageToken = r.data.page_token;
  }

  // batch get thông tin (tối đa 50/lần)
  const users = [];
  for (let i = 0; i < openIds.length; i += 50) {
    const chunk = openIds.slice(i, i + 50);
    const qs = new URLSearchParams();
    qs.set('user_id_type', 'open_id');
    for (const id of chunk) qs.append('user_ids', id);
    const r = await request('GET', `/contact/v3/users/batch?${qs.toString()}`, { token });
    if (r.code === 0) {
      for (const u of r.data?.items || []) {
        users.push({
          open_id: u.open_id, user_id: u.user_id || '', name: u.name, email: u.email || '', mobile: u.mobile || '',
          avatar: u.avatar?.avatar_240 || u.avatar?.avatar_640 || u.avatar?.avatar_72 || '',
        });
      }
    }
  }
  return users;
}

// Đọc bảng mapping (Bitable) của công ty: Mã Ozo ↔ Mã chấm công ↔ Lark User ID.
// Tự điền enroll_id + lark_user_id vào bảng employees theo Mã Ozo (= employee_code).
//
// TODO cross-service: bảng `employees` thuộc employee-service. Hàm này ĐỌC + GHI
// enroll_id/lark_user_id và có thể TẠO hồ sơ mới — toàn bộ là nghiệp vụ của
// employee-service. employee-service chưa expose endpoint GHI mapping, nên logic
// này cần chuyển sang employee-service (hoặc employee-service bổ sung
// POST /internal/employees/mapping rồi gọi qua http). Tạm thời không chạy ở
// leave-service (service này không sở hữu bảng employees).
async function syncMappingFromBitable() {
  throw Object.assign(
    new Error('syncMappingFromBitable thuộc employee-service (ghi enroll_id/lark_user_id vào employees) — chưa có endpoint nội bộ'),
    { status: 501 });
}

// Map lark_user_id theo TÊN (fallback khi không có bảng mapping).
// ĐỌC danh sách user Lark (listAllUsers) + NV (employee-service), khớp theo tên đã
// chuẩn hoá, rồi GHI lark_user_id qua PATCH /internal/employees/:code (employee-service).
async function resolveUserIds() {
  const [users, emps] = await Promise.all([
    listAllUsers(),
    http.get('employee', '/internal/employees', { query: { status: 'active' } }),
  ]);
  const byName = {};
  for (const u of users) {
    const key = normalizeName(u.name);
    if (key && !byName[key]) byName[key] = u;
  }
  let matched = 0;
  const unmatched = [];
  for (const e of emps || []) {
    if (e.lark_user_id) continue;                       // đã có -> bỏ qua
    const u = byName[normalizeName(e.full_name)];
    const uid = u && (u.user_id || u.open_id);
    if (!uid) { unmatched.push(e.employee_code); continue; }
    try {
      await http.call('employee', '/internal/employees/' + e.employee_code, {
        method: 'PATCH', body: { lark_user_id: uid },
      });
      matched += 1;
    } catch (err) {
      unmatched.push(e.employee_code);                  // lỗi phụ -> không chặn luồng
    }
  }
  return { matched, unmatched };
}

/**
 * Đẩy các lượt chấm lên Lark Attendance.
 * flows: [{ lark_user_id, check_time(Date), comment }]
 * Lark cần timestamp giây (string). type: 1 = ra, 0 = vào (ta để mặc định theo giờ).
 */
async function pushUserFlows(flows) {
  if (!flows.length) return { pushed: 0, failed: 0 };
  const token = await getToken();
  // Định dạng khớp tool công ty đã chạy: employee_type=employee_id, type=5 (máy
  // chấm công), có time_zone; check_time là Unix giây (string).
  const records = flows.map((f) => ({
    user_id: f.lark_user_id,
    creator_id: f.lark_user_id,
    location_name: f.location_name || DEFAULT_LOCATION,
    check_time: String(Math.floor(new Date(f.check_time).getTime() / 1000)),
    time_zone: TIMEZONE,
    comment: f.comment || 'Đồng bộ từ HCNS (máy chấm công)',
    is_field: false,
    is_wifi: false,
    type: 5,
    photo_urls: [],
  }));

  let pushed = 0;
  const errors = [];
  for (let i = 0; i < records.length; i += 50) {
    const batch = records.slice(i, i + 50);
    const r = await request('POST', '/attendance/v1/user_flows/batch_create', {
      token,
      query: { employee_type: EMPLOYEE_TYPE },
      body: { flow_records: batch },
    });
    if (r.code !== 0) errors.push(`${r.msg} (code ${r.code})`);
    else pushed += batch.length;
  }
  if (pushed === 0 && errors.length) throw new Error(`Đẩy Lark lỗi: ${errors[0]}`);
  return { pushed, failed: records.length - pushed, errors };
}

// ---- Gửi tin nhắn / file vào chat Lark (để báo cáo cho HR) ----
const NOTIFY_CHAT = process.env.LARK_NOTIFY_CHAT || null;

// Upload file lên Lark -> file_key (dùng fetch + FormData native của Node 20+)
async function uploadFile(buffer, fileName) {
  const token = await getToken();
  const form = new FormData();
  form.append('file_type', 'stream');
  form.append('file_name', fileName);
  form.append('file', new Blob([buffer]), fileName);
  const res = await fetch(`${BASE}/im/v1/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const j = await res.json();
  if (j.code !== 0) throw new Error(`Upload file Lark lỗi: ${j.msg}`);
  return j.data.file_key;
}

async function sendText(chatId, text) {
  const token = await getToken();
  const r = await request('POST', '/im/v1/messages', {
    token,
    query: { receive_id_type: 'chat_id' },
    body: { receive_id: chatId, msg_type: 'text', content: JSON.stringify({ text }) },
  });
  if (r.code !== 0) throw new Error(`Gửi tin Lark lỗi: ${r.msg}`);
  return true;
}

async function sendFile(chatId, fileKey) {
  const token = await getToken();
  const r = await request('POST', '/im/v1/messages', {
    token,
    query: { receive_id_type: 'chat_id' },
    body: { receive_id: chatId, msg_type: 'file', content: JSON.stringify({ file_key: fileKey }) },
  });
  if (r.code !== 0) throw new Error(`Gửi file Lark lỗi: ${r.msg}`);
  return true;
}

// Kéo AVATAR từ Lark về cho NV. CHỈ khớp theo Lark ID (lark_user_id = user_id,
// hoặc open_id) — KHÔNG khớp theo tên để tránh gán nhầm avatar người khác.
// avatar_url là URL CDN Feishu công khai (ổn định), lưu vào employees.avatar_url.
//
// ĐỌC avatar từ Lark (listAllUsers) + danh sách NV (employee-service), khớp theo
// Lark ID (lark_user_id = user_id hoặc open_id), rồi GHI avatar_url qua
// PATCH /internal/employees/:code (employee-service), best-effort.
async function syncAvatars() {
  const [users, emps] = await Promise.all([
    listAllUsers(),
    http.get('employee', '/internal/employees', { query: { status: 'active' } }),
  ]);
  const byLark = {};
  for (const u of users) {
    if (u.user_id) byLark[u.user_id] = u;
    if (u.open_id) byLark[u.open_id] = u;
  }
  let updated = 0;
  for (const e of emps || []) {
    if (!e.lark_user_id) continue;
    const u = byLark[e.lark_user_id];
    if (!u || !u.avatar) continue;
    if (e.avatar_url === u.avatar) continue;             // không đổi -> bỏ qua
    try {
      await http.call('employee', '/internal/employees/' + e.employee_code, {
        method: 'PATCH', body: { avatar_url: u.avatar },
      });
      updated += 1;
    } catch (err) { /* lỗi phụ (avatar) không chặn luồng chính */ }
  }
  return { updated };
}

module.exports = {
  isConfigured, getToken, request, resolveUserIds, pushUserFlows, listAllUsers,
  uploadFile, sendText, sendFile, NOTIFY_CHAT, syncAvatars, syncMappingFromBitable,
};
