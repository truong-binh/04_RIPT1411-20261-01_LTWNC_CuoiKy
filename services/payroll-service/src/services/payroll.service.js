const { query } = require('../lib/db');
const http = require('../lib/http');
const config = require('./payrollConfig.service');

/**
 * Engine tính lương — theo TÀI LIỆU YÊU CẦU PHẦN MỀM TÍNH LƯƠNG (bản đã chỉnh sửa).
 * Mọi tỷ lệ/mức tiền lấy từ chính sách lương có hiệu lực của kỳ (payrollConfig.service).
 *
 * - Lương cố định = Lương căn cứ BHXH ÷ Công chuẩn × Công CT
 *                 + Lương căn cứ BHXH ÷ Công chuẩn × Công TV × Tỷ lệ thử việc   (mục 4)
 * - Phụ cấp tháng (điện thoại, xăng, chuyên cần, trách nhiệm) = Mức ÷ Công chuẩn × Ngày công
 *   thực tế (không gồm lễ/nghỉ); ăn trưa = mức/ngày × ngày công thực tế          (mục 5)
 * - Tổng thu nhập = Lương cố định + Phụ cấp + Thưởng KPI + Thưởng khác          (mục 3)
 * - BHXH NLĐ = Lương căn cứ × 10,5% (NV tham gia BHXH); công đoàn 0,5% (NV đoàn viên) (mục 7.1)
 * - Thuế: TN tính thuế = Tổng TN − Ăn trưa − Điện thoại − BHXH − Công đoàn − Giảm trừ;
 *   NV còn thử việc cuối kỳ: khấu trừ 10% tại nguồn                              (mục 7.2)
 * - Thực nhận = Tổng TN − Khấu trừ + Truy thu                                     (mục 3)
 *
 * Microservice: hồ sơ NV, chấm công & phòng ban thuộc service khác — lấy qua http nội bộ,
 * ghép/tính trong JS để GIỮ NGUYÊN kết quả số như monolith.
 */

const ALLOWANCES = [
  ['allowance_phone', 'PC điện thoại'],
  ['allowance_fuel', 'PC xăng xe'],
  ['allowance_attendance', 'PC chuyên cần'],
  ['allowance_responsibility', 'PC trách nhiệm'],
];

function progressiveTax(taxable, brackets) {
  if (!taxable || taxable <= 0) return 0;
  let tax = 0;
  let prev = 0;
  for (const [cap, rate] of brackets) {
    const top = cap == null ? Infinity : cap;
    const band = Math.min(taxable, top) - prev;
    if (band <= 0) break;
    tax += band * rate;
    prev = top;
  }
  return Math.round(tax);
}

// Đếm công từ bảng chấm công theo ngày, tách giai đoạn thử việc (ngày ≤ probationEnd) / chính thức.
// X = đi làm, X/2 = nửa công, P = phép hưởng lương, P/2, KL = không lương, L = nghỉ lễ.
// paid = công hưởng lương (X, P, L); actual = ngày công thực tế đi làm (chỉ X) — dùng tính phụ cấp.
function countAttendance(days = {}, probationEnd) {
  const out = {
    paid: { official: 0, probation: 0 },
    actual: { official: 0, probation: 0 },
    workDays: 0, leaveDays: 0, unpaidDays: 0, debtDays: 0, makeupDays: 0,
  };
  const probEnd = probationEnd ? String(probationEnd).slice(0, 10) : null;

  for (const [date, raw] of Object.entries(days)) {
    // Mã ghép theo '+', mỗi phần có thể '/2' (nửa ngày), thứ tự bất kỳ: X/2+P/2, P/2+X/2, KL/2+X/2…
    // Công tính lương (credit) = X + CT + P + lễ; công thực tế (actual, tính phụ cấp/ăn trưa) = X + CT (bỏ phép, lễ, KL).
    let credit = 0;
    let actual = 0;
    for (const part of String(raw).trim().toUpperCase().split('+')) {
      const p = part.trim();
      const f = p.endsWith('/2') ? 0.5 : 1;
      if (p.startsWith('KL')) out.unpaidDays += f;
      else if (p.startsWith('X') || p.startsWith('CT')) { credit += f; actual += f; out.workDays += f; } // CT: công tác
      else if (p.startsWith('P')) { credit += f; out.leaveDays += f; }
      else if (p.startsWith('NB')) { credit += f; out.debtDays += f; }   // nghỉ nợ: có lương, không phụ cấp
      else if (p.startsWith('LB')) { actual += f; out.makeupDays += f; } // làm bù: không lương (đã trả), có phụ cấp
      else if (/^(N?L|LE|LỄ)(\/2)?$/.test(p)) { credit += f; out.workDays += f; } // lễ / NL: nghỉ lễ có lương
    }

    const phase = probEnd && date.slice(0, 10) <= probEnd ? 'probation' : 'official';
    out.paid[phase] += credit;
    out.actual[phase] += actual;
  }
  return out;
}

// Tỷ lệ chi trả KPI theo bậc điểm (BO, mục 6.1). bands: [[điểm tối thiểu, tỷ lệ], ...] giảm dần
// Điểm KPI BO thang 100; HCNS hay nhập dạng tỷ lệ (0,95 = 95 điểm) → điểm ≤ 1 nhân 100
const kpiScore100 = (v) => (v === null || v === undefined || v === '' ? null : Number(v) <= 1 ? Number(v) * 100 : Number(v));

