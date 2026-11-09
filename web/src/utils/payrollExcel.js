// Xuất BẢNG LƯƠNG theo mẫu bảng lương HCNS (file "GUi Huy"): đủ các trường, mỗi ô tính toán là CÔNG THỨC
// Excel tái tạo đúng cách web tính (calc_detail). Mỗi cột khai báo 2 mặt cùng chỗ: f = công thức Excel,
// calc = cùng phép tính bằng JS (để ghi sẵn kết quả + tự kiểm). Cột cuối "Chênh với web" phải = 0.
import { saveBlob } from './exportExcel';

const BRAND = 'FF264186';
const thin = { style: 'thin', color: { argb: 'FFD5DAE8' } };
const border = { top: thin, left: thin, bottom: thin, right: thin };
const R = Math.round;
const n = (v) => Number(v) || 0;
const colName = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const dmy = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');

// Thuế lũy tiến dạng "TN × thuế suất − số trừ nhanh" từ biểu thuế chính sách
function taxSteps(brackets) {
  const steps = []; let prev = 0; let acc = 0;
  for (const [cap, rate] of brackets) {
    steps.push({ cap, rate, minus: R(prev * rate - acc) });
    if (cap == null) break;
    acc += (cap - prev) * rate; prev = cap;
  }
  return steps;
}

