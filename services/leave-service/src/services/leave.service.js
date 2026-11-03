const ExcelJS = require('exceljs');
const { query } = require('../lib/db');
const http = require('../lib/http');

function cellText(cell) {
  let v = cell && cell.value;
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.result !== undefined && v.result !== null) return String(v.result);
    if (v.text !== undefined) return String(v.text);
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
    return '';
  }
  return String(v);
}

/**
 * Quỹ phép năm: entitled (phép năm) + adjusted (điều chỉnh tay) − used (tự tính
 * từ bảng chấm công: P = 1 ngày, P/2 = 0.5 ngày) = còn lại.
 *
 * Microservice: `used` lấy từ attendance-service (/internal/leave-usage), danh sách
 * nhân viên lấy từ employee-service (/internal/employees), leave_balances là bảng
 * của service này. Gộp trong JS để GIỮ NGUYÊN shape JSON cho frontend React.
 */
async function list(year) {
  const [usage, emps, balRows] = await Promise.all([
    http.get('attendance', '/internal/leave-usage', { query: { year } }),
    http.get('employee', '/internal/employees', { query: { status: 'active' } }),
    query(
      `SELECT employee_code, entitled, adjusted, note FROM leave_balances WHERE year = $1`,
      [year]
    ).then((r) => r.rows),
  ]);

  const usedByCode = Object.fromEntries((usage || []).map((u) => [u.employee_code, Number(u.used_days) || 0]));
  const balByCode = Object.fromEntries((balRows || []).map((b) => [b.employee_code, b]));

  const rows = (emps || []).map((e) => {
    const lb = balByCode[e.employee_code] || {};
    const entitled = lb.entitled != null ? Number(lb.entitled) : 12;
    const adjusted = lb.adjusted != null ? Number(lb.adjusted) : 0;
    const used = usedByCode[e.employee_code] || 0;
    return {
      employee_code: e.employee_code,
      full_name: e.full_name,
      department: e.department,
      company: e.company,
      employee_type: e.employee_type,
      avatar_url: e.avatar_url,
      join_date: e.join_date,
      entitled,
      adjusted,
      note: lb.note != null ? lb.note : null,
      used,
      remaining: entitled + adjusted - used,
    };
  });
  rows.sort((a, b) => String(a.employee_code).localeCompare(String(b.employee_code)));
  return rows;
}

async function save(year, items) {
  let saved = 0;
  for (const i of items || []) {
    if (!i.employee_code) continue;
    await query(
      `INSERT INTO leave_balances (employee_code, year, entitled, adjusted, note, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (employee_code, year) DO UPDATE SET
         entitled = EXCLUDED.entitled,
         adjusted = EXCLUDED.adjusted,
         note = EXCLUDED.note,
         updated_at = now()`,
      [i.employee_code, year, i.entitled ?? 12, i.adjusted ?? 0, i.note || null]
    );
    saved += 1;
  }
  return { saved };
}

// Ghi phép (P) vào bảng chấm công cho danh sách ngày — dùng cho webhook Lark.
// Microservice: bảng attendance thuộc attendance-service nên gọi HTTP nội bộ
// (logic ghép nửa buổi + đọc attendance_daily nay nằm ở attendance-service).
async function applyLeaveDates(employee_code, dates, code = 'P') {
  return http.post('attendance', '/internal/apply-leave', { employee_code, dates, code });
}

/**
 * Tích luỹ phép năm: nhân viên CHÍNH THỨC được +1 ngày/tháng (tối đa 12/năm).
 * Tính theo số tháng kể từ đầu năm (hoặc từ tháng vào chính thức) đến tháng hiện tại.
 * Đặt entitled = số đã tích luỹ (giữ nguyên "adjusted" là điều chỉnh tay).
 * Idempotent: chạy lại cho ra cùng kết quả (an toàn để cron chạy hàng tháng).
 *
 * Microservice: danh sách nhân viên lấy từ employee-service, tính accrued trong JS.
 */
