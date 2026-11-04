const { query } = require('../lib/db');
const http = require('../lib/http');
const { creditOf } = require('./attendanceCredit');

// Trong kiến trúc microservice: employees/departments KHÔNG nằm ở DB này — lấy qua
// employee-service (/internal/employees, /internal/departments). Các số liệu công
// (days, diff_minutes, debt_before, late_days) vẫn tính bằng SQL trên bảng attendance
// cục bộ theo employee_code, rồi GHÉP thông tin nhân sự/phòng ban bằng JS.
async function fetchEmployees(q) {
  return (await http.get('employee', '/internal/employees', q ? { query: q } : undefined)) || [];
}
async function fetchDepartments() {
  return (await http.get('employee', '/internal/departments')) || [];
}

// Tổng hợp công: tính TRỰC TIẾP từ attendance_records.days (nguồn thật do máy +
// nghỉ phép ghi vào), không phụ thuộc bảng attendance_summary (chỉ có khi lưu grid tay).
async function list({ month }) {
  const m = month || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  const [employees, recRows, lateRows] = await Promise.all([
    fetchEmployees(),
    query('SELECT employee_code, days FROM attendance_records WHERE month = $1', [m]),
    query(
      `SELECT employee_code, count(*) AS late_days FROM attendance_daily
       WHERE to_char(work_date,'YYYY-MM') = $1 AND late GROUP BY employee_code`, [m]),
  ]);
  const daysByCode = new Map(recRows.rows.map((r) => [r.employee_code, r.days]));
  const lateByCode = new Map(lateRows.rows.map((r) => [r.employee_code, Number(r.late_days) || 0]));

  // còn làm trong tháng lọc -> vẫn hiện (status active HOẶC nghỉ từ/sau tháng đó)
  const firstDay = `${m}-01`;
  return employees
    .filter((e) => e.status === 'active' || (e.resignation_date && String(e.resignation_date).slice(0, 10) >= firstDay))
    .map((e) => ({ ...e, days: daysByCode.get(e.employee_code) || {} }))
    .filter((r) => r.days && Object.keys(r.days).length > 0) // chỉ hiện người có dữ liệu công tháng đó
    .sort((a, b) => String(a.employee_code).localeCompare(String(b.employee_code)))
    .map((r) => {
      let work = 0, leave = 0, unpaid = 0, meal = 0, paid = 0;
      for (const raw of Object.values(r.days)) {
        const c = creditOf(raw);
        work += c.work + c.trip + c.holiday; // công đi làm (gồm công tác, lễ)
        leave += c.leave;
        unpaid += c.unpaid;
        meal += c.meal;
        paid += c.paid;
      }
      return {
        id: r.employee_code,
        employee_code: r.employee_code, full_name: r.full_name,
        position: r.position, department: r.department, company: r.company, avatar_url: r.avatar_url,
        total_work_days: work, total_leave_days: leave, unpaid_leave_days: unpaid,
        late_days: lateByCode.get(r.employee_code) || 0, meal_days: meal, total_paid_days: paid,
      };
    });
}

async function detail(code, month) {
  const params = [code];
  let sql = 'SELECT * FROM attendance_records WHERE employee_code = $1';
  if (month) {
    params.push(month);
    sql += ' AND month = $2';
  }
  const { rows } = await query(sql, params);
  return rows;
}

