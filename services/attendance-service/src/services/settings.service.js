const { query } = require('../lib/db');
const http = require('../lib/http');

const ATT_KEY = 'attendance_time';

// Mặc định (khớp DEFAULT_CONFIG trong attendanceSync.service)
const ATT_DEFAULT = {
  in_earliest: '08:00',
  in_grace: '08:30',
  aft_checkin_from: '11:00',
  lunch_start: '12:00',
  lunch_end: '13:00',
  half_day_cutoff: '15:00',
  aft_start: '13:00',
  aft_in_grace: '13:30',
  morning_end: '12:00',
  out_std: '17:00',
  out_ot_cap: '17:30',
  sat_in_grace: '08:30',
  sat_out_std: '12:00',
  sat_out_ot_cap: '12:30',
  min_session: 120,
};

async function getAttendanceConfig() {
  const r = await query('SELECT value FROM app_settings WHERE key = $1', [ATT_KEY]);
  return { ...ATT_DEFAULT, ...(r.rows[0]?.value || {}) };
}

async function saveAttendanceConfig(cfg) {
  // chỉ nhận các khoá hợp lệ
  const clean = {};
  for (const k of Object.keys(ATT_DEFAULT)) {
    if (cfg[k] !== undefined && cfg[k] !== null && cfg[k] !== '') clean[k] = cfg[k];
  }
  clean.min_session = Number(clean.min_session) || ATT_DEFAULT.min_session;
  await query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, updated_at = now()`,
    [ATT_KEY, JSON.stringify(clean)]);
  return { ...ATT_DEFAULT, ...clean };
}

// ----- Ngày lễ có lương (NL) theo lịch VN. TỰ SINH cho mọi năm từ lịch âm;
// admin có thể LƯU ĐÈ riêng từng năm (vd đổi ngày nghỉ bù theo nghị định). -----
const { vnHolidays } = require('./lunarVN');
const holKey = (year) => `holidays:${year}`;

// Danh sách ngày lễ của 1 năm: bản admin lưu đè (nếu có) hoặc tự sinh từ lịch âm.
async function getHolidays(year) {
  const y = Number(year) || new Date().getFullYear();
  const r = await query('SELECT value FROM app_settings WHERE key = $1', [holKey(y)]);
  const v = r.rows[0]?.value;
  if (Array.isArray(v)) {
    return v.map((x) => (typeof x === 'string' ? { date: x, name: 'Nghỉ lễ' } : x))
      .filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  return vnHolidays(y); // tự sinh (Tết, Giỗ Tổ theo lịch âm + lễ dương lịch)
}

async function saveHolidays(year, list) {
  const y = Number(year) || new Date().getFullYear();
  const seen = new Set();
  const clean = (Array.isArray(list) ? list : [])
    .map((x) => ({ date: String(x.date || '').trim(), name: String(x.name || 'Nghỉ lễ').trim() }))
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.date.startsWith(String(y)) && !seen.has(x.date) && seen.add(x.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  await query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, updated_at = now()`,
    [holKey(y), JSON.stringify(clean)]);
  return clean;
}

// ----- Phòng ban: KHÔNG thuộc service này (employee-service sở hữu). Chỉ cần biết
// phòng ban nào tính công theo INPUT (import Excel) thay vì máy -> lấy qua HTTP. -----
async function inputDepartmentNames() {
  const deps = (await http.get('employee', '/internal/departments')) || [];
  return deps.filter((d) => d.attendance_input).map((d) => d.name);
}

// ----- Thông tin pháp nhân từng công ty (điền Bên A trong HĐLĐ) -----
const LEGAL_KEY = 'company_legal';
const LEGAL_FIELDS = ['legal_name', 'short_name', 'contract_code', 'tax_code', 'address',
  'representative', 'rep_title', 'authorization_no', 'work_address'];
const LEGAL_DEFAULT = {
  'Công ty TNHH Mẫu Alpha': {
    legal_name: 'CÔNG TY TNHH MẪU ALPHA', short_name: 'Công ty Mẫu Alpha', contract_code: 'ALPHA',
    tax_code: '0100000001', address: 'Số 1 Đường Mẫu, Phường Mẫu, Thành phố Mẫu',
    representative: 'Nguyễn Văn Giám Đốc', rep_title: 'Giám đốc', authorization_no: '001/2026/UQ-ALPHA',
    work_address: 'Văn phòng Mẫu, Số 1 Đường Mẫu, Thành phố Mẫu.',
  },
  'Công ty TNHH Mẫu Beta': { contract_code: 'BETA' },
};

async function getCompanyLegal() {
  const r = await query('SELECT value FROM app_settings WHERE key = $1', [LEGAL_KEY]);
  return { ...LEGAL_DEFAULT, ...(r.rows[0]?.value || {}) };
}

// Lưu 1 công ty: { company, ...fields }
async function saveCompanyLegal(body = {}) {
  const company = String(body.company || '').trim();
  if (!company) { const e = new Error('Thiếu công ty'); e.status = 400; throw e; }
  const all = await getCompanyLegal();
  const clean = {};
  for (const k of LEGAL_FIELDS) clean[k] = String(body[k] ?? all[company]?.[k] ?? '').trim();
  all[company] = clean;
  await query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, updated_at = now()`,
    [LEGAL_KEY, JSON.stringify(all)]);
  return all;
}

module.exports = {
  getAttendanceConfig, saveAttendanceConfig, ATT_DEFAULT, getHolidays, saveHolidays,
  inputDepartmentNames, getCompanyLegal, saveCompanyLegal,
};
