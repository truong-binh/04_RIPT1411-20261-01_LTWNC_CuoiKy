/**
 * Đồng bộ chấm công từ máy ZK -> web HCNS.
 * Quy tắc công ty Demo:
 *  - Ca chuẩn: vào 08:00, ra 17:00 = 540 phút.
 *  - Chấm vào hợp lệ 08:00–08:30; sau 08:30 là muộn (cần phiếu Lark).
 *  - Chấm ra tính từ 17:00 trở đi.
 *  - Công = (giờ ra − giờ vào) so với 540: ≥0 đủ công + phút thừa; <0 công thiếu.
 *
 * MICROSERVICE: employees/departments/employee_contracts KHÔNG nằm ở DB này. Lấy
 * employees + departments qua employee-service (/internal/*) và xử lý bằng JS.
 * employee_contracts CHƯA có endpoint nội bộ -> xem các ghi chú "TODO cross-service".
 */
const { query } = require('../lib/db');
const http = require('../lib/http');
const device = require('./zkdevice.service');
const lark = require('./lark.service');
const settings = require('./settings.service');
const credit = require('./attendanceCredit');

// Cấu hình thời gian chấm công MẶC ĐỊNH (HCNS chỉnh được ở trang Cài đặt).
// Quy tắc thừa/thiếu tính theo ĐỦ THỜI LƯỢNG:
//  - Công chuẩn = giờ ra chuẩn − giờ bắt đầu (vd cả ngày 08:00→17:00 = 9h = 540').
//  - thừa/thiếu = (thời gian làm thực) − công chuẩn. Vd vào 08:34 thì đủ khi ở tới 17:34.
//  - Đến sớm hơn "giờ bắt đầu" KHÔNG được cộng (kẹp về giờ bắt đầu).
//  - Thừa chặn tối đa = out_ot_cap − out_std (vd 30 phút).
const DEFAULT_CONFIG = {
  in_earliest: '08:00',    // giờ bắt đầu ca sáng/cả ngày (đến sớm hơn không cộng)
  in_grace: '08:30',       // cờ "Muộn" nếu vào sau mốc này
  aft_checkin_from: '11:00',// VÀO sau mốc này = tính ca chiều (nửa công chiều)
  lunch_start: '12:00',    // nghỉ trưa (trừ khỏi thời gian làm)
  lunch_end: '13:00',
  half_day_cutoff: '15:00',// vào sáng: về TRƯỚC mốc này = nửa ca sáng (thừa ko chặn); về SAU = cả ngày (thiếu)
  aft_start: '13:00',      // giờ bắt đầu ca chiều
  aft_in_grace: '13:30',   // cờ muộn ca chiều (chấm vào 13:00–13:30 linh hoạt)
  morning_end: '12:00',    // giờ ra chuẩn của nửa ca sáng
  out_std: '17:00',        // giờ ra chuẩn (cả ngày & nửa chiều)
  out_ot_cap: '17:30',     // thừa tính tối đa tới đây
  sat_in_grace: '08:30',   // thứ 7
  sat_out_std: '12:00',
  sat_out_ot_cap: '12:30',
  min_session: 120,        // (phút) cách nhau tối thiểu giữa vào/ra để coi là giờ ra thật
};
const NOON_MIN = 12 * 60;
const hm2min = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
const toMin = (d) => d.getHours() * 60 + d.getMinutes();
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00`;
const hm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
// Phần trùng (phút) giữa [a,b] và giờ nghỉ trưa [ls,le]
const lunchCut = (a, b, ls, le) => Math.max(0, Math.min(b, le) - Math.max(a, ls));

function shiftsFromConfig(cfg) {
  const C = { ...DEFAULT_CONFIG, ...(cfg || {}) };
  const ls = hm2min(C.lunch_start), le = hm2min(C.lunch_end);
  // công chuẩn = (giờ ra chuẩn − giờ bắt đầu) − phần nghỉ trưa trong khoảng đó
  // capOt = có chặn thừa tối đa không. Nửa ca sáng KHÔNG chặn (ở lại tới gần 15h
  // vẫn tính hết thừa); cả ngày / nửa chiều / thứ 7 chặn ở mốc otCap.
  const mk = (startMin, endMin, otCap, graceMin, status, label, capOt = true) =>
    ({ startMin, endMin, otCap, graceMin, status, label, capOt, standard: (endMin - startMin) - lunchCut(startMin, endMin, ls, le) });
  const earliest = hm2min(C.in_earliest);
  return {
    FULL: mk(earliest, hm2min(C.out_std), hm2min(C.out_ot_cap), hm2min(C.in_grace), 'X', 'cả ngày'),
    MORN: mk(earliest, hm2min(C.morning_end), hm2min(C.sat_out_ot_cap), hm2min(C.in_grace), 'X/2', 'nửa ca sáng', false),
    AFT: mk(hm2min(C.aft_start), hm2min(C.out_std), hm2min(C.out_ot_cap), hm2min(C.aft_in_grace), 'X/2', 'nửa ca chiều'),
    SAT: mk(earliest, hm2min(C.sat_out_std), hm2min(C.sat_out_ot_cap), hm2min(C.sat_in_grace), 'X/2', 'sáng thứ 7'),
    lunchStart: ls, lunchEnd: le,
    aftCheckinFrom: hm2min(C.aft_checkin_from),
    halfCutoff: hm2min(C.half_day_cutoff),
    minSession: Number(C.min_session) || 120,
  };
}

// Tính kết quả 1 ngày từ danh sách lượt chấm (mảng Date) + ngày (biết thứ) + cấu hình thời gian.
function computeDay(times, dateStr, cfg) {
  if (!times.length) return null;
  const S = shiftsFromConfig(cfg);
  // Gộp các lượt quẹt TRÙNG PHÚT để tránh double-tap làm lệch
  const mins = [...new Set(times.map(toMin))].sort((a, b) => a - b);
  const inMin = mins[0];
  const outMin = mins[mins.length - 1];

  // Có giờ ra khi có >=2 lượt cách nhau đủ xa (lượt cuối = giờ ra, kể cả về sớm)
  const hasOut = (outMin - inMin) >= S.minSession;

  // Chọn ca theo giờ VÀO + giờ RA (mốc nửa/cả-ngày = half_day_cutoff, mặc định 14h):
  //  - Vào buổi chiều (>= trưa)             → nửa ca chiều X/2 (về muộn vẫn X/2)
  //  - Vào sáng, về TRƯỚC 14h               → nửa ca sáng   X/2
  //  - Vào sáng, về TỪ 14h trở đi           → cả ngày X (về trước 17h thì X kèm thiếu giờ)
  //  - Thứ 7 vào sáng                       → ca sáng thứ 7 X/2
  //  Vd: 8h→12h30 = X/2 sáng · 8h→13h30 = X/2 sáng · 8h→14h/15h = X + thiếu · 8h→17h = X · 13h30→17h30 = X/2 chiều.
  const dow = dateStr ? new Date(`${dateStr}T00:00:00`).getDay() : 1;
  let shift;
  if (inMin >= S.aftCheckinFrom) shift = S.AFT;              // vào sau ~11h = ca chiều
  else if (dow === 6) shift = S.SAT;
  else if (hasOut && outMin < S.halfCutoff) shift = S.MORN;  // vào sáng, về trước 14h = nửa sáng
  else shift = S.FULL;
  const late = inMin > shift.graceMin;

  let worked = null, diff = null, note = null;
  // Thiếu 1 lượt (vào hoặc ra) → mã 'T' (thiếu), KHÔNG tính công cho tới khi
  // có đủ 2 lượt hoặc phiếu quên chấm công được duyệt bổ sung.
  // RIÊNG thứ 7: ai không quẹt vẫn được tự điền X/2 (làm online sáng), nên có mặt
  // dù chỉ 1 lượt cũng tính nửa công sáng thứ 7, không bắt làm phiếu.
  let status = hasOut ? shift.status : (dow === 6 ? S.SAT.status : 'T');
  if (hasOut) {
    worked = outMin - inMin;                            // thời gian có mặt thực tế (để hiển thị)
    // Tính công theo THỜI LƯỢNG LÀM = có mặt − nghỉ trưa. Đến sớm hơn giờ bắt đầu không cộng.
    const effIn = Math.max(inMin, shift.startMin);
    // Giờ ra tính công bị CHẶN ở mốc thừa tối đa (vd 17:30): phần làm sau mốc này
    // KHÔNG được tính, kể cả để bù cho giờ vào muộn. Ca nửa sáng không chặn (capOt=false).
    const effOut = shift.capOt ? Math.min(outMin, shift.otCap) : outMin;
    const effWorked = Math.max(0, (effOut - effIn) - lunchCut(effIn, effOut, S.lunchStart, S.lunchEnd));
    diff = effWorked - shift.standard;                  // dư/thiếu so với công chuẩn (giờ ra đã chặn)
    if (diff > 0) note = `Ca ${shift.label} — thừa ${diff} phút`;
    else if (diff < 0) note = `Ca ${shift.label} — thiếu ${-diff} phút`;
    else note = `Ca ${shift.label} — đủ công`;
    if (late) note += ' · vào muộn';
  } else if (dow === 6) {
    note = 'Có mặt sáng thứ 7 (1 lượt) — tính nửa công X/2';
  } else {
    note = `Thiếu lượt chấm (${inMin < NOON_MIN ? 'quên quẹt RA' : 'quên quẹt VÀO'}) — cần phiếu quên chấm công`;
  }

  return {
    check_in: hhmm(inMin),
    check_out: hasOut ? hhmm(outMin) : null,
    worked_minutes: worked,
    diff_minutes: diff,
    late,
    status,
    note,
    punches: times.map((d) => d.toTimeString().slice(0, 8)),
  };
}

// Gom log theo (enrollid, ngày)
function groupLogs(logs) {
  const map = new Map();
  for (const l of logs) {
    const dt = new Date(l.time);
    if (Number.isNaN(dt.getTime())) continue;
    const date = l.time.slice(0, 10);
    const key = `${l.enrollid}|${date}`;
    if (!map.has(key)) map.set(key, { enrollid: l.enrollid, date, times: [] });
    map.get(key).times.push(dt);
  }
  return [...map.values()];
}

// Đồng bộ: kéo log mới từ máy, tính công, ghi vào attendance_daily + attendance_records(days)
async function sync({ fromMonth, full = false } = {}) {
  const sn = (await device.ping()).sn || 'ZK';
  const cfg = await settings.getAttendanceConfig();

  // Làm mới map từ bảng Bitable công ty (người mới đăng ký máy + thêm vào bảng
  // sẽ tự được gắn enroll_id + lark_user_id ở lần đồng bộ này)
  if (lark.isConfigured()) {
    try { await lark.resolveUserIds(); } catch { /* bỏ qua nếu Lark lỗi tạm */ }
  }

  const state = await query('SELECT * FROM device_sync_state WHERE device_sn = $1', [sn]);
  const last = state.rows[0]?.last_log_time ? new Date(state.rows[0].last_log_time) : null;

  // Mốc: lần đầu lấy từ đầu tháng chỉ định; lần sau lấy từ last_log_time.
  // full=true: bỏ qua last_log_time, kéo lại TOÀN BỘ từ đầu tháng để tính lại
  // (dùng khi cần phục hồi dữ liệu — một lần kéo đủ lượt cả ngày nên không lệch).
  let since = full ? null : last;
  if (!since && fromMonth) since = new Date(`${fromMonth}-01T00:00:00`);

  const curMonth = fromMonth || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const logs = await device.getLogs({ since });
  if (!logs.length) {
    await query(
      `INSERT INTO device_sync_state (device_sn, last_synced_at) VALUES ($1, now())
       ON CONFLICT (device_sn) DO UPDATE SET last_synced_at = now()`, [sn]);
    // Vẫn tự điền nửa công thứ 7 (online) + nghỉ lễ dù máy không có log mới
    let saturday = null;
    try { saturday = await autoFillSaturdays(curMonth); } catch (e) { saturday = { error: e.message }; }
    try { await autoFillHolidays(curMonth); } catch { /* bỏ qua */ }
    try { await fillExemptRecent(curMonth); } catch { /* bỏ qua */ }
    return { newLogs: 0, days: 0, saturday };
  }

  // employees + departments từ employee-service (thay cho JOIN cục bộ).
  const [allEmp, departments] = await Promise.all([
    http.get('employee', '/internal/employees'),
    http.get('employee', '/internal/departments'),
  ]);
  const activeEmp = (allEmp || []).filter((e) => e.status === 'active');
  // Map enrollid -> employee_code (chỉ nhân viên ĐANG làm việc — người đã nghỉ
  // không cần chấm công nữa, lượt quẹt của họ sẽ bị bỏ qua)
  const byEnroll = Object.fromEntries(
    activeEmp.filter((e) => e.enroll_id != null).map((e) => [String(e.enroll_id), e.employee_code]));
  // Phòng ban tính công theo INPUT (Kho/CSKH) CÓ tính công Chủ nhật; phòng thường thì CN = 0 công.
  // Miễn chấm công: vẫn LƯU giờ quẹt, nhưng công luôn đủ (không muộn, không thừa/thiếu)
  const exemptCodes = new Set(activeEmp.filter((e) => e.auto_attendance === true).map((e) => e.employee_code));
  const inputDeptNames = new Set((departments || []).filter((d) => d.attendance_input).map((d) => d.name));
  const inputCodes = new Set((allEmp || []).filter((e) => inputDeptNames.has(e.department)).map((e) => e.employee_code));

  const groups = groupLogs(logs);
  let daysWritten = 0;
  const unmatched = new Set();
  const failures = [];  // ngày lỗi: ghi log + giữ mốc để tự thử lại, KHÔNG làm hỏng cả mẻ

  for (const g of groups) {
   try {
    const code = byEnroll[String(g.enrollid)];
    if (!code) { unmatched.add(g.enrollid); continue; }

    // GỘP với các lượt chấm đã lưu trước đó của cùng ngày. Đồng bộ TĂNG DẦN chỉ
    // lấy log MỚI (vd lượt ra buổi chiều); nếu tính lại chỉ từ lượt mới sẽ hiểu
    // nhầm 17h là "giờ vào" và ghi đè mất lượt vào buổi sáng. Gộp để đủ cả ngày.
    // KHI full=true: đã kéo đủ lượt cả ngày từ máy nên KHÔNG gộp (gộp sẽ giữ lại
    // lượt rác cũ, vd punch của người khác do từng gán nhầm badge).
    let allTimes = g.times;
    const prev = full ? { rowCount: 0 } : await query(
      `SELECT punches, source FROM attendance_daily WHERE employee_code=$1 AND work_date=$2`,
      [code, g.date]);
    if (prev.rowCount && prev.rows[0].source === 'device' && Array.isArray(prev.rows[0].punches)) {
      const seen = new Set(allTimes.map((d) => d.toTimeString().slice(0, 8)));
      for (const p of prev.rows[0].punches) {
        if (seen.has(p)) continue;
        const dt = new Date(`${g.date}T${p}`);
        if (!Number.isNaN(dt.getTime())) { allTimes = allTimes.concat(dt); seen.add(p); }
      }
    }
    const res = computeDay(allTimes, g.date, cfg);
    if (!res) continue;
    if (exemptCodes.has(code)) {
      res.status = new Date(`${g.date}T00:00:00`).getDay() === 6 ? 'X/2' : 'X';
      res.diff_minutes = 0;
      res.late = false;
      res.note = 'Miễn chấm công — đủ công (giờ quẹt chỉ lưu tham khảo)';
    }

    await query(
      `INSERT INTO attendance_daily
         (employee_code, work_date, check_in, check_out, worked_minutes, diff_minutes, late, status, source, note, punches, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'device',$9,$10::jsonb, now())
       ON CONFLICT (employee_code, work_date) DO UPDATE SET
         check_in = EXCLUDED.check_in, check_out = EXCLUDED.check_out,
         worked_minutes = EXCLUDED.worked_minutes, diff_minutes = EXCLUDED.diff_minutes,
         late = EXCLUDED.late, status = EXCLUDED.status, note = EXCLUDED.note,
         punches = EXCLUDED.punches, updated_at = now()
       WHERE attendance_daily.source = 'device'`,
      [code, g.date, res.check_in, res.check_out, res.worked_minutes, res.diff_minutes,
        res.late, res.status, res.note, JSON.stringify(res.punches)]
    );

    // Ghi vào bảng chấm công tháng (nguồn cho bảng lương). Quy tắc:
    //  - Ngày đang có PHÉP / CÔNG TÁC / KHÔNG LƯƠNG (mã phiếu) -> KHÔNG để máy ghi đè.
    //    Nếu phiếu là NỬA buổi và máy thấy có đi làm nửa kia -> GHÉP 'P/2+X/2' (đủ 1 công).
    //  - Ngày thường -> theo đúng status đang lưu ở attendance_daily (device/sửa tay/thứ 7).
    const month = g.date.slice(0, 7);
    const curVal = (await query(
      `SELECT days->>$2 AS v FROM attendance_records WHERE employee_code=$1 AND month=$3`,
      [code, g.date, month])).rows[0]?.v || null;
    const dailyStatus = (await query(
      `SELECT status FROM attendance_daily WHERE employee_code=$1 AND work_date=$2`,
      [code, g.date])).rows[0]?.status || res.status;
    let finalVal = dailyStatus;
    if (curVal && credit.isProtectedCode(curVal)) {
      finalVal = (credit.isHalfOnly(curVal) && (res.status === 'X' || res.status === 'X/2'))
        ? credit.combineHalf(curVal, 'X/2') : curVal;
    }
    // CHỦ NHẬT: phòng THƯỜNG = 0 công (không ghi mã); phòng INPUT (Kho/CSKH) VẪN
    // tính công CN (họ làm Chủ nhật) nên vẫn ghi.
    const isSunday = new Date(`${g.date}T00:00:00`).getDay() === 0;
    if (!isSunday || inputCodes.has(code)) {
      await query(
        `INSERT INTO attendance_records (employee_code, month, days)
         VALUES ($1, $2, jsonb_build_object($3::text, $4::text))
         ON CONFLICT (employee_code, month)
         DO UPDATE SET days = attendance_records.days || EXCLUDED.days`,
        [code, month, g.date, finalVal]
      );
    }
    daysWritten += 1;
   } catch (err) {
     failures.push({ enrollid: g.enrollid, date: g.date, times: g.times, msg: err.message });
     console.error(`sync: lỗi ngày ${g.date} enroll ${g.enrollid}: ${err.message}`);
   }
  }

  // Cập nhật mốc đồng bộ. Nếu có ngày lỗi: KHÔNG đẩy mốc vượt qua log của ngày lỗi,
  // để lần đồng bộ sau tự kéo & xử lý lại (mọi query đều là upsert nên chạy lại an
  // toàn). Nhờ vậy không ngày nào bị mất giờ ra âm thầm, 1 ngày lỗi không chặn cả mẻ.
  const newestAll = logs.reduce((m, l) => (new Date(l.time) > m ? new Date(l.time) : m), since || new Date(0));
  let newest = newestAll;
  if (failures.length) {
    const earliestFail = failures.reduce((m, f) => {
      const t = (f.times || []).reduce((a, d) => (d < a ? d : a), f.times?.[0] || newestAll);
      return (t && t < m) ? t : m;
    }, newestAll);
    newest = new Date(earliestFail.getTime() - 1000);
  }
  await query(
    `INSERT INTO device_sync_state (device_sn, last_log_time, last_synced_at, total_synced)
     VALUES ($1, $2, now(), $3)
     ON CONFLICT (device_sn) DO UPDATE SET
       last_log_time = EXCLUDED.last_log_time, last_synced_at = now(),
       total_synced = device_sync_state.total_synced + $3`,
    [sn, newest.toISOString(), daysWritten]
  );

  // Tự động điền nửa công thứ 7 (làm online) + nghỉ lễ có lương (NL)
  const fillMonth = fromMonth || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  let saturdayFill = null;
  try { saturdayFill = await autoFillSaturdays(fillMonth); } catch (e) { saturdayFill = { error: e.message }; }
  try { await autoFillHolidays(fillMonth); } catch { /* bỏ qua */ }
  try { await fillExemptRecent(fillMonth); } catch { /* bỏ qua */ }

  // KHÔNG đẩy Lark ở đây nữa: việc đẩy chuyển sang cron 20h (push-all-lark.js) để
  // chỉ đẩy khi ngày đã đủ cả giờ vào/ra, tránh đẩy sớm khi mới có giờ vào.
  let larkResult = { note: 'đẩy Lark chạy riêng lúc 20h' };

  return {
    newLogs: logs.length, days: daysWritten, unmatched: [...unmatched],
    failed: failures.map((f) => `${f.date}/${f.enrollid}: ${f.msg}`),
    saturday: saturdayFill, lark: larkResult,
  };
}

// Mốc ngày bắt đầu đẩy lên Lark (tránh trùng với tool cũ). VD '2026-10-18'
const PUSH_FROM = process.env.LARK_PUSH_FROM || null;

// Đẩy các ngày chấm công chưa đồng bộ Lark lên Lark Attendance.
// TODO cross-service: hàm này cần lark_user_id + full_name của employees (employee-service).
// Hiện KHÔNG được export/kết nối trong service này (việc đẩy Lark chạy bằng cron riêng).
// Nếu cần dùng lại, phải lấy employees qua http và bỏ JOIN cục bộ bên dưới.
async function pushToLark() {
  // Chỉ đẩy từ mốc PUSH_FROM trở đi — những ngày trước do tool cũ đã lo
  const { rows } = await query(
    `SELECT d.id, d.work_date, d.check_in, d.check_out, e.lark_user_id, e.full_name
     FROM attendance_daily d
     JOIN employees e ON e.employee_code = d.employee_code
     WHERE d.lark_pushed = false AND e.lark_user_id IS NOT NULL
       AND d.source = 'device' AND e.status = 'active'
       ${PUSH_FROM ? 'AND d.work_date >= $1' : ''}
     ORDER BY d.work_date`,
    PUSH_FROM ? [PUSH_FROM] : []
  );
  if (!rows.length) return { pushed: 0 };

  // Mỗi ngày tạo 2 lượt: vào (type 0) và ra (type 1)
  const flows = [];
  const dayIds = [];
  for (const r of rows) {
    const dateStr = new Date(r.work_date).toISOString().slice(0, 10);
    // Ép rõ múi giờ VN (+07:00) để timestamp đúng tuyệt đối, không lệch theo giờ server
    if (r.check_in) {
      flows.push({ lark_user_id: r.lark_user_id, type: 0,
        check_time: `${dateStr}T${r.check_in}+07:00`, comment: 'Chấm công khuôn mặt (HCNS)' });
    }
    if (r.check_out) {
      flows.push({ lark_user_id: r.lark_user_id, type: 1,
        check_time: `${dateStr}T${r.check_out}+07:00`, comment: 'Chấm công khuôn mặt (HCNS)' });
    }
    dayIds.push(r.id);
  }

  const res = await lark.pushUserFlows(flows);
  await query(`UPDATE attendance_daily SET lark_pushed = true WHERE id = ANY($1::uuid[])`, [dayIds]);
  return { pushed: res.pushed, days: dayIds.length };
}

// autoFill* (thứ 7 / nghỉ lễ / miễn chấm công) BỎ QUA nhân viên đã HẾT HẠN hợp đồng.
// employee_contracts thuộc employee-service -> lấy qua GET /internal/employees/:code/contracts.
// Dùng cache theo mã NV cho mỗi lần fill để không gọi lặp. NẾU không lấy được HĐ
// (endpoint lỗi / NV chưa khai HĐ) -> FALLBACK về chốt theo join_date như cũ (không loại ai).
async function contractExpiredOn(code, date, cache) {
  let list = cache.get(code);
  if (list === undefined) {
    try { list = await http.get('employee', `/internal/employees/${encodeURIComponent(code)}/contracts`); }
    catch { list = null; } // lỗi mạng/endpoint -> fallback, không loại
    cache.set(code, list);
  }
  if (!Array.isArray(list) || !list.length) return false; // không có dữ liệu HĐ -> không loại
  let latestEnd = null;
  for (const c of list) {
    if (!c) continue;
    if (!c.end_date) return false;                         // có HĐ vô thời hạn -> luôn còn hiệu lực
    const e = String(c.end_date).slice(0, 10);
    if (!latestEnd || e > latestEnd) latestEnd = e;
  }
  if (!latestEnd) return false;
  return date > latestEnd;                                 // ngày xét đã qua HĐ cuối -> hết hạn
}

// Tự động điền nửa công (X/2) cho tất cả nhân viên chính thức vào các ngày
// THỨ 7 đã qua (thứ 7 làm online, không quét máy). Không đè ngày đã có dữ liệu
// (vd đã nghỉ phép / đã chấm). Trả về số ô đã điền.
async function autoFillSaturdays(month) {
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const today = new Date();
  const saturdays = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(y, m - 1, d);
    if (date.getDay() === 6 && date <= today) {
      saturdays.push(`${month}-${String(d).padStart(2, '0')}`);
    }
  }
  if (!saturdays.length) return { filled: 0, saturdays: [] };

  // Tất cả nhân viên đang làm việc (gồm cả CTV — thứ 7 online cũng nửa công)
  const emp = (await http.get('employee', '/internal/employees', { query: { status: 'active' } })) || [];
  // chuẩn hoá join_date -> 'YYYY-MM-DD' để so sánh chuỗi
  for (const e of emp) e.jd = e.join_date ? String(e.join_date).slice(0, 10) : null;
  const ccache = new Map();
  let filled = 0;
  for (const date of saturdays) {
    for (const e of emp) {
      // Bỏ qua nếu nhân viên chưa vào làm tính tới ngày thứ 7 này
      if (e.jd && date < e.jd) continue;
      // Bỏ qua nếu HĐ đã hết hạn tính tới ngày này
      if (await contractExpiredOn(e.employee_code, date, ccache)) continue;
      // Bỏ qua nếu ngày đó đã có bản ghi (nghỉ phép, đã chấm...) ở attendance_daily
      const existed = await query(
        'SELECT 1 FROM attendance_daily WHERE employee_code=$1 AND work_date=$2', [e.employee_code, date]);
      if (existed.rowCount) continue;
      // Bỏ qua nếu bảng công tháng đã đánh dấu ngày này (P/KL...) khác X
      await query(
        `INSERT INTO attendance_daily (employee_code, work_date, status, source, note, updated_at)
         VALUES ($1,$2,'X/2','auto','Làm online sáng thứ 7', now())
         ON CONFLICT (employee_code, work_date) DO NOTHING`,
        [e.employee_code, date]);
      await query(
        `INSERT INTO attendance_records (employee_code, month, days)
         VALUES ($1,$2,$3::jsonb)
         ON CONFLICT (employee_code, month)
         DO UPDATE SET days = attendance_records.days ||
           (CASE WHEN attendance_records.days ? $4 THEN '{}'::jsonb ELSE $3::jsonb END)`,
        [e.employee_code, month, JSON.stringify({ [date]: 'X/2' }), date]);
      filled += 1;
    }
  }
  return { filled, saturdays };
}

// Tự điền NL (nghỉ lễ có lương) cho mọi nhân viên đang làm vào các NGÀY LỄ VN
// đã cấu hình (settings 'holidays'). Không đè ngày đã có bản ghi; tôn trọng ngày
// vào làm như thứ 7.
async function autoFillHolidays(month) {
  const all = await settings.getHolidays(month.slice(0, 4));
  const today = new Date().toISOString().slice(0, 10);
  const holidays = all.filter((h) => h.date.startsWith(month) && h.date <= today);
  if (!holidays.length) return { filled: 0, holidays: [] };

  const emp = (await http.get('employee', '/internal/employees', { query: { status: 'active' } })) || [];
  for (const e of emp) e.jd = e.join_date ? String(e.join_date).slice(0, 10) : null;

  const ccache = new Map();
  let filled = 0;
  for (const h of holidays) {
    const date = h.date;
    for (const e of emp) {
      if (e.jd && date < e.jd) continue;
      if (await contractExpiredOn(e.employee_code, date, ccache)) continue;
      const existed = await query(
        'SELECT 1 FROM attendance_daily WHERE employee_code=$1 AND work_date=$2', [e.employee_code, date]);
      if (existed.rowCount) continue;
      await query(
        `INSERT INTO attendance_daily (employee_code, work_date, status, source, note, updated_at)
         VALUES ($1,$2,'NL','holiday',$3, now())
         ON CONFLICT (employee_code, work_date) DO NOTHING`,
        [e.employee_code, date, `Nghỉ lễ: ${h.name}`]);
      await query(
        `INSERT INTO attendance_records (employee_code, month, days)
         VALUES ($1,$2,$3::jsonb)
         ON CONFLICT (employee_code, month)
         DO UPDATE SET days = attendance_records.days ||
           (CASE WHEN attendance_records.days ? $4 THEN '{}'::jsonb ELSE $3::jsonb END)`,
        [e.employee_code, month, JSON.stringify({ [date]: 'NL' }), date]);
      filled += 1;
    }
  }
  return { filled, holidays: holidays.map((h) => h.date) };
}

// Tự điền ĐỦ CÔNG cho nhân sự được MIỄN CHẤM CÔNG (auto_attendance=true, vd cấp
// quản lý không cần quẹt). Mỗi ngày làm việc tới hôm nay: T2–T6 = 'X', T7 = 'X/2',
// Chủ nhật bỏ qua. KHÔNG đè nghỉ phép/lễ/ngày đã có công thật (chỉ lấp ngày TRỐNG
// hoặc ngày đang 'T' thiếu quẹt). Tôn trọng ngày vào làm như trên.
// Lấp cả tháng trước (ngày bị bỏ trống/xoá sau khi qua tháng, hoặc mới tích miễn chấm công)
async function fillExemptRecent(month) {
  const [y, m] = month.split('-').map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const a = await autoFillExempt(prev);
  const b = await autoFillExempt(month);
  return { filled: (a.filled || 0) + (b.filled || 0) };
}

async function autoFillExempt(month) {
  const emp = ((await http.get('employee', '/internal/employees', { query: { status: 'active' } })) || [])
    .filter((e) => e.auto_attendance === true);
  if (!emp.length) return { filled: 0, people: 0 };
  for (const e of emp) e.jd = e.join_date ? String(e.join_date).slice(0, 10) : null;

  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const today = new Date().toISOString().slice(0, 10);

  const ccache = new Map();
  let filled = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(y, m - 1, d);
    const dow = dt.getDay();
    if (dow === 0) continue;                         // chủ nhật nghỉ
    const date = `${month}-${String(d).padStart(2, '0')}`;
    if (date > today) continue;                      // chưa tới ngày
    const code = dow === 6 ? 'X/2' : 'X';            // thứ 7 nửa công online
    for (const e of emp) {
      if (e.jd && date < e.jd) continue;             // chưa vào làm
      if (await contractExpiredOn(e.employee_code, date, ccache)) continue; // HĐ hết hạn
      // Đủ công mọi ngày làm việc; chỉ giữ phép/lễ/công tác/KL và ngày HCNS sửa tay
      const cur = (await query(
        `SELECT days->>$2 AS v FROM attendance_records WHERE employee_code=$1 AND month=$3`,
        [e.employee_code, date, month])).rows[0]?.v || null;
      const manual = (await query(
        `SELECT 1 FROM attendance_daily WHERE employee_code=$1 AND work_date=$2 AND source='manual'`,
        [e.employee_code, date])).rowCount > 0;
      if (manual || cur === code) continue; // HCNS sửa tay hoặc đã đủ công
      if (cur && credit.isProtectedCode(cur)) {
        // Nghỉ NỬA buổi (P/2, CT/2, KL/2) -> nửa còn lại tự tính X/2 = đủ 1 công
        if (dow !== 6 && credit.isHalfOnly(cur) && credit.isProtectedCode(cur)) {
          await query(
            `UPDATE attendance_records SET days = days || $3::jsonb WHERE employee_code=$1 AND month=$2`,
            [e.employee_code, month, JSON.stringify({ [date]: credit.combineHalf(cur, 'X/2') })]);
          filled += 1;
        }
        continue;
      }
      await query(
        `INSERT INTO attendance_daily (employee_code, work_date, status, source, note, check_in, check_out, worked_minutes, diff_minutes, late, updated_at)
         VALUES ($1,$2,$3,'exempt','Miễn chấm công — đủ công', NULL, NULL, NULL, NULL, false, now())
         ON CONFLICT (employee_code, work_date) DO UPDATE SET
           status=EXCLUDED.status, diff_minutes=0, late=false, updated_at=now(),
           note='Miễn chấm công — đủ công (giờ quẹt chỉ lưu tham khảo)'
         WHERE attendance_daily.source <> 'manual'`, // giữ giờ quẹt máy (nếu có) để tham khảo
        [e.employee_code, date, code]);
      await query(
        `INSERT INTO attendance_records (employee_code, month, days)
         VALUES ($1,$2,$3::jsonb)
         ON CONFLICT (employee_code, month)
         DO UPDATE SET days = attendance_records.days || $3::jsonb`,
        [e.employee_code, month, JSON.stringify({ [date]: code })]);
      filled += 1;
    }
  }
  return { filled, people: emp.length };
}

// Chuẩn hoá "8:0" / "08:00" / "08:00:00" -> "HH:MM:SS"
function toHHMMSS(t) {
  if (!t) return null;
  const parts = String(t).trim().split(':').map((x) => x.padStart(2, '0'));
  while (parts.length < 3) parts.push('00');
  return parts.slice(0, 3).join(':');
}

/**
 * Bù/sửa chấm công 1 ngày từ PHIẾU LARK đã duyệt (quên chấm công).
 * fix = { date:'YYYY-MM-DD', check_in?:'HH:MM', check_out?:'HH:MM', status? }
 * Gộp giờ bổ sung với lượt đã có rồi tính lại; đặt source='corrected' để các lần
 * đồng bộ máy sau KHÔNG ghi đè.
 */
async function applyCorrection(employee_code, fix) {
  if (!employee_code || !fix || !fix.date) return { ok: false, reason: 'thiếu dữ liệu' };
  const date = fix.date;
  const ci = toHHMMSS(fix.check_in);
  const co = toHHMMSS(fix.check_out);

  // Lấy lượt đã có trong ngày (nếu có) để gộp
  const prev = await query(
    `SELECT punches FROM attendance_daily WHERE employee_code=$1 AND work_date=$2`, [employee_code, date]);
  const times = [];
  if (prev.rowCount && Array.isArray(prev.rows[0].punches)) {
    for (const p of prev.rows[0].punches) { const d = new Date(`${date}T${p}`); if (!Number.isNaN(d.getTime())) times.push(d); }
  }
  if (ci) times.push(new Date(`${date}T${ci}`));
  if (co) times.push(new Date(`${date}T${co}`));
  if (!times.length) return { ok: false, reason: 'không có giờ để bù' };

  const cfg = await settings.getAttendanceConfig();
  const res = computeDay(times, date, cfg);
  // LƯU Ý: phiếu chỉ bù ĐÚNG phía nó khai (vào hoặc ra). Nếu phía còn lại máy
  // cũng không có (vd quên quẹt sáng) thì ngày vẫn 'T' — người đó phải làm thêm
  // phiếu bù phía còn thiếu. KHÔNG tự điền mốc ca chuẩn thay cho lượt quẹt thật.
  // Khi ngày còn THIẾU: đặt giờ bù đúng cột phiếu khai (bù giờ RA -> cột giờ RA,
  // giờ VÀO để trống; và ngược lại), tránh dồn nhầm sang cột kia.
  if (res && res.status === 'T') {
    if (co && !ci) { res.check_out = co; res.check_in = null; }
    else if (ci && !co) { res.check_in = ci; res.check_out = null; }
  }
  const status = fix.status || res.status;
  await query(
    `INSERT INTO attendance_daily
       (employee_code, work_date, check_in, check_out, worked_minutes, diff_minutes, late, status, source, note, punches, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'corrected',$9,$10::jsonb, now())
     ON CONFLICT (employee_code, work_date) DO UPDATE SET
       check_in = EXCLUDED.check_in, check_out = EXCLUDED.check_out,
       worked_minutes = EXCLUDED.worked_minutes, diff_minutes = EXCLUDED.diff_minutes,
       late = EXCLUDED.late, status = EXCLUDED.status, source = 'corrected',
       note = EXCLUDED.note, punches = EXCLUDED.punches, updated_at = now()`,
    [employee_code, date, res.check_in, res.check_out, res.worked_minutes, res.diff_minutes,
      res.late, status, 'Bổ sung từ phiếu Lark đã duyệt', JSON.stringify(res.punches)]
  );
  const month = date.slice(0, 7);
  await query(
    `INSERT INTO attendance_records (employee_code, month, days)
     VALUES ($1,$2,$3::jsonb)
     ON CONFLICT (employee_code, month) DO UPDATE SET days = attendance_records.days || $3::jsonb`,
    [employee_code, month, JSON.stringify({ [date]: status })]);
  return { ok: true, date, check_in: res.check_in, check_out: res.check_out, status };
}

/**
 * GỠ lượt giờ đã bù từ phiếu "Quên chấm công" khi phiếu bị THU HỒI. Bỏ lượt khớp
 * HH:MM khỏi punches rồi tính lại ngày từ các lượt còn lại (lượt máy thật). Nếu
 * không còn lượt nào -> xoá bản ghi ngày + gỡ khỏi bảng công tháng.
 */
async function removeCorrection(employee_code, date, time) {
  if (!employee_code || !date) return { ok: false };
  const row = (await query(
    `SELECT punches FROM attendance_daily WHERE employee_code=$1 AND work_date=$2`, [employee_code, date])).rows[0];
  const month = String(date).slice(0, 7);
  const hhmm = String(time || '').slice(0, 5);
  const keep = (row && Array.isArray(row.punches) ? row.punches : []).filter((p) => String(p).slice(0, 5) !== hhmm);
  if (!keep.length) {
    await query(`DELETE FROM attendance_daily WHERE employee_code=$1 AND work_date=$2 AND source='corrected'`, [employee_code, date]);
    await query(`UPDATE attendance_records SET days = days - $3 WHERE employee_code=$1 AND month=$2`, [employee_code, month, date]);
    return { ok: true, cleared: true };
  }
  const cfg = await settings.getAttendanceConfig();
  const times = keep.map((p) => new Date(`${date}T${p}`)).filter((d) => !Number.isNaN(d.getTime()));
  const res = computeDay(times, date, cfg);
  await query(
    `UPDATE attendance_daily SET check_in=$3, check_out=$4, worked_minutes=$5, diff_minutes=$6,
       late=$7, status=$8, source='device', note=$9, punches=$10::jsonb, updated_at=now()
     WHERE employee_code=$1 AND work_date=$2`,
    [employee_code, date, res.check_in, res.check_out, res.worked_minutes, res.diff_minutes, res.late, res.status, 'Gỡ phiếu bù (thu hồi)', JSON.stringify(res.punches)]);
  await query(`UPDATE attendance_records SET days = days || $3::jsonb WHERE employee_code=$1 AND month=$2`,
    [employee_code, month, JSON.stringify({ [date]: res.status })]);
  return { ok: true, status: res.status };
}

/**
 * TRẢ 1 NGÀY VỀ DỮ LIỆU MÁY khi phiếu NGHỈ/CÔNG TÁC/KHÔNG LƯƠNG bị THU HỒI.
 * Mã nghỉ (P, CT, KL, NL...) trước đó được ghi vào attendance_records.days. Khi thu
 * hồi: nếu ngày vẫn còn bản ghi máy/sửa tay ở attendance_daily -> trả ô tháng về
 * đúng status đó; nếu không còn dữ liệu máy -> gỡ hẳn ô ngày khỏi bảng công tháng.
 */
async function revertRecordDate(employee_code, date) {
  if (!employee_code || !date) return { ok: false, reason: 'thiếu dữ liệu' };
  const d = String(date).slice(0, 10);
  const month = d.slice(0, 7);
  const daily = (await query(
    `SELECT status FROM attendance_daily WHERE employee_code=$1 AND work_date=$2`, [employee_code, d])).rows[0];
  if (daily && daily.status) {
    await query(
      `UPDATE attendance_records SET days = days || $3::jsonb WHERE employee_code=$1 AND month=$2`,
      [employee_code, month, JSON.stringify({ [d]: daily.status })]);
    return { ok: true, status: daily.status };
  }
  await query(`UPDATE attendance_records SET days = days - $3 WHERE employee_code=$1 AND month=$2`,
    [employee_code, month, d]);
  return { ok: true, cleared: true };
}

/**
 * ADMIN sửa tay 1 ngày công ở Bảng giờ chấm công.
 * edit = { employee_code, work_date, check_in?, check_out?, status?, diff_minutes?, note? }
 * Lưu source='manual' để các lần đồng bộ máy sau KHÔNG ghi đè.
 */
async function editDay(edit) {
  const { employee_code, work_date } = edit;
  if (!employee_code || !work_date) return { ok: false, reason: 'thiếu dữ liệu' };
  const ci = edit.check_in ? toHHMMSS(edit.check_in) : null;
  const co = edit.check_out ? toHHMMSS(edit.check_out) : null;
  const t2m = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
  let worked = (ci && co) ? Math.max(0, t2m(co) - t2m(ci)) : null;
  let status = edit.status || 'X';
  let diff = (edit.diff_minutes === '' || edit.diff_minutes == null) ? null : Number(edit.diff_minutes);
  let late = false;
  // Có đủ giờ vào/ra -> tính THỪA/THIẾU + MUỘN như máy (trừ nghỉ trưa, chặn OT…).
  // Admin tự nhập diff thì tôn trọng; không nhập thì lấy giá trị tính được.
  if (ci && co) {
    const d10s = String(work_date).slice(0, 10);
    const res = computeDay([ci, co].map((t) => new Date(`${d10s}T${t}`)), d10s, await settings.getAttendanceConfig());
    if (res) {
      if (diff == null) diff = res.diff_minutes;
      if (worked == null) worked = res.worked_minutes;
      late = res.late;
      // Có ĐỦ 2 lượt vào/ra -> status theo TÍNH TOÁN (X/X2 = đủ công), KHÔNG giữ 'T'
      // (thiếu quẹt) cũ do form gửi lại. Chỉ giữ status admin chọn nếu là mã NGHỈ/ghép
      // (P, KL, CT, NL, L, hoặc mã có dấu '+').
      const keepLeave = edit.status && /[PKCNL]/i.test(String(edit.status));
      if (!keepLeave) status = res.status;
    }
  }
  const note = edit.note != null ? edit.note : 'Sửa tay bởi quản trị';
  const punches = [ci, co].filter(Boolean);

  await query(
    `INSERT INTO attendance_daily
       (employee_code, work_date, check_in, check_out, worked_minutes, diff_minutes, late, status, source, note, punches, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'manual',$9,$10::jsonb, now())
     ON CONFLICT (employee_code, work_date) DO UPDATE SET
       check_in=EXCLUDED.check_in, check_out=EXCLUDED.check_out, worked_minutes=EXCLUDED.worked_minutes,
       diff_minutes=EXCLUDED.diff_minutes, late=EXCLUDED.late, status=EXCLUDED.status, source='manual',
       note=EXCLUDED.note, punches=EXCLUDED.punches, updated_at=now()`,
    [employee_code, work_date, ci, co, worked, diff, late, status, note, JSON.stringify(punches)]);

  const month = String(work_date).slice(0, 7);
  await query(
    `INSERT INTO attendance_records (employee_code, month, days) VALUES ($1,$2,$3::jsonb)
     ON CONFLICT (employee_code, month) DO UPDATE SET days = attendance_records.days || $3::jsonb`,
    [employee_code, month, JSON.stringify({ [String(work_date).slice(0, 10)]: status })]);
  return { ok: true };
}

// Danh sách ngày chi tiết (giờ vào/ra/thừa/thiếu) — theo tháng hoặc khoảng ngày.
// full_name/department/avatar_url lấy từ employee-service rồi ghép bằng JS (thay JOIN).
async function daily({ month, from, to }) {
  let whereSql, params;
  if (from && to) {
    whereSql = 'd.work_date BETWEEN $1 AND $2';
    params = [from, to];
  } else {
    whereSql = `to_char(d.work_date, 'YYYY-MM') = $1`;
    params = [month];
  }
  const [rowsRes, allEmp] = await Promise.all([
    query(`SELECT d.* FROM attendance_daily d WHERE ${whereSql} ORDER BY d.work_date DESC, d.employee_code`, params),
    http.get('employee', '/internal/employees', { query: { status: 'active' } }),
  ]);
  const empMap = new Map((allEmp || []).map((e) => [e.employee_code, e]));
  // JOIN + điều kiện e.status='active': chỉ giữ ngày của nhân viên đang làm việc
  return rowsRes.rows
    .filter((d) => empMap.has(d.employee_code))
    .map((d) => {
      const e = empMap.get(d.employee_code);
      return { ...d, full_name: e.full_name, department: e.department, avatar_url: e.avatar_url };
    });
}

module.exports = { sync, daily, computeDay, applyCorrection, removeCorrection, revertRecordDate, editDay, autoFillExempt, fillExemptRecent };