function kpiBandRate(score, bands) {
  for (const [min, rate] of bands) if (score >= min) return rate;
  return 0;
}

const fmt = (n) => Math.round(n).toLocaleString('vi-VN');
const pct = (r) => `${+(r * 100).toFixed(2)}%`;

// Công chuẩn của tháng: T2–T6 = 1 công, T7 = 0,5 công (nửa ngày), CN = 0.
function workingDaysOfMonth(month) {
  const [y, m] = String(month).split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  let n = 0;
  for (let d = 1; d <= days; d++) {
    const dow = new Date(y, m - 1, d).getDay();
    if (dow === 0) continue;        // Chủ nhật
    n += dow === 6 ? 0.5 : 1;        // Thứ 7 = nửa công
  }
  return n;
}

// Công chuẩn cho phòng ban INPUT (Kho/CSKH…): Thứ 7 tính ĐỦ 1 công = số ngày không-CN.
function workingDaysFullSat(month) {
  const [y, m] = String(month).split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  let n = 0;
  for (let d = 1; d <= days; d++) if (new Date(y, m - 1, d).getDay() !== 0) n++;
  return n;
}

/**
 * Tính 1 dòng lương. Hàm thuần — không truy cập DB (dễ kiểm thử).
 * @param employee  hồ sơ NV (probation_end_date, probation_rate, si_participant, union_member, num_dependents)
 * @param baseline  cơ cấu lương gần nhất (insurance_salary, allowance_*, kpi_salary_target, standard_workdays)
 * @param days      { 'YYYY-MM-DD': 'X' | 'P' | ... }
 * @param input     KPI tháng (kpi_score — BO, kpi_percent — Ecom/TVBH, import_bonus — Kho/CSKH)
 * @param adjustments [{kind: bonus|arrears_plus|arrears_minus|deduction, name, amount, note}]
 * @param kpiGroup  BO | SALES | IMPORT (hồ sơ NV, nếu trống theo phòng ban)
 * @param kpiHistory điểm KPI 2 tháng trước (cảnh báo dưới 50 điểm 3 tháng liên tiếp)
 * @param params    tham số chính sách (DEFAULT_PARAMS + bản có hiệu lực)
 * @param month     'YYYY-MM'
 * @param standardWorkdays công chuẩn của kỳ (ưu tiên hơn cơ cấu lương)
 */