async function accrueLeave({ year, perMonth = 1, maxPerYear = 12 } = {}) {
  const now = new Date();
  const Y = year || now.getFullYear();
  const curIdx = (Y === now.getFullYear()) ? now.getMonth() : 11; // 0-11; năm cũ = đủ 12 tháng
  const emps = await http.get('employee', '/internal/employees', { query: { status: 'active' } });

  let staff = 0;
  for (const e of emps || []) {
    let accrued = 0;
    if (e.employee_type === 'staff') {
      // tháng bắt đầu tính trong năm
      let startIdx = 0;
      let future = false;
      const start = e.contract_start_date || e.join_date;
      if (start) {
        const d = new Date(start);
        if (d.getFullYear() > Y) future = true;        // HĐ bắt đầu năm sau -> chưa có phép
        else if (d.getFullYear() === Y) startIdx = d.getMonth();
      }
      accrued = future ? 0 : Math.min(maxPerYear, Math.max(0, (curIdx - startIdx + 1) * perMonth));
      staff += 1;
    }
    await query(
      `INSERT INTO leave_balances (employee_code, year, entitled, adjusted, updated_at)
       VALUES ($1,$2,$3,0, now())
       ON CONFLICT (employee_code, year) DO UPDATE SET entitled = $3, updated_at = now()`,
      [e.employee_code, Y, accrued]);
  }
  return { year: Y, staff, total: (emps || []).length };
}

/**
 * Import quỹ phép "còn lại" từ file export Lark (cột User ID + "Nghỉ phép năm").
 * Căn sao cho SỐ CÒN LẠI trên web = số của Lark tại thời điểm import:
 *   remaining = entitled + adjusted − used  ⇒  adjusted = larkRemaining + used − entitled
 * Từ đó web tự cộng (tích luỹ tháng) / trừ (phiếu nghỉ) tiếp.
 *
 * Microservice: `used` lấy từ attendance-service, danh sách NV (kèm lark_user_id)
 * lấy từ employee-service, entitled lấy từ leave_balances của service này.
 */
async function importBalance(buffer, { year } = {}) {
  const Y = year || new Date().getFullYear();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('File không có dữ liệu');

  // tìm cột User ID + cột số dư phép ở dòng tiêu đề
  let uidCol = null, balCol = null;
  const hr = ws.getRow(1);
  for (let c = 1; c <= ws.columnCount; c++) {
    const t = cellText(hr.getCell(c)).toLowerCase();
    if (t.includes('user id') || t === 'userid') uidCol = c;
    if (t.includes('phép') || t.includes('leave') || t.includes('balance')) balCol = c;
  }
  if (!uidCol || !balCol) throw new Error('Không tìm thấy cột "User ID" hoặc cột số phép trong file');

  // entitled + used hiện tại của từng NV (map theo lark_user_id)
  const [emps, usage, balRows] = await Promise.all([
    http.get('employee', '/internal/employees'),
    http.get('attendance', '/internal/leave-usage', { query: { year: Y } }),
    query(
      `SELECT employee_code, COALESCE(entitled,0) AS entitled FROM leave_balances WHERE year = $1`,
      [Y]
    ).then((r) => r.rows),
  ]);
  const usedByCode = Object.fromEntries((usage || []).map((u) => [u.employee_code, Number(u.used_days) || 0]));
  const entitledByCode = Object.fromEntries((balRows || []).map((b) => [b.employee_code, Number(b.entitled) || 0]));
  const byUid = {};
  for (const e of emps || []) {
    if (!e.lark_user_id) continue;
    byUid[e.lark_user_id] = {
      employee_code: e.employee_code,
      lark_user_id: e.lark_user_id,
      entitled: entitledByCode[e.employee_code] || 0,
      used: usedByCode[e.employee_code] || 0,
    };
  }

  let imported = 0;
  const unmatched = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const uid = cellText(ws.getRow(r).getCell(uidCol)).trim();
    if (!uid) continue;
    const raw = cellText(ws.getRow(r).getCell(balCol)).trim();
    const bal = parseFloat(raw);
    if (!Number.isFinite(bal)) continue;             // "-" hoặc rỗng -> bỏ qua
    const e = byUid[uid];
    if (!e) { unmatched.push(uid); continue; }
    const adjusted = Math.round((bal + Number(e.used) - Number(e.entitled)) * 100) / 100;
    await query(
      `INSERT INTO leave_balances (employee_code, year, entitled, adjusted, note, updated_at)
       VALUES ($1,$2,$3,$4,$5, now())
       ON CONFLICT (employee_code, year) DO UPDATE SET adjusted=$4, note=$5, updated_at=now()`,
      [e.employee_code, Y, e.entitled, adjusted, `Căn số dư Lark ${new Date().toISOString().slice(0, 10)}`]);
    imported += 1;
  }
  return { imported, unmatched: [...new Set(unmatched)], year: Y };
}

module.exports = { list, save, applyLeaveDates, accrueLeave, importBalance };