export async function exportPayrollSheet({ rows, month, employees = [], company = '' }) {
  const ExcelJS = (await import('exceljs')).default;
  const emp = Object.fromEntries(employees.map((e) => [e.employee_code, e]));
  const P = rows[0]?.calc_detail?.params || {};
  const steps = taxSteps(P.tax_brackets || [[10000000, 0.05], [30000000, 0.1], [60000000, 0.2], [100000000, 0.3], [null, 0.35]]);
  const self = n(P.self_deduction || 15500000), dep = n(P.dependent_deduction || 6200000);
  const siEmp = n(P.si_employee_rate || 0.105), siCo = n(P.si_company_rate || 0.215);
  const unEmp = n(P.union_employee_rate || 0.005), unCo = n(P.union_company_rate || 0.02);
  const tvTax = n(P.probation_tax_rate || 0.1), tvMin = n(P.probation_tax_threshold);

  // d = dữ liệu 1 dòng (đầu vào lấy từ calc_detail của web)
  const data = rows.map((r) => {
    const cd = r.calc_detail || {}; const inp = cd.inputs || {}; const e = emp[r.employee_code] || {};
    const paid = inp.paid_days || {}; const act = inp.actual_days || {};
    const hasTV = n(paid.probation) > 0 || n(act.probation) > 0;
    return {
      r, e, cd, inp,
      code: r.employee_code, name: r._extra?.full_name || e.full_name || '', dept: r._extra?.department || e.department || '',
      pos: e.position || '', company: r.company || e.company || '',
      type: inp.contractor ? 'CTV/TTS' : inp.probation_at_end ? 'Thử việc' : hasTV ? 'TV → Chính thức' : 'Chính thức',
      join: dmy(e.join_date), tvEnd: dmy(inp.probation_end_date),
      L: hasTV ? n(inp.probation_rate ?? P.default_probation_rate) : '', K: hasTV ? n(inp.kpi_probation_rate) : '',
      Lpc: hasTV ? n(inp.allowance_probation_rate ?? 1) : '',
      base: n(r.base_salary), bhxh: n(r.insurance_salary), lunch: n(inp.lunch_rate ?? r.allowance_meal_per_day),
      phone: n(r.allowance_phone), fuel: n(r.allowance_fuel), cc: n(r.allowance_attendance), tn: n(r.allowance_responsibility),
      si: inp.si_participant === false ? 'Không' : 'Có', un: inp.union_member ? 'Có' : 'Không',
      score: cd.kpi?.score ?? '', target: n(r.kpi_salary_target), pct: cd.kpi?.group === 'IMPORT' ? '' : n(cd.kpi?.applied_percent ?? 1),
      grp: cd.kpi?.group || '', Y: n(r.standard_workdays), W: n(r.paid_workdays), X: n(paid.probation),
      AA: n(act.official) + n(act.probation), Z: n(act.probation), Xo: n(paid.official),
      imp: cd.kpi?.group === 'IMPORT' ? n(r.kpi_salary_actual) : 0, other: n(r.business_bonus),
      npt: n(inp.num_dependents ?? r._extra?.num_dependents), odd: n(r.other_deduction), arr: n(r.arrears),
      web: n(r.final_received),
    };
  });

  // Cột: [key, nhóm, tiêu đề, độ rộng, định dạng, giá trị | {f, calc}, ghi chú công thức (dòng 3)]
  const C = [];
  const col = (key, group, head, w, fmt, src, note) => C.push({ key, group, head, w, fmt, src, note });
  const v = (k) => (d) => d[k];
  col('stt', 'THÔNG TIN', 'STT', 5, 'int', (d, i) => i + 1);
  col('code', 'THÔNG TIN', 'MÃ NV', 17, 'text', v('code'));
  col('name', 'THÔNG TIN', 'HỌ VÀ TÊN', 24, 'text', v('name'));
  col('dept', 'THÔNG TIN', 'BỘ PHẬN', 16, 'text', v('dept'));
  col('pos', 'THÔNG TIN', 'CHỨC DANH', 22, 'text', v('pos'));
  col('company', 'THÔNG TIN', 'CÔNG TY', 11, 'text', v('company'));
  col('type', 'THÔNG TIN', 'LOẠI HĐ (trong tháng)', 14, 'text', v('type'), 'Thử việc (tới cuối tháng) / CTV/TTS: thuế khấu trừ 10%, không BHXH với CTV/TTS');
  col('join', 'THÔNG TIN', 'NGÀY VÀO', 11, 'text', v('join'));
  col('tvEnd', 'THÔNG TIN', 'NGÀY KẾT THÚC THỬ VIỆC', 12, 'text', v('tvEnd'));
  col('L', 'TỶ LỆ THỬ VIỆC', '% lương thử việc', 9, 'pct', v('L'));
  col('K', 'TỶ LỆ THỬ VIỆC', '% KPI thử việc', 9, 'pct', v('K'), 'Hồ sơ NV; trống = % lương thử việc');
  col('Lpc', 'TỶ LỆ THỬ VIỆC', '% phụ cấp thử việc', 9, 'pct', v('Lpc'), 'ĐT, xăng, chuyên cần ngày thử việc');
  col('base', 'CƠ CẤU LƯƠNG', 'LƯƠNG CƠ BẢN', 12, 'vnd', v('base'));
  col('bhxh', 'CƠ CẤU LƯƠNG', 'LƯƠNG ĐÓNG BHXH', 12, 'vnd', v('bhxh'));
  col('lunch', 'CƠ CẤU LƯƠNG', 'PC ĂN TRƯA / NGÀY', 10, 'vnd', v('lunch'));
  col('phone', 'CƠ CẤU LƯƠNG', 'PC ĐIỆN THOẠI', 10, 'vnd', v('phone'));
  col('fuel', 'CƠ CẤU LƯƠNG', 'PC XĂNG XE', 10, 'vnd', v('fuel'));
  col('cc', 'CƠ CẤU LƯƠNG', 'PC CHUYÊN CẦN', 10, 'vnd', v('cc'));
  col('tn', 'CƠ CẤU LƯƠNG', 'PC TRÁCH NHIỆM', 10, 'vnd', v('tn'));
  col('si', 'CƠ CẤU LƯƠNG', 'Đóng BHXH', 7, 'text', v('si'));
  col('un', 'CƠ CẤU LƯƠNG', 'Đoàn viên', 7, 'text', v('un'));
  col('score', 'LƯƠNG KPI', 'Điểm KPI', 7, 'num', v('score'));
  col('target', 'LƯƠNG KPI', 'Mức thưởng KPI', 12, 'vnd', v('target'));
  col('Y', 'CÔNG', 'Công chuẩn', 7, 'num', v('Y'));
  col('W', 'CÔNG', 'Công tính lương', 8, 'num', v('W'), 'Công có lương ± thừa/thiếu giờ (tối đa = công chuẩn)');
  col('X', 'CÔNG', 'trong đó thử việc', 8, 'num', v('X'));
  col('Xo', 'CÔNG', 'Công chính thức (theo mã ngày)', 8, 'num', v('Xo'), 'Chưa ± giờ; > 0 thì có phần KPI chính thức');
  col('AA', 'CÔNG', 'Công tính phụ cấp', 8, 'num', v('AA'), '= Công (chưa trừ giờ thiếu) − Lễ − Phép − NB');
  col('Z', 'CÔNG', 'trong đó thử việc', 8, 'num', v('Z'));

  const c = (k, row) => `${colName(C.findIndex((x) => x.key === k))}${row}`;
  const ifTV = (k, row, d) => (d.X || d.Z ? c(k, row) : '0');
  col('B0', 'LƯƠNG', 'Căn cứ lương cố định', 12, 'vnd', {
    f: (row) => `${c('bhxh', row)}+IF(${c('bhxh', row)}<${c('base', row)}+${c('tn', row)},${c('tn', row)},0)`,
    calc: (d) => d.bhxh + (d.tn && d.bhxh < d.base + d.tn ? d.tn : 0),
  }, '= Lương đóng BHXH (đã gồm PC trách nhiệm; chưa gồm thì cộng thêm)');
  col('AB', 'LƯƠNG', 'LƯƠNG THEO NGÀY CÔNG', 13, 'vnd', {
    f: (row, d) => `ROUND(${c('B0', row)}/${c('Y', row)}*(${c('W', row)}-${c('X', row)}),0)+ROUND(${c('B0', row)}/${c('Y', row)}*${c('X', row)}*${ifTV('L', row, d)},0)`,
    calc: (d, x) => (d.Y ? R(x.B0 / d.Y * (d.W - d.X)) + R(x.B0 / d.Y * d.X * (d.L || 0)) : 0),
  }, '= Căn cứ ÷ Công chuẩn × Công chính thức + Căn cứ ÷ Công chuẩn × Công thử việc × % thử việc');
  col('AC', 'LƯƠNG KPI', '% KPI thực đạt', 8, 'pct', v('pct'), 'BO: theo bậc điểm · Ecom/TVBH: % nhập · Kho/CSKH: import');
  col('AD', 'LƯƠNG KPI', 'Lương KPI thực tế', 13, 'vnd', {
    f: (row, d) => {
      if (d.grp === 'IMPORT' || !d.target) return '0';
      const full = `${c('target', row)}*${c('AC', row)}`;
      if (!d.X && !d.Z) return `ROUND(${full},0)`;
      // phần chính thức chỉ khi tháng đã có ngày công chính thức (theo mã ngày, như web)
      return `IF(${c('Xo', row)}>0,ROUND(${full}*(${c('Y', row)}-${c('X', row)})/${c('Y', row)},0),0)+ROUND(${full}*${c('K', row)}*${c('Z', row)}/${c('Y', row)},0)`;
    },
    calc: (d) => {
      if (d.grp === 'IMPORT' || !d.target) return 0;
      const full = d.target * d.pct;
      if (!d.X && !d.Z) return R(full);
      return (d.Xo > 0 ? R(full * (d.Y - d.X) / d.Y) : 0) + R(full * d.K * d.Z / d.Y);
    },
  }, 'Chính thức = Mức × % · Thử việc = Mức × % × % KPI TV × Công tính PC TV ÷ Công chuẩn');
  col('AE', 'LƯƠNG KPI', 'Thưởng tháng (Kho/CSKH import)', 12, 'vnd', v('imp'));
  col('AF', 'LƯƠNG KPI', 'Thưởng khác / khuyến khích', 12, 'vnd', v('other'));
  col('AG', 'LƯƠNG KPI', 'TỔNG THƯỞNG', 13, 'vnd', {
    f: (row) => `SUM(${c('AD', row)}:${c('AF', row)})`, calc: (d, x) => x.AD + d.imp + d.other,
  });
  const pcF = (k) => ({
    f: (row, d) => `ROUND(${c(k, row)}/${c('Y', row)}*(${c('AA', row)}-${c('Z', row)}),0)+ROUND(${c(k, row)}/${c('Y', row)}*${c('Z', row)}*${ifTV('Lpc', row, d)},0)`,
    calc: (d) => (d.Y ? R(d[k] / d.Y * (d.AA - d.Z)) + R(d[k] / d.Y * d.Z * (d.Lpc || 0)) : 0),
  });
  col('AH', 'PHỤ CẤP', 'PC ĂN TRƯA', 11, 'vnd', {
    f: (row) => `ROUND(${c('lunch', row)}*${c('AA', row)},0)`, calc: (d) => R(d.lunch * (d.AA - d.Z)) + R(d.lunch * d.Z),
  }, '= Đơn giá × Công tính PC (không nhân % thử việc)');
  col('AI', 'PHỤ CẤP', 'PC ĐIỆN THOẠI', 11, 'vnd', pcF('phone'), '= Mức ÷ Công chuẩn × Công tính PC (ngày TV × %)');
  col('AJ', 'PHỤ CẤP', 'PC XĂNG XE', 11, 'vnd', pcF('fuel'));
  col('AK', 'PHỤ CẤP', 'PC CHUYÊN CẦN', 11, 'vnd', pcF('cc'));
  col('AL', 'PHỤ CẤP', 'TỔNG PHỤ CẤP', 12, 'vnd', {
    f: (row) => `SUM(${c('AH', row)}:${c('AK', row)})`, calc: (d, x) => x.AH + x.AI + x.AJ + x.AK,
  });
  col('AM', 'TỔNG', 'TỔNG THU NHẬP', 14, 'vnd', {
    f: (row) => `${c('AB', row)}+${c('AL', row)}+${c('AG', row)}`, calc: (d, x) => x.AB + x.AL + x.AG,
  });
  const siCol = (k, head, rate, emp) => col(k, emp ? 'BHXH NLĐ CHỊU' : 'BHXH CÔNG TY CHỊU', head, 10, 'vnd', {
    f: (row) => `IF(${c('si', row)}="Có",${emp ? 'ROUND(' : ''}${c('bhxh', row)}*${rate}${emp ? ',0)' : ''},0)`,
    calc: (d) => (d.si === 'Có' ? (emp ? R(d.bhxh * rate) : d.bhxh * rate) : 0),
  });
  siCol('AQ', `Tổng ${+(siCo * 100).toFixed(2)}%`, siCo, false);
  siCol('AU', `Tổng ${+(siEmp * 100).toFixed(2)}%`, siEmp, true);
  col('AW', 'ĐOÀN PHÍ', `Công ty ${+(unCo * 100).toFixed(2)}%`, 10, 'vnd', {
    f: (row) => `IF(${c('si', row)}="Có",${c('bhxh', row)}*${unCo},0)`, calc: (d) => (d.si === 'Có' ? d.bhxh * unCo : 0),
  });
  col('AX', 'ĐOÀN PHÍ', `NLĐ ${+(unEmp * 100).toFixed(2)}% (đoàn viên)`, 10, 'vnd', {
    f: (row) => `IF(${c('un', row)}="Có",ROUND(${c('bhxh', row)}*${unEmp},0),0)`, calc: (d) => (d.un === 'Có' ? R(d.bhxh * unEmp) : 0),
  });
  col('npt', 'THUẾ TNCN', 'Số người phụ thuộc', 7, 'int', v('npt'));
  col('AZ', 'THUẾ TNCN', 'Giảm trừ gia cảnh', 12, 'vnd', {
    f: (row) => `${self}+${c('npt', row)}*${dep}`, calc: (d) => self + d.npt * dep,
  });
  col('BA', 'THUẾ TNCN', 'Thu nhập chịu thuế', 13, 'vnd', {
    f: (row) => `${c('AM', row)}-${c('AH', row)}-${c('AI', row)}`, calc: (d, x) => x.AM - x.AH - x.AI,
  }, '= Tổng TN − ăn trưa − điện thoại');
  col('BB', 'THUẾ TNCN', 'Thu nhập tính thuế', 13, 'vnd', {
    f: (row) => `IF(OR(${c('type', row)}="Thử việc",${c('type', row)}="CTV/TTS"),${c('AM', row)},MAX(0,${c('BA', row)}-${c('AU', row)}-${c('AX', row)}-${c('AZ', row)}))`,
    calc: (d, x) => (d.type === 'Thử việc' || d.type === 'CTV/TTS' ? x.AM : Math.max(0, x.BA - x.AU - x.AX - x.AZ)),
  }, 'Chính thức = TN chịu thuế − BHXH − đoàn phí − giảm trừ · Thử việc, CTV/TTS = Tổng TN');
  const prog = (b) => steps.slice(0, -1).reduceRight((acc, s) => `IF(${b}<=${s.cap},ROUND(${b}*${s.rate}${s.minus ? `-${s.minus}` : ''},0),${acc})`,
    `ROUND(${b}*${steps[steps.length - 1].rate}-${steps[steps.length - 1].minus},0)`);
  col('BC', 'THUẾ TNCN', 'THUẾ TNCN', 12, 'vnd', {
    f: (row) => `IF(OR(${c('type', row)}="Thử việc",${c('type', row)}="CTV/TTS"),IF(${c('AM', row)}>=${tvMin},ROUND(${c('AM', row)}*${tvTax},0),0),IF(${c('BB', row)}<=0,0,${prog(c('BB', row))}))`,
    calc: (d, x) => {
      if (d.type === 'Thử việc' || d.type === 'CTV/TTS') return x.AM >= tvMin ? R(x.AM * tvTax) : 0;
      const b = x.BB; if (b <= 0) return 0;
      const s = steps.find((t) => t.cap == null || b <= t.cap);
      return R(b * s.rate - s.minus);
    },
  }, 'Chính thức: lũy tiến 5 bậc · Thử việc, CTV/TTS: 10% Tổng TN');
  col('BD', 'THỰC LĨNH', 'THU NHẬP NET', 13, 'vnd', {
    f: (row) => `${c('AM', row)}-${c('AU', row)}-${c('AX', row)}-${c('BC', row)}`, calc: (d, x) => x.AM - x.AU - x.AX - x.BC,
  });
  col('odd', 'THỰC LĨNH', 'Khấu trừ khác', 11, 'vnd', v('odd'));
  col('arr', 'THỰC LĨNH', 'Truy thu / hỗ trợ ±', 11, 'vnd', v('arr'));
  col('BG', 'THỰC LĨNH', 'LƯƠNG THỰC LĨNH', 14, 'vnd', {
    f: (row) => `ROUND(${c('BD', row)}-${c('odd', row)}+${c('arr', row)},0)`, calc: (d, x) => R(x.BD - d.odd + d.arr),
  });
  col('BH', 'THỰC LĨNH', 'CHI PHÍ CÔNG TY', 14, 'vnd', {
    f: (row) => `${c('BG', row)}+${c('AU', row)}+${c('AQ', row)}+${c('AX', row)}+${c('AW', row)}+${c('BC', row)}`,
    calc: (d, x) => x.BG + x.AU + x.AQ + x.AX + x.AW + x.BC,
  });
  col('stk', 'NGÂN HÀNG', 'SỐ TÀI KHOẢN', 16, 'text', (d) => d.e.bank_account || '');
  col('bank', 'NGÂN HÀNG', 'NGÂN HÀNG', 14, 'text', (d) => d.e.bank_name || '');
  col('mail', 'NGÂN HÀNG', 'Email', 20, 'text', (d) => d.e.email || '');
  col('web', 'ĐỐI CHIẾU', 'Thực lĩnh trên web', 13, 'vnd', v('web'));
  col('diff', 'ĐỐI CHIẾU', 'Chênh với web (phải = 0)', 10, 'vnd', {
    f: (row) => `${c('BG', row)}-${c('web', row)}`, calc: (d, x) => x.BG - d.web,
  });

  // ---- Ghi file ----
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`Bảng lương ${month}`, { views: [{ state: 'frozen', xSplit: 3, ySplit: 6 }] });
  const nC = C.length;
  const [yy, mm] = month.split('-');
  ws.mergeCells(1, 1, 1, 8); ws.getCell(1, 1).value = company ? `CÔNG TY ${company}` : 'DEMO';
  ws.getCell(1, 1).font = { bold: true, color: { argb: BRAND } };
  ws.mergeCells(2, 1, 2, 8); ws.getCell(2, 1).value = `BẢNG LƯƠNG THÁNG ${mm}/${yy}`;
  ws.getCell(2, 1).font = { bold: true, size: 15, color: { argb: BRAND } };
  ws.getCell(2, 10).value = `Xuất từ Demo HCNS ${new Date().toLocaleString('vi-VN')} · ô có công thức tính như web; cột cuối "Chênh với web" = 0 là khớp`;
  ws.getCell(2, 10).font = { italic: true, size: 9, color: { argb: 'FF7D8499' } };
  // dòng 3: diễn giải công thức (như dòng 3 file HCNS)
  C.forEach((x, i) => { if (x.note) { const cell = ws.getCell(3, i + 1); cell.value = x.note; cell.font = { italic: true, size: 8, color: { argb: 'FF7D8499' } }; cell.alignment = { wrapText: true, vertical: 'top' }; } });
  ws.getRow(3).height = 64;
  // dòng 5: nhóm cột (gộp ô) · dòng 6: tiêu đề
  let s0 = 0;
  for (let i = 1; i <= nC; i++) {
    if (i === nC || C[i].group !== C[s0].group) {
      if (i - 1 > s0) ws.mergeCells(5, s0 + 1, 5, i);
      const g = ws.getCell(5, s0 + 1); g.value = C[s0].group;
      s0 = i;
    }
  }
  C.forEach((x, i) => {
    for (const r of [5, 6]) {
      const cell = ws.getCell(r, i + 1);
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: r === 5 ? 9 : 10 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: r === 5 ? 'FF1B2F63' : BRAND } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = border;
    }
    ws.getCell(6, i + 1).value = x.head;
    ws.getColumn(i + 1).width = x.w;
  });
  ws.getRow(6).height = 42;

  const first = 7;
  data.forEach((d, i) => {
    const row = first + i; const x = {};
    C.forEach((cdef, j) => {
      const cell = ws.getCell(row, j + 1);
      if (typeof cdef.src === 'function') {
        const val = cdef.src(d, i); x[cdef.key] = val; cell.value = val === '' ? null : val;
      } else {
        const res = cdef.src.calc(d, x); x[cdef.key] = res;
        cell.value = { formula: cdef.src.f(row, d), result: res };
      }
      cell.border = border;
      if (cdef.fmt === 'vnd') cell.numFmt = '#,##0';
      else if (cdef.fmt === 'pct') cell.numFmt = '0.##%';
      else if (cdef.fmt === 'num') cell.numFmt = '#,##0.##';
    });
    d.check = x.diff;
    if (i % 2) ws.getRow(row).eachCell((cell) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F8FC' } }; });
  });
  // dòng tổng
  const last = first + data.length - 1;
  const tr = last + 1;
  ws.getCell(tr, 3).value = `TỔNG (${data.length} người)`;
  C.forEach((cdef, j) => {
    const cell = ws.getCell(tr, j + 1);
    cell.font = { bold: true }; cell.border = border;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FB' } };
    if (cdef.fmt === 'vnd' && data.length) {
      const L = colName(j);
      cell.value = { formula: `SUM(${L}${first}:${L}${last})` }; cell.numFmt = '#,##0';
    }
  });
  ws.autoFilter = { from: { row: 6, column: 1 }, to: { row: Math.max(6, last), column: nC } };

  const buf = await wb.xlsx.writeBuffer();
  saveBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `bang-luong-${month}${company ? `-${company}` : ''}.xlsx`);
  return { mismatches: data.filter((d) => d.check !== 0).map((d) => ({ code: d.code, name: d.name, diff: d.check })) };
}