function computeRow({
  employee, baseline, days, input, adjustments = [], kpiGroup = 'BO', kpiHistory = [],
  params, month, standardWorkdays, policyId = null, diffMinutes = 0, inputBased = false,
}) {
  const b = baseline || {};
  const inp = input || {};
  const P = params;
  const num = (v, d = 0) => (v === null || v === undefined || v === '' ? d : Number(v));
  const r = (v) => Math.round(v);
  const lines = [];
  const pending = new Set();
  const warnings = new Set();
  const line = (group, label, amount, formula) => {
    lines.push({ group, label, amount: r(amount), formula });
    return r(amount);
  };

  // Phòng ban INPUT (Kho/CSKH…): công chuẩn = số ngày không-CN (Thứ 7 ĐỦ công);
  // tổng công lấy THEO EXCEL (không trừ thừa/thiếu, không cap). Còn lại: như thường.
  const N = inputBased ? workingDaysFullSat(month) : num(standardWorkdays, num(b.standard_workdays, 26));
  const att = countAttendance(days, employee.probation_end_date);
  // Cộng/trừ THỪA-THIẾU ròng vào công CHÍNH THỨC (1 công = 480 phút). Giờ thừa bù
  // giờ thiếu trong tháng; TỔNG công không vượt công chuẩn N (đã bỏ ngày phép/nghỉ).
  const netDiffCong = inputBased ? 0 : num(diffMinutes) / 480;
  const maxOfficial = Math.max(0, N - att.paid.probation);
  const officialCong = inputBased
    ? att.paid.official
    : Math.max(0, Math.min(att.paid.official + netDiffCong, maxOfficial));
  const paidWorkdays = officialCong + att.paid.probation;
  const probRate = num(employee.probation_rate, P.default_probation_rate);
  const kpiProbRate = employee.kpi_probation_rate == null ? probRate : num(employee.kpi_probation_rate);
  const hasProbation = att.paid.probation > 0 || att.actual.probation > 0;
  // CTV / TTS: không BHXH, công đoàn; thuế khấu trừ 10% như thử việc (chốt 2026-11-09)
  const isContractor = employee.employee_type === 'ctv' || employee.employee_type === 'intern';
  // Căn cứ lương: mức đóng BHXH; CTV/TTS chưa nhập mức BHXH thì dùng lương cơ bản (lương tháng CTV)
  const S = num(b.insurance_salary) || (isContractor ? num(b.base_salary) : 0);
  if (isContractor && !S) warnings.add('ctv_no_salary');
  // PC trách nhiệm tính trong lương cố định theo công tính lương (bảng lương HCNS: lương đóng BHXH = CB + TN).
  // Mức BHXH đã gồm TN -> không cộng lại; chưa gồm (BHXH < CB + TN) -> cộng TN vào căn cứ lương cố định.
  const TN = num(b.allowance_responsibility);
  const tnExtra = TN && S < num(b.base_salary) + TN ? TN : 0;
  const B0 = S + tnExtra;
  const tnNote = TN ? (tnExtra ? ` (+ PC trách nhiệm ${fmt(TN)})` : ` (đã gồm PC trách nhiệm ${fmt(TN)})`) : '';

  // 1. Lương cố định (mục 4)
  const fixedOfficial = N > 0 ? (B0 / N) * officialCong : 0;
  const fixedProbation = N > 0 ? (B0 / N) * att.paid.probation * probRate : 0;
  const diffNote = Math.abs(netDiffCong) >= 0.005
    ? ` (gồm ${netDiffCong > 0 ? '+' : ''}${+netDiffCong.toFixed(2)} công thừa/thiếu)` : '';
  let fixedSalary = 0;
  if (officialCong > 0 || att.paid.probation === 0) {
    fixedSalary += line('income', hasProbation ? 'Lương cố định (chính thức)' : 'Lương cố định', fixedOfficial,
      `Lương ${fmt(B0)}${tnNote} ÷ ${N} công chuẩn × ${+officialCong.toFixed(2)} công chính thức${diffNote}`);
  }
  if (att.paid.probation > 0) {
    fixedSalary += line('income', 'Lương cố định (thử việc)', fixedProbation,
      `Lương ${fmt(B0)}${tnNote} ÷ ${N} công chuẩn × ${att.paid.probation} công thử việc × ${pct(probRate)} tỷ lệ thử việc`);
  }

  // 2. Phụ cấp (mục 5)
  let allowanceTotal = 0;
  let phoneActual = 0;
  const allowanceProbRate = P.probation_rate_on_allowance ? probRate : 1;
  // Tháng có thử việc: tách 2 dòng (chính thức / thử việc) cho dễ đối chiếu
  for (const [key, label] of ALLOWANCES) {
    const A = num(b[key]);
    if (!A) continue;
    if (key === 'allowance_responsibility') continue; // đã tính trong lương cố định (theo công tính lương)
    let v = 0;
    if (att.actual.official > 0 || !hasProbation) {
      v += line('income', hasProbation ? `${label} (chính thức)` : label, N > 0 ? (A / N) * att.actual.official : 0,
        `${fmt(A)} ÷ ${N} công chuẩn × ${att.actual.official} ngày đi làm thực tế`);
    }
    if (att.actual.probation > 0) {
      v += line('income', `${label} (thử việc)`, N > 0 ? (A / N) * att.actual.probation * allowanceProbRate : 0,
        `${fmt(A)} ÷ ${N} công chuẩn × ${att.actual.probation} ngày thử việc thực tế` +
          (P.probation_rate_on_allowance ? ` × ${pct(probRate)} tỷ lệ thử việc` : ''));
    }
    allowanceTotal += v;
    if (key === 'allowance_phone') phoneActual = v;
  }
  // Ăn trưa: ngày thử việc × tỷ lệ thử việc nếu chính sách bật (đã chốt 2026-10-30: có)
  const lunchProbRate = P.probation_lunch ? (P.probation_rate_on_lunch ? probRate : 1) : 0;
  const lunchDays = att.actual.official + att.actual.probation * lunchProbRate;
  const lunchRate = b.allowance_meal_per_day == null ? num(P.lunch_per_day) : num(b.allowance_meal_per_day); // theo cơ cấu từng người (0 = không có tiền ăn)
  let lunch = 0;
  if (lunchRate && att.actual.official > 0) {
    lunch += line('income', hasProbation ? 'PC ăn trưa (chính thức)' : 'PC ăn trưa', lunchRate * att.actual.official,
      `${fmt(lunchRate)}/ngày × ${att.actual.official} ngày đi làm thực tế`);
  }
  if (lunchRate && att.actual.probation > 0 && lunchProbRate) {
    lunch += line('income', 'PC ăn trưa (thử việc)', lunchRate * att.actual.probation * lunchProbRate,
      `${fmt(lunchRate)}/ngày × ${att.actual.probation} ngày thử việc thực tế` +
        (lunchProbRate !== 1 ? ` × ${pct(lunchProbRate)} tỷ lệ thử việc` : ''));
  }
  allowanceTotal += lunch;

  // 3. Thưởng KPI theo nhóm phòng ban (mục 6). KPI BO vượt 100% (6.2) chưa xác nhận → giới hạn 100% + gắn cờ.
  const kpiTarget = num(b.kpi_salary_target);
  const score = kpiScore100(inp.kpi_score);
  const pctInput = inp.kpi_percent === null || inp.kpi_percent === undefined ? null : Number(inp.kpi_percent);
  let kpiPercent = null;
  let kpiSalary = 0;
  if (kpiGroup === 'IMPORT') {
    // Kho, CSKH (6.4): thưởng nhập/import hàng tháng từ Excel
    if (inp.import_bonus === null || inp.import_bonus === undefined) warnings.add('kpi_import_missing');
    const v = r(num(inp.import_bonus));
    if (v) kpiSalary = line('income', 'Thưởng tháng (import Excel)', v, 'theo file import');
  } else {
    let formula;
    if (kpiGroup === 'SALES') {
      // Ecom, Tư vấn bán hàng (6.3): Mức thưởng × tỷ lệ KPI, không giới hạn trần (đã chốt 2026-10-30)
      if (pctInput === null) warnings.add('kpi_missing');
      kpiPercent = pctInput === null ? 1 : pctInput;
      formula = `${fmt(kpiTarget)} × ${pct(kpiPercent)} tỷ lệ KPI`;
    } else if (score === null) {
      // BO chưa có điểm: giữ tỷ lệ nhập tay (mặc định 100%) như cách tính cũ, cảnh báo thiếu dữ liệu
      warnings.add('kpi_missing');
      kpiPercent = pctInput === null ? 1 : Math.min(pctInput, 1);
      formula = `${fmt(kpiTarget)} × ${pct(kpiPercent)} (chưa có điểm KPI)`;
    } else {
      // BO (6.1): Mức thưởng × tỷ lệ chi trả theo bậc điểm
      if (score > 100) pending.add('kpi_over_100');
      // Bậc riêng của phòng (Chính sách lương → tab phòng ban), không có thì bậc chung
      const dept = String(employee.department || '').trim().toLowerCase();
      const own = Object.entries(P.kpi_bo_bands_by_dept || {}).find(([d]) => d.toLowerCase() === dept)?.[1];
      kpiPercent = kpiBandRate(Math.min(score, 100), own || P.kpi_bo_bands);
      formula = `${fmt(kpiTarget)} × ${pct(kpiPercent)} (điểm ${score})`;
      if (score < 50 && kpiHistory.length >= 2 && kpiHistory.every((h) => h !== null && h < 50)) {
        warnings.add('kpi_low_3m');
      }
    }
    const kpiFull = kpiTarget * kpiPercent;
    if (kpiTarget && !hasProbation) kpiSalary = line('income', 'Thưởng KPI', kpiFull, formula);
    else if (kpiTarget) {
      // Thử việc: × % KPI thử việc (hồ sơ NV, trống = % lương thử việc) × công tính phụ cấp thử việc ÷ công chuẩn.
      // Phần chính thức trong tháng: theo tỷ lệ công còn lại (N − công thử việc) ÷ N.
      const offShare = att.paid.official > 0 && N > 0 ? Math.max(0, N - att.paid.probation) / N : 0;
      if (offShare) {
        kpiSalary += line('income', 'Thưởng KPI (chính thức)', kpiFull * offShare,
          `${formula} × ${+(N - att.paid.probation).toFixed(2)}/${N} công chính thức`);
      }
      kpiSalary += line('income', 'Thưởng KPI (thử việc)', N > 0 ? kpiFull * kpiProbRate * att.actual.probation / N : 0,
        `${formula} × ${pct(kpiProbRate)} KPI thử việc × ${att.actual.probation} công tính PC ÷ ${N} công chuẩn`);
    }
  }

  // Thưởng khác (6.5) và điều chỉnh (mục 8) — mỗi khoản có tên, lý do
  const adjSum = (kind) => adjustments.filter((a) => a.kind === kind)
    .reduce((s, a) => s + line(kind === 'bonus' ? 'income' : kind === 'deduction' ? 'deduction' : 'adjust',
      kind === 'arrears_plus' ? `Truy thu cộng: ${a.name}` : kind === 'arrears_minus' ? `Truy thu trừ: ${a.name}` : a.name,
      num(a.amount), a.note || 'nhập tay'), 0);
  const otherBonus = adjSum('bonus');

  const totalIncome = fixedSalary + allowanceTotal + kpiSalary + otherBonus;

  // 4. Khấu trừ (mục 7)
  // Tham gia BHXH / đoàn viên từ tháng nào thì kỳ lương từ tháng đó mới trừ (trống = mọi tháng)
  const fromOk = (m) => !m || month >= String(m).slice(0, 7);
  const siOn = !isContractor && employee.si_participant !== false && fromOk(employee.si_from_month);
  // Công đoàn chỉ trừ đoàn viên (đã chốt 2026-10-30)
  const unionOn = !isContractor && employee.union_member === true && fromOk(employee.union_from_month);
  const siEmployee = siOn ? line('deduction', 'BHXH/BHYT/BHTN (NLĐ)', S * P.si_employee_rate,
    `${fmt(S)} × ${pct(P.si_employee_rate)}`) : 0;
  const unionEmployee = unionOn ? line('deduction', 'Công đoàn', S * P.union_employee_rate,
    `${fmt(S)} × ${pct(P.union_employee_rate)}`) : 0;
  const siCompany = siOn ? S * P.si_company_rate : 0;
  const unionCompany = siOn ? S * P.union_company_rate : 0;

  const deps = num(employee.num_dependents);
  const familyDeduction = P.self_deduction + P.dependent_deduction * deps;
  const probEnd = employee.probation_end_date ? String(employee.probation_end_date).slice(0, 10) : null;
  const probationAtEnd = isContractor || (!!probEnd && probEnd >= config.lastDayOfMonth(month));

  let taxable;
  let tax;
  if (probationAtEnd) {
    taxable = totalIncome;
    tax = totalIncome >= P.probation_tax_threshold ? r(totalIncome * P.probation_tax_rate) : 0;
    line('deduction', isContractor ? 'Thuế TNCN (CTV/TTS, khấu trừ tại nguồn)' : 'Thuế TNCN (thử việc, khấu trừ tại nguồn)', tax,
      totalIncome >= P.probation_tax_threshold
        ? `${fmt(totalIncome)} × ${pct(P.probation_tax_rate)}`
        : `Tổng TN < ${fmt(P.probation_tax_threshold)} → 0`);
  } else {
    taxable = totalIncome - lunch - phoneActual - siEmployee - unionEmployee - familyDeduction;
    tax = progressiveTax(taxable, P.tax_brackets);
    line('deduction', 'Thuế TNCN', tax,
      `TN tính thuế = ${fmt(totalIncome)} − ăn trưa ${fmt(lunch)} − điện thoại ${fmt(phoneActual)}` +
        ` − BHXH ${fmt(siEmployee)} − công đoàn ${fmt(unionEmployee)}` +
        ` − giảm trừ ${fmt(familyDeduction)} (${deps} NPT) = ${fmt(Math.max(taxable, 0))} → lũy tiến`);
  }

  const otherDeduction = adjSum('deduction');
  const arrears = adjSum('arrears_plus') - adjSum('arrears_minus');

  // Thực nhận = Tổng thu nhập − Khấu trừ + Truy thu cộng − Truy thu trừ (mục 3)
  const netIncome = totalIncome - siEmployee - unionEmployee - tax;
  const finalReceived = netIncome - otherDeduction + arrears;

  return {
    employee_code: employee.employee_code,
    avatar_url: employee.avatar_url || null,
    company: employee.company || '',
    agreed_salary: num(b.agreed_salary) || null,
    base_salary: num(b.base_salary) || null,
    insurance_salary: S || null,
    allowance_phone: num(b.allowance_phone) || null,
    allowance_fuel: num(b.allowance_fuel) || null,
    allowance_attendance: num(b.allowance_attendance) || null,
    allowance_responsibility: num(b.allowance_responsibility) || null,
    allowance_meal_per_day: lunchRate || null,
    kpi_salary_target: kpiTarget || null,
    standard_workdays: N,
    paid_workdays: paidWorkdays,
    salary_by_workdays: fixedSalary,
    total_allowance: allowanceTotal,
    kpi_percent: kpiPercent,
    kpi_salary_actual: kpiSalary,
    business_bonus: otherBonus,
    incentive_bonus: 0,
    other_deduction: otherDeduction,
    total_bonus: kpiSalary + otherBonus,
    arrears,
    arrears_note: null,
    total_income: totalIncome,
    social_insurance_total: r(siEmployee + siCompany + unionEmployee + unionCompany),
    social_insurance_employee: siEmployee,
    union_fee_employee: unionEmployee,
    personal_income_tax: tax,
    net_income: netIncome,
    advance_paid: 0,
    final_received: finalReceived,
    company_cost: r(finalReceived + siEmployee + siCompany + unionEmployee + unionCompany + tax),
    source: 'computed',
    policy_id: policyId,
    calc_detail: {
      inputs: {
        standard_workdays: N,
        insurance_salary: S,
        baseline_month: b.month || null, // cơ cấu lương đang dùng (bản gần nhất ≤ kỳ lương)
        probation_end_date: probEnd,
        probation_rate: att.paid.probation > 0 ? probRate : null,
        paid_days: att.paid,
        actual_days: att.actual,
        num_dependents: deps,
        si_participant: siOn,
        union_member: unionOn,
        si_from_month: employee.si_from_month || null,
        union_from_month: employee.union_from_month || null,
        // cho file Excel bảng lương (công thức tái tạo đúng số web)
        fixed_base: B0,
        kpi_probation_rate: kpiProbRate,
        probation_at_end: probationAtEnd,
        lunch_rate: lunchRate,
        contractor: isContractor,
        allowance_probation_rate: allowanceProbRate,
      },
      params: P,
      kpi: { group: kpiGroup, score, percent_input: pctInput, applied_percent: kpiPercent, import_bonus: inp.import_bonus ?? null },
      lines,
      pending: [...pending],
      warnings: [...warnings],
    },
    // Thông tin hiển thị thêm cho màn preview (không lưu DB)
    _extra: {
      full_name: employee.full_name,
      avatar_url: employee.avatar_url || null,
      department: employee.department,
      num_dependents: deps,
      work_days: att.workDays,
      leave_days: att.leaveDays,
      unpaid_days: att.unpaidDays,
      meal_days: lunchDays,
      allowance_days: att.actual.official + att.actual.probation, // công tính phụ cấp = tổng công (chưa trừ giờ thiếu) − phép − lễ
      family_deduction: familyDeduction,
      taxable_income: r(taxable),
      has_probation: hasProbation,
      kpi_group: kpiGroup,
      kpi_score: score,
      kpi_percent_input: pctInput,
      import_bonus: inp.import_bonus ?? null,
      adjustments,
      has_attendance: Object.keys(days || {}).length > 0,
      employee_type: employee.employee_type || 'staff',
    },
  };
}

