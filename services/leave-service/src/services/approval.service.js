const { query } = require('../lib/db');
const http = require('../lib/http');
const leaveService = require('./leave.service');
const lark = require('./lark.service');

// Loại phiếu trên Lark + mốc ngày bắt đầu xử lý (chỉ xử lý từ khi có dữ liệu máy)
const REMEDY_CODE = process.env.LARK_REMEDY_CODE || '8B032A66-5DDB-4ABC-A12F-0DDA84B0A111';
const LEAVE_CODE = process.env.LARK_LEAVE_CODE || '97DC7E9D-F531-409C-86B4-7349E88A2B34';
const TRIP_CODE = process.env.LARK_TRIP_CODE || '9AB5F240-9D69-47D5-925C-BB021E05E6BF';
const WFH_CODE = process.env.LARK_WFH_CODE || '0B078538-6CFE-4AE6-B23E-B25FD4FBE940';
const APPROVAL_FROM = process.env.LARK_APPROVAL_FROM || '2026-08-01';

// ---------------------------------------------------------------------------
// Các thao tác SỬA/BÙ CHẤM CÔNG đọc & ghi attendance_daily / attendance_records —
// thuộc attendance-service, gọi qua các endpoint /internal (contract v2):
//   apply-correction / remove-correction / revert-record / daily-status.
// Các lỗi hạ tầng (attendance down) sẽ được per-ticket try/catch bắt và ghi vào
// res.errors để lần sync sau tự thử lại, KHÔNG đánh dấu phiếu là đã xử lý.
async function applyCorrection(emp, fix) {
  return http.post('attendance', '/internal/apply-correction', { employee_code: emp, fix });
}
async function removeCorrection(emp, date /* , time */) {
  return http.post('attendance', '/internal/remove-correction', { employee_code: emp, date });
}
async function revertRecordDate(emp, date) {
  return http.post('attendance', '/internal/revert-record', { employee_code: emp, date });
}
async function attendanceDailyStatus(emp, date) {
  const r = await http.get('attendance', '/internal/daily-status', { query: { employee_code: emp, date } });
  return r && r.status;
}
// ---------------------------------------------------------------------------