// Ma trận chấm công: mọi nhân sự đang làm việc + days của tháng
async function matrix(month) {
  const [employees, departments, recRows, debtRows, diffRows] = await Promise.all([
    fetchEmployees(),
    fetchDepartments(),
    query('SELECT employee_code, days, diff_adjust FROM attendance_records WHERE month = $1', [month]),
    // Công nợ (NB − LB) cộng dồn các tháng TRƯỚC tháng đang xem
    query(
      `SELECT ar.employee_code,
              sum(CASE WHEN p LIKE 'NB%' THEN 1 ELSE -1 END * CASE WHEN p LIKE '%/2' THEN 0.5 ELSE 1 END) AS debt_before
       FROM attendance_records ar, jsonb_each_text(ar.days) d(k, v),
            regexp_split_to_table(upper(d.v), '[+]') p
       WHERE ar.month < $1 AND (p LIKE 'NB%' OR p LIKE 'LB%')
       GROUP BY ar.employee_code`, [month]),
    // Thừa/thiếu tháng từ attendance_daily: BỎ QUA ngày có phép/nghỉ (P, P/2, KL, CT, NL, L)
    query(
      `SELECT d.employee_code, sum(d.diff_minutes) AS diff_minutes
       FROM attendance_daily d
       LEFT JOIN attendance_records a ON a.employee_code = d.employee_code AND a.month = $1
       WHERE to_char(d.work_date,'YYYY-MM') = $1
         AND NOT (COALESCE(a.days->>to_char(d.work_date,'YYYY-MM-DD'), '') ~ '[PKCNL]')
       GROUP BY d.employee_code`, [month]),
  ]);

  const recByCode = new Map(recRows.rows.map((r) => [r.employee_code, r]));
  const debtByCode = new Map(debtRows.rows.map((r) => [r.employee_code, Number(r.debt_before) || 0]));
  const dailyDiffByCode = new Map(diffRows.rows.map((r) => [r.employee_code, Number(r.diff_minutes) || 0]));
  const deptInput = new Map(departments.map((d) => [d.name, !!d.attendance_input]));

  const firstDay = `${month}-01`;
  return employees
    .filter((e) => {
      const rec = recByCode.get(e.employee_code);
      const hasDays = rec && rec.days && Object.keys(rec.days).length > 0;
      const resign = e.resignation_date ? String(e.resignation_date).slice(0, 10) : null;
      return e.status === 'active'
        // đã nghỉ: chỉ hiện nếu nghỉ TRONG/SAU tháng lọc (còn làm trong tháng đó)
        || (resign && resign >= firstDay)
        // phòng khi inactive mà chưa có ngày nghỉ: vẫn hiện nếu có dữ liệu tháng
        || (!resign && hasDays);
    })
    .sort((a, b) => String(a.employee_code).localeCompare(String(b.employee_code)))
    .map((e) => {
      const rec = recByCode.get(e.employee_code) || {};
      const inputBased = deptInput.get(e.department) || false;
      const autoAttendance = !!e.auto_attendance;
      // CTV/TTS + phòng ban INPUT + miễn chấm công: KHÔNG tính thừa/thiếu
      let diff_minutes;
      if (e.employee_type === 'ctv' || e.employee_type === 'intern' || inputBased || autoAttendance) {
        diff_minutes = 0;
      } else {
        // Điều chỉnh tay cấp tháng (trường hợp đặc biệt) — không gắn vào ngày nào
        diff_minutes = (dailyDiffByCode.get(e.employee_code) || 0) + (Number(rec.diff_adjust) || 0);
      }
      return {
        employee_code: e.employee_code,
        full_name: e.full_name,
        department: e.department,
        company: e.company,
        probation_end_date: e.probation_end_date,
        auto_attendance: autoAttendance,
        days: rec.days || {},
        input_based: inputBased,
        debt_before: debtByCode.get(e.employee_code) || 0,
        diff_minutes: Number(diff_minutes) || 0,
        month,
      };
    });
}

// Khởi tạo tháng mới: mặc định X cho Thứ 2 - Thứ 7, Chủ nhật để trống
async function init(month) {
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const defaultDays = {};
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    if (new Date(date).getDay() !== 0) defaultDays[date] = 'X';
  }
  const employees = await fetchEmployees({ status: 'active' });
  const codes = employees.map((e) => e.employee_code);
  if (!codes.length) return { created: 0, month };
  const { rows } = await query(
    `INSERT INTO attendance_records (employee_code, month, days)
     SELECT code, $2, $3::jsonb FROM unnest($1::text[]) AS code
     ON CONFLICT (employee_code, month) DO NOTHING
     RETURNING employee_code`,
    [codes, month, JSON.stringify(defaultDays)]
  );
  return { created: rows.length, month };
}

// Lưu chấm công nhiều nhân viên cùng lúc + cập nhật bảng tổng hợp
async function bulkSave(month, records) {
  const rows = (records || []).map((r) => ({
    employee_code: r.employee_code,
    days: r.days || {},
  }));
  if (!rows.length) return { saved: 0 };

  for (const r of rows) {
    await query(
      `INSERT INTO attendance_records (employee_code, month, days)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (employee_code, month) DO UPDATE SET days = EXCLUDED.days`,
      [r.employee_code, month, JSON.stringify(r.days)]
    );

    let work = 0, leave = 0, unpaid = 0, meal = 0, paid = 0;
    for (const raw of Object.values(r.days)) {
      const c = creditOf(raw);
      work += c.work + c.trip + c.holiday;
      leave += c.leave; unpaid += c.unpaid; meal += c.meal; paid += c.paid;
    }
    await query(
      `INSERT INTO attendance_summary
         (employee_code, month, total_work_days, total_leave_days,
          unpaid_leave_days, late_days, meal_days, total_paid_days)
       VALUES ($1, $2, $3, $4, $5, 0, $6, $7)
       ON CONFLICT (employee_code, month) DO UPDATE SET
         total_work_days = EXCLUDED.total_work_days,
         total_leave_days = EXCLUDED.total_leave_days,
         unpaid_leave_days = EXCLUDED.unpaid_leave_days,
         meal_days = EXCLUDED.meal_days,
         total_paid_days = EXCLUDED.total_paid_days`,
      [r.employee_code, month, work, leave, unpaid, meal, paid]
    );
  }
  return { saved: rows.length };
}

module.exports = { list, detail, matrix, init, bulkSave };