// Lấy bản ghi lương gần nhất (<= tháng tính) làm cơ cấu lương chuẩn của mỗi NV
// CTV/TTS chưa nhập lương cơ bản/BHXH trong cơ cấu: dùng mức lương tháng gần nhất ở bảng lương CTV
let ctvMonthly = {};
async function loadCtvMonthly(month) {
  const { rows } = await query(
    `SELECT DISTINCT ON (employee_code) employee_code, salary_monthly FROM contractor_salaries
     WHERE month <= $1 AND salary_monthly > 0 ORDER BY employee_code, month DESC`, [month]);
  ctvMonthly = Object.fromEntries(rows.map((r) => [r.employee_code, Number(r.salary_monthly)]));
}
function ctvBase(employee, b = {}) {
  if (employee.employee_type !== 'ctv' && employee.employee_type !== 'intern') return b;
  if (Number(b?.insurance_salary) || Number(b?.base_salary) || !ctvMonthly[employee.employee_code]) return b;
  return { ...(b || {}), base_salary: ctvMonthly[employee.employee_code] };
}

async function getBaselines(month) {
  await loadCtvMonthly(month);
  const { rows } = await query(
    `SELECT DISTINCT ON (employee_code) *
     FROM salary_records WHERE month <= $1
     ORDER BY employee_code, (source = 'baseline') DESC, month DESC`, // ưu tiên cơ cấu HCNS nhập, không lấy phiếu lương cũ
    [month]
  );
  return Object.fromEntries(rows.map((r) => [r.employee_code, r]));
}

