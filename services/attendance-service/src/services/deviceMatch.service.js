const device = require('./zkdevice.service');
const http = require('../lib/http');

// Bỏ dấu tiếng Việt + chuẩn hoá để so khớp tên gần giống
function normalize(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Danh sách người QUẸT MÁY (badge thật từ getlog) + gợi ý ghép với nhân viên web.
// LƯU Ý: getuserlist.id là số thứ tự, KHÔNG phải badge; badge thật nằm ở
// getlog.enrollid. Vì vậy ta dựng danh sách từ log quẹt gần đây.
// employees nằm ở employee-service -> lấy qua HTTP nội bộ.
async function matchTable() {
  // Lấy log ~75 ngày gần nhất để biết ai đang quẹt máy + badge thật
  const since = new Date(Date.now() - 75 * 24 * 60 * 60 * 1000);
  const [logs, allEmp] = await Promise.all([
    device.getLogs({ since }),
    http.get('employee', '/internal/employees'),
  ]);

  const employees = (allEmp || []).map((e) => ({
    employee_code: e.employee_code, full_name: e.full_name, department: e.department, enroll_id: e.enroll_id,
  }));
  const takenEnroll = new Map(
    employees.filter((e) => e.enroll_id != null).map((e) => [String(e.enroll_id), e.employee_code])
  );

  // badge thật -> { name, count, last }
  const byBadge = new Map();
  for (const l of logs) {
    const b = String(l.enrollid);
    if (b === '0' || !l.enrollid) continue;
    const cur = byBadge.get(b) || { name: l.name || '', count: 0, last: l.time };
    cur.count += 1;
    if (l.name && !cur.name) cur.name = l.name;
    if (l.time > cur.last) cur.last = l.time;
    byBadge.set(b, cur);
  }

  // Gợi ý: so khớp tên không dấu. Chỉ gợi ý khi khớp đủ mạnh và DUY NHẤT.
  const empNorm = employees
    .filter((e) => e.enroll_id == null)
    .map((e) => ({ ...e, norm: normalize(e.full_name) }));

  const suggestFor = (machineName) => {
    const un = normalize(machineName);
    if (un.length < 3) return null;
    let hits = empNorm.filter((e) => e.norm === un);
    if (!hits.length && un.length >= 5) hits = empNorm.filter((e) => e.norm.includes(un));
    if (!hits.length && un.length >= 6) hits = empNorm.filter((e) => e.norm.length >= 5 && un.includes(e.norm));
    return hits.length === 1 ? { employee_code: hits[0].employee_code, full_name: hits[0].full_name } : null;
  };

  const rows = [...byBadge.entries()]
    .map(([badge, info]) => {
      const already = takenEnroll.get(badge);
      return {
        enroll_id: badge,
        machine_name: info.name,
        punch_count: info.count,
        last_seen: info.last,
        matched_code: already || null,
        suggestion: already ? null : suggestFor(info.name),
      };
    })
    .sort((a, b) => (a.matched_code ? 1 : 0) - (b.matched_code ? 1 : 0) || b.punch_count - a.punch_count);

  return {
    machine_count: byBadge.size,
    web_count: employees.length,
    mapped: employees.filter((e) => e.enroll_id != null).length,
    rows,
  };
}

// Lưu ghép enroll_id -> employee_code (mảng {enroll_id, employee_code})
// enroll_id là CỘT của bảng employees (employee-service sở hữu). Việc ghi do
// employee-service thực hiện qua PATCH /internal/employees/:code (gồm cả đảm bảo
// enroll_id không trùng người khác: mã máy đang thuộc NV khác sẽ được gỡ trước).
// enroll_id = null nghĩa là GỠ ghép.
async function saveMatches(pairs) {
  let saved = 0;
  for (const p of pairs || []) {
    if (p.employee_code == null) continue;
    const enroll_id = (p.enroll_id === '' || p.enroll_id == null) ? null : Number(p.enroll_id);
    await http.call('employee', `/internal/employees/${encodeURIComponent(p.employee_code)}`,
      { method: 'PATCH', body: { enroll_id } });
    saved += 1;
  }
  return { saved };
}

module.exports = { matchTable, saveMatches };