// Ngày VN (UTC+7) từ chuỗi ISO UTC
function vnDate(isoUtc) {
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);
}
// Ngày KẾT THÚC thực (bao gồm) của phiếu nghỉ. Lark để end = mốc 0h giờ VN của
// NGÀY KẾ (loại trừ) với nghỉ nguyên ngày -> phải lùi 1 ngày. Nghỉ nửa ngày thì
// end có giờ (vd 12:00) nên giữ nguyên.
function vnEndDate(isoUtc) {
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return null;
  const vn = new Date(d.getTime() + 7 * 3600000).toISOString();
  if (vn.slice(11, 16) === '00:00') {
    return new Date(new Date(d.getTime() + 7 * 3600000).getTime() - 86400000).toISOString().slice(0, 10);
  }
  return vn.slice(0, 10);
}
// Liệt kê các ngày từ start->end (YYYY-MM-DD), bỏ Chủ nhật
function enumerateDates(start, end) {
  const out = [];
  let d = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end}T00:00:00Z`);
  for (let i = 0; i < 60 && d <= e; i++) {
    if (d.getUTCDay() !== 0) out.push(d.toISOString().slice(0, 10));
    d = new Date(d.getTime() + 86400000);
  }
  return out;
}

// Map lark_user_id -> employee_code qua employee-service (bảng employees thuộc
// employee-service; thay cho `SELECT employee_code FROM employees WHERE lark_user_id`).
async function larkCodeMap() {
  const emps = await http.get('employee', '/internal/employees');
  const m = {};
  for (const e of emps || []) if (e.lark_user_id) m[e.lark_user_id] = e.employee_code;
  return m;
}
async function empByLark(userId) {
  if (!userId) return null;
  return (await larkCodeMap())[userId] || null;
}

// Lưu/đánh dấu 1 phiếu đã xử lý vào bảng approvals (tránh xử lý lại)
async function markApproval(instanceCode, type, requester, employeeCode, status, detail) {
  await query(
    `INSERT INTO approvals (source, external_id, type, requester, employee_code, status, detail, updated_at)
     VALUES ('lark', $1, $2, $3, $4, $5, $6::jsonb, now())
     ON CONFLICT (external_id) DO UPDATE SET
       status = EXCLUDED.status, employee_code = COALESCE(EXCLUDED.employee_code, approvals.employee_code),
       detail = EXCLUDED.detail, updated_at = now()`,
    [instanceCode, type, requester || null, employeeCode || null, status, JSON.stringify(detail || {})]);
}

// Lấy toàn bộ instance_code của 1 loại phiếu trong khoảng thời gian (ms)
async function listInstances(approvalCode, token, sinceMs) {
  const codes = [];
  let pageToken = '';
  for (let i = 0; i < 30; i++) {
    const q = new URLSearchParams({
      approval_code: approvalCode, start_time: String(sinceMs), end_time: String(Date.now()), page_size: '100',
    });
    if (pageToken) q.set('page_token', pageToken);
    const r = await lark.request('GET', `/approval/v4/instances?${q.toString()}`, { token });
    if (r.code !== 0) throw new Error(`Lark approval list lỗi: ${r.msg || r.code}`);
    codes.push(...(r.data.instance_code_list || []));
    if (!r.data.has_more) break;
    pageToken = r.data.page_token;
  }
  return codes;
}

// Trạng thái CUỐI, bỏ qua khỏi kiểm lại. APPROVED CỐ Ý không nằm đây: phải kiểm
// lại để phát hiện phiếu bị THU HỒI/HỦY sau khi đã duyệt mà gỡ hiệu lực đã áp.
const SKIP = new Set(['REJECTED', 'CANCELED', 'DELETED', 'SKIPPED']);

// Phiếu bị THU HỒI / là BẢN GHI thu hồi (không phải phiếu nghỉ thật):
//  - reverted=true: phiếu gốc đã bị thu hồi (Lark vẫn để status='APPROVED').
//  - reverted_instance_code: chính instance này là bản ghi thu hồi Lark tự tạo
//    (trỏ về phiếu gốc) -> KHÔNG được coi là 1 phiếu nghỉ hợp lệ.
const isRevokedDoc = (d) => !!d && (d.reverted === true || !!d.reverted_instance_code);
// Phiếu còn HIỆU LỰC = đã duyệt, không bị thu hồi, không phải bản ghi thu hồi.
const isActive = (d) => !!d && d.status === 'APPROVED' && !isRevokedDoc(d);

// Có phiếu KHÁC (đang hiệu lực) cũng giữ ngày này không? (vd thu hồi rồi nộp lại
// cùng ngày) -> nếu có thì KHÔNG gỡ ngày đó.
async function stillCovered(emp, date, excludeId) {
  const r = await query(
    `SELECT 1 FROM approvals WHERE source='lark' AND status='APPROVED' AND employee_code=$1
       AND external_id <> $2 AND (detail->'dates' ? $3 OR detail->>'date' = $3) LIMIT 1`,
    [emp, excludeId || '', date]);
  return r.rowCount > 0;
}

// Gỡ hiệu lực 1 phiếu đã áp (khi bị thu hồi). Dùng detail đã lưu lúc duyệt.
// removeCorrection/revertRecordDate ghi attendance qua attendance-service /internal.
async function reverseApproval(type, detail, emp, excludeId) {
  if (!emp || !detail) return;
  if (type === 'remedy') {
    if (detail.date && !(await stillCovered(emp, detail.date, excludeId))) {
      await removeCorrection(emp, detail.date, String(detail.time || '').slice(0, 5));
    }
    return;
  }
  // leave / trip: gỡ mã nghỉ/công tác khỏi bảng công tháng theo các ngày đã áp
  for (const date of (Array.isArray(detail.dates) ? detail.dates : [])) {
    const dd = String(date).slice(0, 10);
    if (await stillCovered(emp, dd, excludeId)) continue;  // phiếu khác còn giữ ngày này
    await revertRecordDate(emp, dd);
  }
}

// Phát hiện phiếu đã duyệt (prev) nay bị thu hồi (cur != APPROVED) -> gỡ + ghi lại
// trạng thái. Trả true nếu đã xử lý xong (caller nên bỏ qua phần áp phiếu).
async function handleTransition(type, ic, d, prev, res) {
  if (!(prev && prev.status === 'APPROVED')) return false;
  if (isActive(d)) return true;                        // vẫn hiệu lực, không làm gì
  await reverseApproval(type, prev.detail, prev.employee_code, ic);
  // ghi trạng thái cuối: thu hồi / bản ghi thu hồi -> 'CANCELED' để lần sau bỏ qua
  await markApproval(ic, type, d.user_id, prev.employee_code, isRevokedDoc(d) ? 'CANCELED' : d.status, { ...(prev.detail || {}), revoked: true });
  res.revoked += 1;
  return true;
}

/**
 * TỰ KÉO phiếu đã duyệt từ Lark về web:
 *  - Quên chấm công -> bù giờ vào/ra (applyCorrection)
 *  - Nghỉ phép       -> ghi P / P/2 / KL vào bảng chấm công
 * Đã xử lý thì lưu vào approvals để lần sau bỏ qua.
 *
 * Microservice: employee tra qua employee-service; ghi nghỉ qua
 * leaveService.applyLeaveDates -> attendance-service /internal/apply-leave. Các
 * thao tác bù/sửa chấm công (remedy) và đọc attendance_daily cho nửa buổi
 * (trip/wfh) gọi attendance-service /internal (xem đầu file).
 */
async function syncApprovals({ days = 100 } = {}) {
  if (!lark.isConfigured()) return { skipped: 'Lark chưa cấu hình' };
  const token = await lark.getToken();
  const since = Date.now() - days * 24 * 3600 * 1000;
  const known = new Map(
    (await query(`SELECT external_id, status, type, employee_code, detail FROM approvals WHERE source='lark'`)).rows
      .map((r) => [r.external_id, r]));
  // Tra employee_code theo lark_user_id (1 lần, thay cho query employees mỗi lượt)
  const larkMap = await larkCodeMap();
  const empOf = (userId) => (userId && larkMap[userId]) || null;
  const res = { remedyApplied: 0, leaveApplied: 0, tripApplied: 0, wfhApplied: 0, revoked: 0, skipped: 0, unmatched: new Set(), errors: [] };

  // ---------- QUÊN CHẤM CÔNG ----------
  for (const ic of await listInstances(REMEDY_CODE, token, since)) {
    const prev = known.get(ic);
    if (prev && SKIP.has(prev.status)) continue;
    try {
      const d = (await lark.request('GET', `/approval/v4/instances/${ic}`, { token })).data;
      if (!d) continue;
      if (await handleTransition('remedy', ic, d, prev, res)) continue;
      if (!isActive(d)) continue; // chưa duyệt hoặc đã thu hồi -> bỏ
      const form = JSON.parse(d.form);
      const w = form.find((x) => x.type === 'remedyGroupV2' || x.custom_id === 'remedy');
      if (!w) continue;
      const v = w.value;
      const date = v.widgetRemedyGroupV2RemedyDate?.text;
      const hhmm = String(v.widgetRemedyGroupV2RemedyTime?.text || '').split(' ')[1]?.slice(0, 5);
      const wt = Number(v.workType ?? w.ext?.workType);
      const emp = empOf(d.user_id);
      if (!date || date < APPROVAL_FROM) { await markApproval(ic, 'remedy', d.user_id, emp, 'SKIPPED', { date }); continue; }
      if (!emp) { res.unmatched.add(d.user_id); continue; }
      const fix = { date };
      if (wt === 1) fix.check_in = hhmm; else fix.check_out = hhmm;
      await applyCorrection(emp, fix); // attendance-service /internal/apply-correction
      await markApproval(ic, 'remedy', d.user_id, emp, 'APPROVED', { date, time: hhmm, workType: wt });
      res.remedyApplied += 1;
    } catch (e) { res.errors.push(`remedy ${ic}: ${e.message}`); }
  }

  // ---------- NGHỈ PHÉP ----------
  for (const ic of await listInstances(LEAVE_CODE, token, since)) {
    const prev = known.get(ic);
    if (prev && SKIP.has(prev.status)) continue;
    try {
      const d = (await lark.request('GET', `/approval/v4/instances/${ic}`, { token })).data;
      if (!d) continue;
      if (await handleTransition('leave', ic, d, prev, res)) continue;
      if (!isActive(d)) continue;
      const form = JSON.parse(d.form);
      const w = form.find((x) => x.type === 'leaveGroupV2');
      if (!w) continue;
      const v = w.value;
      const startDate = vnDate(v.start);
      let endDate = vnEndDate(v.end);
      if (endDate && startDate && endDate < startDate) endDate = startDate;
      const emp = empOf(d.user_id);
      if (!startDate || startDate < APPROVAL_FROM) { await markApproval(ic, 'leave', d.user_id, emp, 'SKIPPED', { startDate }); continue; }
      if (!emp) { res.unmatched.add(d.user_id); continue; }
      const half = parseFloat(v.interval) === 0.5 || String(v.interval).endsWith('.5');
      const unpaid = /kh[ôo]ng l[ưu]?[ơo]ng/i.test(String(v.name || ''));
      const dates = enumerateDates(startDate, endDate);
      if (!dates.length) { await markApproval(ic, 'leave', d.user_id, emp, 'SKIPPED', { startDate, endDate }); continue; }
      let code = unpaid ? 'KL' : 'P';
      if (half && dates.length === 1) code += '/2';
      await leaveService.applyLeaveDates(emp, dates, code);
      await markApproval(ic, 'leave', d.user_id, emp, 'APPROVED',
        { name: v.name, startDate, endDate, interval: v.interval, code, dates });
      res.leaveApplied += 1;
    } catch (e) { res.errors.push(`leave ${ic}: ${e.message}`); }
  }

  // ---------- CÔNG TÁC (business trip) -> mã CT (tính đủ công), nửa buổi CT/2 ----------
  for (const ic of await listInstances(TRIP_CODE, token, since)) {
    const prev = known.get(ic);
    if (prev && SKIP.has(prev.status)) continue;
    try {
      const d = (await lark.request('GET', `/approval/v4/instances/${ic}`, { token })).data;
      if (!d) continue;
      if (await handleTransition('trip', ic, d, prev, res)) continue;
      if (!isActive(d)) continue;
      const form = JSON.parse(d.form);
      const w = form.find((x) => x.type === 'tripGroup' || x.id === 'widgetTripGroup');
      if (!w) continue;
      const emp = empOf(d.user_id);
      const schedule = Array.isArray(w.value?.schedule) ? w.value.schedule : [];
      const items = [];  // {date, half}
      for (const s of schedule) {
        const startDate = vnDate(s.start);
        let endDate = vnEndDate(s.end);
        if (endDate && startDate && endDate < startDate) endDate = startDate;
        const dates = enumerateDates(startDate, endDate);
        const half = parseFloat(s.interval) === 0.5 || String(s.interval).endsWith('.5');
        for (const dt of dates) items.push({ date: dt, half: half && dates.length === 1 });
      }
      if (!items.length || items[0].date < APPROVAL_FROM) { await markApproval(ic, 'trip', d.user_id, emp, 'SKIPPED', {}); continue; }
      if (!emp) { res.unmatched.add(d.user_id); continue; }
      // Công tác tính như ĐI LÀM: cả ngày = X, nửa ngày = X/2 (nửa công tác + nửa làm = X).
      for (const it of items) {
        let code = 'X';
        if (it.half) {
          const status = await attendanceDailyStatus(emp, it.date); // attendance-service /internal/daily-status
          code = (status === 'X' || status === 'X/2') ? 'X' : 'X/2';
        }
        await leaveService.applyLeaveDates(emp, [it.date], code);
      }
      await markApproval(ic, 'trip', d.user_id, emp, 'APPROVED', { dates: items.map((x) => x.date), reason: w.value?.reason });
      res.tripApplied += 1;
    } catch (e) { res.errors.push(`trip ${ic}: ${e.message}`); }
  }

  // ---------- LÀM VIỆC Ở NHÀ (WFH) -> tính như ĐI LÀM: cả ngày X, nửa ngày X/2 ----------
  for (const ic of await listInstances(WFH_CODE, token, since)) {
    const prev = known.get(ic);
    if (prev && SKIP.has(prev.status)) continue;
    try {
      const d = (await lark.request('GET', `/approval/v4/instances/${ic}`, { token })).data;
      if (!d) continue;
      if (await handleTransition('wfh', ic, d, prev, res)) continue;
      if (!isActive(d)) continue;
      const form = JSON.parse(d.form);
      const w = form.find((x) => x.type === 'outGroup' || x.id === 'widgetOutGroup');
      if (!w) continue;
      const emp = empOf(d.user_id);
      const startDate = vnDate(w.value?.start);
      let endDate = vnEndDate(w.value?.end);
      if (endDate && startDate && endDate < startDate) endDate = startDate;
      const dates = enumerateDates(startDate, endDate);
      const half = parseFloat(w.value?.interval) === 0.5 || String(w.value?.interval).endsWith('.5');
      if (!dates.length || dates[0] < APPROVAL_FROM) { await markApproval(ic, 'wfh', d.user_id, emp, 'SKIPPED', {}); continue; }
      if (!emp) { res.unmatched.add(d.user_id); continue; }
      for (const dt of dates) {
        let code = 'X';
        if (half && dates.length === 1) {
          const status = await attendanceDailyStatus(emp, dt); // attendance-service /internal/daily-status
          code = (status === 'X' || status === 'X/2') ? 'X' : 'X/2';
        }
        await leaveService.applyLeaveDates(emp, [dt], code);
      }
      await markApproval(ic, 'wfh', d.user_id, emp, 'APPROVED', { dates, reason: w.value?.reason });
      res.wfhApplied += 1;
    } catch (e) { res.errors.push(`wfh ${ic}: ${e.message}`); }
  }

  res.unmatched = [...res.unmatched];
  return res;
}

async function list({ status, limit = 500 }) {
  const params = [];
  const where = [`a.status <> 'SKIPPED'`]; // SKIPPED chỉ là đánh dấu nội bộ (trước mốc xử lý)
  if (status) { params.push(status); where.push(`a.status = $${params.length}`); }
  params.push(Number(limit));
  const { rows } = await query(
    `SELECT a.*
     FROM approvals a
     WHERE ${where.join(' AND ')}
     ORDER BY a.updated_at DESC LIMIT $${params.length}`,
    params
  );
  // full_name + avatar_url lấy từ employee-service (thay cho LEFT JOIN employees)
  const emps = await http.get('employee', '/internal/employees');
  const byCode = {};
  for (const e of emps || []) byCode[e.employee_code] = e;
  return rows.map((a) => ({
    ...a,
    full_name: byCode[a.employee_code]?.full_name ?? null,
    avatar_url: byCode[a.employee_code]?.avatar_url ?? null,
  }));
}

/**
 * Nhận yêu cầu phê duyệt từ Lark (webhook).
 * Payload: { external_id, type, title, requester, employee_code, status,
 *            link_url, detail, leave_dates: ['YYYY-MM-DD'...] }
 * Nếu là nghỉ phép đã APPROVED và có leave_dates -> tự ghi P vào bảng chấm công.
 */
async function upsertFromWebhook(p) {
  if (!p || !p.external_id) {
    const err = new Error('Thiếu external_id');
    err.status = 400;
    throw err;
  }
  const status = String(p.status || 'PENDING').toUpperCase();

  // Nếu phiếu chỉ gửi lark_user_id -> tự tra ra mã nhân viên (qua employee-service)
  let employeeCode = p.employee_code || null;
  if (!employeeCode && p.lark_user_id) {
    employeeCode = await empByLark(p.lark_user_id);
  }
  p = { ...p, employee_code: employeeCode };

  const { rows } = await query(
    `INSERT INTO approvals
       (source, external_id, type, title, requester, employee_code, status, detail, link_url, updated_at)
     VALUES ('lark', $1, $2, $3, $4, $5, $6, $7::jsonb, $8, now())
     ON CONFLICT (external_id) DO UPDATE SET
       type = COALESCE(EXCLUDED.type, approvals.type),
       title = COALESCE(EXCLUDED.title, approvals.title),
       requester = COALESCE(EXCLUDED.requester, approvals.requester),
       employee_code = COALESCE(EXCLUDED.employee_code, approvals.employee_code),
       status = EXCLUDED.status,
       detail = approvals.detail || EXCLUDED.detail,
       link_url = COALESCE(EXCLUDED.link_url, approvals.link_url),
       updated_at = now()
     RETURNING *`,
    [p.external_id, p.type || null, p.title || null, p.requester || null,
      p.employee_code || null, status, JSON.stringify(p.detail || {}),
      p.link_url || null]
  );
  const approval = rows[0];

  // Đơn nghỉ phép được duyệt -> ghi chấm công P tự động (qua attendance-service)
  let leaveApplied = null;
  if (status === 'APPROVED' && approval.employee_code && Array.isArray(p.leave_dates) && p.leave_dates.length) {
    leaveApplied = await leaveService.applyLeaveDates(
      approval.employee_code,
      p.leave_dates,
      p.leave_code || 'P'
    );
  }

  // Phiếu QUÊN/BỔ SUNG CHẤM CÔNG được duyệt -> tự bù giờ vào/ra.
  // p.corrections = [{ date, check_in?, check_out?, status? }, ...]
  // (hoặc gửi 1 phiếu: p.correction = { date, check_in, check_out })
  // bù/sửa chấm công (applyCorrection) ghi qua attendance-service /internal/apply-correction.
  let corrections = null;
  if (status === 'APPROVED' && approval.employee_code) {
    const fixes = Array.isArray(p.corrections) ? p.corrections
      : (p.correction ? [p.correction] : []);
    if (fixes.length) {
      corrections = [];
      for (const f of fixes) {
        corrections.push(await applyCorrection(approval.employee_code, f));
      }
    }
  }
  return { approval, leaveApplied, corrections };
}

module.exports = { list, upsertFromWebhook, syncApprovals };