function prevMonth(month, k = 1) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 - k, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

async function preview(month, { standardWorkdays } = {}) {
  // Cross-service: hồ sơ NV + phòng ban (employee-service), chấm công + thừa/thiếu (attendance-service).
  const [empList, baselines, attList, inputs, policy, period, adjs, deptList, hist, diffList] = await Promise.all([
    http.get('employee', '/internal/employees', { query: { status: 'active' } }),
    getBaselines(month),
    http.get('attendance', '/internal/records', { query: { month } }),
    query('SELECT * FROM payroll_inputs WHERE month = $1', [month]),
    config.getPolicyFor(month),
    config.getPeriod(month),
    query('SELECT * FROM payroll_adjustments WHERE month = $1 ORDER BY created_at', [month]),
    http.get('employee', '/internal/departments'),
    query('SELECT employee_code, month, kpi_score FROM payroll_inputs WHERE month IN ($1, $2)',
      [prevMonth(month, 1), prevMonth(month, 2)]),
    http.get('attendance', '/internal/diff', { query: { month } }),
  ]);

  // Chỉ tính lương nhân viên chính thức — CTV/TTS có bảng lương riêng (trước đây lọc trong SQL)
  const emps = (empList || []).filter((e) => ['staff', 'ctv', 'intern'].includes(e.employee_type));

  const attMap = Object.fromEntries((attList || []).map((a) => [a.employee_code, a.days]));
  const inputMap = Object.fromEntries(inputs.rows.map((i) => [i.employee_code, i]));
  const deptGroup = Object.fromEntries((deptList || []).map((d) => [d.name.toLowerCase(), d.kpi_group]));
  const adjMap = {};
  for (const a of adjs.rows) (adjMap[a.employee_code] ||= []).push(a);
  const histMap = {};
  for (const h of hist.rows) (histMap[h.employee_code] ||= {})[h.month] = h.kpi_score;
  // Công chuẩn ĐỒNG NHẤT: tham số gọi > kỳ lương > số ngày làm thực tế của tháng
  // (T2–T7 trừ CN). KHÔNG lấy theo cơ cấu lương từng NV để mọi người cùng mẫu số.
  const std = standardWorkdays || period.standard_workdays || workingDaysOfMonth(month);

  // Thừa/thiếu RÒNG trong tháng (bỏ ngày có phép/nghỉ, + diff_adjust) — attendance-service tính sẵn.
  const diffMap = Object.fromEntries((diffList || []).map((d) => [d.employee_code, Number(d.diff_minutes) || 0]));

  // Phòng ban tính công theo INPUT (Kho/CSKH…)
  const inputDepts = new Set((deptList || []).filter((d) => d.attendance_input)
    .map((d) => String(d.name).trim().toLowerCase()));

  return emps
    .map((employee) => {
      const code = employee.employee_code;
      const h = histMap[code] || {};
      return computeRow({
        employee,
        baseline: ctvBase(employee, baselines[code]),
        days: attMap[code] || {},
        input: inputMap[code],
        adjustments: adjMap[code] || [],
        kpiGroup: employee.kpi_group || deptGroup[(employee.department || '').toLowerCase()] || 'BO',
        kpiHistory: [kpiScore100(h[prevMonth(month, 1)]), kpiScore100(h[prevMonth(month, 2)])],
        params: policy.params,
        policyId: policy.id,
        month,
        standardWorkdays: std,
        diffMinutes: employee.auto_attendance ? 0 : diffMap[code] || 0, // miễn chấm công: không tính thừa/thiếu giờ
        inputBased: inputDepts.has(String(employee.department || '').trim().toLowerCase()),
      });
    })
    .sort((a, b) => a.employee_code.localeCompare(b.employee_code));
}

async function compute(month, options = {}, user) {
  await config.assertEditable(month);
  const rows = await preview(month, options);
  const toSave = rows
    .filter((r) => r._extra.has_attendance)
    // avatar_url chỉ để hiển thị (không có cột trong salary_records)
    .map(({ _extra, avatar_url, ...rest }) => ({ ...rest, calc_detail: JSON.stringify(rest.calc_detail), month }));

  if (!toSave.length) {
    const err = new Error(`Chưa có dữ liệu chấm công tháng ${month} — hãy chấm công trước khi tính lương`);
    err.status = 400;
    throw err;
  }

  const cols = Object.keys(toSave[0]);
  const updates = cols
    .filter((c) => !['employee_code', 'month', 'company'].includes(c))
    .map((c) => `${c} = EXCLUDED.${c}`)
    .join(', ');
  for (const row of toSave) {
    const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
    await query(
      `INSERT INTO salary_records (${cols.join(', ')}) VALUES (${placeholders})
       ON CONFLICT (employee_code, month, company) DO UPDATE SET ${updates}`,
      cols.map((c) => row[c])
    );
  }
  await config.log(month, 'compute', user, `Chốt bảng lương ${toSave.length} NV`);
  return { saved: toSave.length, month };
}

async function getInputs(month) {
  const { rows } = await query('SELECT * FROM payroll_inputs WHERE month = $1', [month]);
  return rows;
}

const numOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
const badRequest = (msg, errors) => Object.assign(new Error(msg), { status: 400, errors });

// Lưu KPI nhập tay: kpi_score (BO), kpi_percent (Ecom/TVBH, tỷ lệ), import_bonus (Kho/CSKH)
async function saveInputs(month, items) {
  await config.assertEditable(month);
  let saved = 0;
  for (const i of items || []) {
    if (!i.employee_code) continue;
    const vals = [i.kpi_score, i.kpi_percent, i.import_bonus].map(numOrNull);
    if (vals.some((v) => v !== null && (!Number.isFinite(v) || v < 0))) {
      throw badRequest(`Giá trị KPI không hợp lệ: ${i.employee_code}`);
    }
    await query(
      `INSERT INTO payroll_inputs (employee_code, month, kpi_score, kpi_percent, import_bonus)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (employee_code, month) DO UPDATE SET
         kpi_score = EXCLUDED.kpi_score, kpi_percent = EXCLUDED.kpi_percent, import_bonus = EXCLUDED.import_bonus`,
      [i.employee_code, month, ...vals]
    );
    saved += 1;
  }
  return { saved };
}

// ---- Thưởng khác / truy thu ± / khấu trừ — có lý do, người nhập, thời điểm (mục 6.5, 8) ----
const ADJ_KINDS = ['bonus', 'arrears_plus', 'arrears_minus', 'deduction'];

async function listAdjustments(month) {
  const { rows } = await query(
    `SELECT a.* FROM payroll_adjustments a WHERE a.month = $1 ORDER BY a.created_at DESC`, [month]);
  // full_name/avatar_url từ employee-service (trước đây LEFT JOIN employees)
  const emps = await http.get('employee', '/internal/employees');
  const empMap = Object.fromEntries((emps || []).map((e) => [e.employee_code, e]));
  return rows.map((a) => ({
    ...a,
    full_name: empMap[a.employee_code]?.full_name ?? null,
    avatar_url: empMap[a.employee_code]?.avatar_url ?? null,
  }));
}

async function addAdjustment(month, { employee_code, kind, name, amount, note }, user) {
  await config.assertEditable(month);
  const amt = Number(amount);
  if (!ADJ_KINDS.includes(kind)) throw badRequest('Loại khoản không hợp lệ');
  if (!(amt > 0)) throw badRequest('Số tiền phải lớn hơn 0');
  if (!(name || '').trim()) throw badRequest('Thiếu tên khoản');
  if (kind !== 'bonus' && !(note || '').trim()) throw badRequest('Truy thu/khấu trừ phải ghi lý do');
  // Kiểm tra NV tồn tại qua employee-service (trước đây SELECT 1 FROM employees)
  let exists = true;
  try {
    await http.get('employee', '/internal/employees/' + encodeURIComponent(employee_code));
  } catch (e) {
    if (e.status === 404 || e.business) exists = false;
    else throw e;
  }
  if (!exists) throw badRequest(`Không có nhân viên ${employee_code}`);
  const { rows } = await query(
    `INSERT INTO payroll_adjustments (month, employee_code, kind, name, amount, note, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [month, employee_code, kind, name.trim(), Math.round(amt), (note || '').trim() || null, user?.email || null]);
  return rows[0];
}

async function deleteAdjustment(id, user) {
  const { rows } = await query('SELECT * FROM payroll_adjustments WHERE id = $1', [id]);
  const a = rows[0];
  if (!a) return { deleted: 0 };
  await config.assertEditable(a.month);
  await query('DELETE FROM payroll_adjustments WHERE id = $1', [id]);
  await config.log(a.month, 'delete_adjustment', user,
    `Xóa "${a.name}" ${Math.round(a.amount).toLocaleString('vi-VN')}đ của ${a.employee_code} (nhập bởi ${a.created_by || '—'})`);
  return { deleted: 1 };
}

// ---- Import KPI / thưởng từ Excel (6.4, mục 8) ----
// Nhận diện cột theo tiêu đề: "Mã NV" (bắt buộc), "Điểm KPI", "Tỷ lệ KPI", "Thưởng".
// Dòng lỗi (mã không tồn tại, trùng mã, thiếu dữ liệu, sai số) → bỏ qua và báo lại; dòng đủ vẫn ghi. NV đã nghỉ vẫn nhận.
// Import lại cùng tháng: giá trị mới ghi đè giá trị cũ của NV có trong file.
function cellText(c) {
  const v = c?.value;
  if (v == null) return '';
  if (typeof v === 'object') return String(v.result ?? v.text ?? (v.richText || []).map((t) => t.text).join(''));
  return String(v);
}

function parseAmount(raw) {
  // "1.500.000" | "1,500,000" | "85%" | "0,85" → số
  let t = raw.replace(/[%\sđ]/gi, '');
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '');
  return Number(t.replace(',', '.'));
}

async function importKpi(month, buffer, fileName, user) {
  await config.assertEditable(month);
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw badRequest('File không có dữ liệu');

  let headerRow = 0;
  const cols = {};
  for (let r = 1; r <= Math.min(10, ws.rowCount) && !headerRow; r++) {
    ws.getRow(r).eachCell((cell, c) => {
      const t = cellText(cell).trim().toLowerCase();
      if (t.startsWith('mã')) cols.code = c;
      else if (t.includes('điểm')) cols.kpi_score = c;
      else if (t.includes('tỷ lệ')) cols.kpi_percent = c;
      else if (t.includes('thưởng')) cols.import_bonus = c;
    });
    if (cols.code) headerRow = r;
  }
  if (!headerRow) throw badRequest('Không tìm thấy cột "Mã NV" trong 10 dòng đầu');
  const valueCols = ['kpi_score', 'kpi_percent', 'import_bonus'].filter((k) => cols[k]);
  if (!valueCols.length) throw badRequest('File cần ít nhất một cột "Điểm KPI", "Tỷ lệ KPI" hoặc "Thưởng"');

  // Danh sách mã NV hợp lệ lấy từ employee-service (trước đây SELECT ... FROM employees)
  const empRows = await http.get('employee', '/internal/employees');
  const emps = Object.fromEntries((empRows || [])
    .map((e) => [String(e.employee_code).toLowerCase(), e]));
  const errors = [];
  const seen = new Map();
  const items = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const code = cellText(row.getCell(cols.code)).trim();
    const raw = Object.fromEntries(valueCols.map((k) => [k, cellText(row.getCell(cols[k])).trim()]));
    const hasValue = Object.values(raw).some((v) => v !== '');
    if (!code && !hasValue) continue;
    if (!code) { errors.push({ row: r, error: 'Thiếu mã nhân viên' }); continue; }
    const emp = emps[code.toLowerCase()];
    if (!emp) { errors.push({ row: r, code, error: 'Mã nhân viên không tồn tại' }); continue; }
    if (seen.has(code.toLowerCase())) {
      errors.push({ row: r, code, error: `Trùng mã với dòng ${seen.get(code.toLowerCase())}` });
      continue;
    }
    seen.set(code.toLowerCase(), r);
    if (!hasValue) { errors.push({ row: r, code, error: 'Thiếu dữ liệu KPI/thưởng' }); continue; }
    const item = { employee_code: emp.employee_code };
    const bad = valueCols.filter((k) => raw[k] !== '').find((k) => {
      const v = parseAmount(raw[k]);
      if (!Number.isFinite(v) || v < 0) return true;
      item[k] = k === 'kpi_percent' && v > 5 ? v / 100 : v; // chấp nhận 85 hoặc 0,85
      return false;
    });
    if (bad) { errors.push({ row: r, code, error: `Giá trị "${raw[bad]}" không hợp lệ` }); continue; }
    items.push(item);
  }
  if (!items.length) {
    throw badRequest(errors.length ? `File có ${errors.length} dòng lỗi, không có dòng hợp lệ nào` : 'File không có dòng dữ liệu nào', errors);
  }

  const imp = await query(
    'INSERT INTO kpi_imports (month, file_name, row_count, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
    [month, fileName || null, items.length, user?.email || null]);
  const importId = imp.rows[0].id;
  for (const it of items) {
    const set = valueCols.filter((k) => it[k] !== undefined);
    const colsSql = ['employee_code', 'month', 'import_id', ...set];
    await query(
      `INSERT INTO payroll_inputs (${colsSql.join(', ')}) VALUES (${colsSql.map((_, i) => `$${i + 1}`).join(', ')})
       ON CONFLICT (employee_code, month) DO UPDATE SET import_id = EXCLUDED.import_id
         ${set.map((k) => `, ${k} = EXCLUDED.${k}`).join('')}`,
      [it.employee_code, month, importId, ...set.map((k) => it[k])]);
  }
  await config.log(month, 'import_kpi', user,
    `Import ${items.length} dòng từ ${fileName || 'file Excel'}${errors.length ? `, bỏ qua ${errors.length} dòng lỗi` : ''}`);
  return { imported: items.length, import_id: importId, errors };
}

async function listImports(month) {
  const { rows } = await query('SELECT * FROM kpi_imports WHERE month = $1 ORDER BY created_at DESC', [month]);
  return rows;
}

module.exports = {
  preview, compute, getInputs, saveInputs, computeRow, countAttendance, progressiveTax, parseAmount,
  listAdjustments, addAdjustment, deleteAdjustment, importKpi, listImports,
};
