// Tải HĐLĐ (.docx) từ mẫu public/templates/hdld.docx, điền theo hồ sơ NV + hợp đồng + pháp nhân công ty.
import JSZip from 'jszip';
import { replaceText } from './docxFill';
import { saveBlob } from './exportExcel';

const BLANK = '……………';
const dmy = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
const money = (v) => Number(v || 0).toLocaleString('vi-VN');
const ascii = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

// Số HĐ: ddmmyy/HĐLĐ-<mã công ty>/<Tên + chữ đầu họ & đệm, in hoa không dấu>
// Nguyễn Văn A, 01/01/2026, ALPHA -> 010126/HĐLĐ-ALPHA/ANV
export function contractNumber(fullName, signDate, code) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  const last = parts.pop() || '';
  const tag = ascii(last + parts.map((p) => p[0]).join('')).toUpperCase();
  const [y, m, d] = String(signDate || '').slice(0, 10).split('-');
  return `${d || '..'}${m || '..'}${(y || '....').slice(2)}/HĐLĐ-${code}/${tag}`;
}

// Cơ cấu lương áp dụng tại ngày ký: bản cơ cấu mới nhất có tháng ≤ tháng ký (không có thì bản sớm nhất)
function structureAt(salaries = [], signDate) {
  const base = salaries.filter((s) => s.source === 'baseline').sort((a, b) => a.month.localeCompare(b.month));
  const m = String(signDate || '').slice(0, 7);
  return [...base].reverse().find((s) => !m || s.month <= m) || base[0] || salaries[0] || {};
}

const findLegal = (legal, company) => {
  const k = Object.keys(legal || {}).find((c) => c.toLowerCase() === String(company || '').toLowerCase());
  return (k && legal[k]) || {};
};

// Trả về { map, missing[] } — missing là các mục đang để trống để cảnh báo trước khi tải
export function contractData(emp, c, legal) {
  const company = c.company || emp.company;
  const L = findLegal(legal, company);
  const sign = c.sign_date || c.start_date;
  const s = structureAt(emp.salaries, sign);
  const indefinite = /không xác định/i.test(c.contract_type || '');
  const cc = Number(s.allowance_attendance) || 0;
  const tn = Number(s.allowance_responsibility) || 0;
  const pc = [cc && `Phụ cấp chuyên cần: ${money(cc)} đồng/ tháng`, tn && `Phụ cấp trách nhiệm: ${money(tn)} đồng/ tháng`].filter(Boolean);
  const [y, m, d] = String(sign || '').slice(0, 10).split('-');
  const missing = [];
  const need = (label, v) => { if (v === undefined || v === null || String(v).trim() === '') { missing.push(label); return BLANK; } return String(v); };
  const map = {
    '{ten_cty}': need(`Tên pháp nhân ${company}`, L.legal_name),
    '{ten_cty_ngan}': L.short_name || L.legal_name || BLANK,
    '{so_hd}': contractNumber(emp.full_name, sign, L.contract_code || company || ''),
    '{ky_dd}': need('Ngày ký', d), '{ky_mm}': m || BLANK, '{ky_yyyy}': y || BLANK,
    '{mst}': need(`MST ${company}`, L.tax_code),
    '{dia_chi_cty}': need(`Địa chỉ trụ sở ${company}`, L.address),
    '{dai_dien}': need(`Người đại diện ${company}`, L.representative),
    '{chuc_vu_dd}': need(`Chức vụ người đại diện ${company}`, L.rep_title),
    '{uy_quyen}': L.authorization_no ? `(Theo giấy ủy quyền số ${L.authorization_no})` : '',
    '{ong_ba}': emp.gender === 'Nữ' ? 'Bà' : emp.gender === 'Nam' ? 'Ông' : 'Ông/Bà',
    '{TEN_NV}': String(emp.full_name || '').toUpperCase(),
    '{ngay_sinh}': need('Ngày sinh', dmy(emp.birth_date)),
    '{cccd}': need('Số CCCD', emp.id_number),
    '{dia_chi_nv}': need('Địa chỉ thường trú', emp.permanent_address),
    '{dien_thoai}': need('Điện thoại', emp.phone),
    '{email}': need('Email', emp.email),
    '{loai_hd}': indefinite ? 'Không xác định thời hạn' : 'Xác định thời hạn',
    '{tu_ngay}': need('Ngày bắt đầu', dmy(c.start_date)),
    '{den_ngay}': indefinite ? '' : ` đến ngày ${need('Ngày kết thúc', dmy(c.end_date))}`,
    '{chuc_danh}': need('Chức danh', emp.position),
    '{bo_phan}': need('Bộ phận', emp.department),
    '{quan_ly}': need('Quản lý trực tiếp', emp.direct_manager),
    '{dia_diem}': need(`Địa điểm làm việc ${company}`, L.work_address),
    '{luong_cb}': need('Lương cơ bản', s.base_salary && money(s.base_salary)),
    '{phu_cap}': pc.length ? `${pc.join('; ')}.` : 'Không có.',
    '{kpi}': money(s.kpi_salary_target),
    '{an_ca}': money(s.allowance_meal_per_day),
    '{dt}': money(s.allowance_phone), '{xang}': money(s.allowance_fuel), '{cc}': money(cc),
    '{stk}': need('Số tài khoản', emp.bank_account),
    '{ten_tk}': emp.bank_holder || String(emp.full_name || '').toUpperCase(),
    '{ngan_hang}': need('Ngân hàng', emp.bank_name),
    '{hieu_luc}': dmy(sign) || BLANK,
  };
  return { map, missing, fileName: `HDLD ${ascii(emp.full_name || '')} ${d || ''}${m || ''}${(y || '').slice(2)}.docx` };
}

export async function downloadContract(emp, c, legal) {
  const { map, fileName } = contractData(emp, c, legal);
  const res = await fetch('/templates/hdld.docx');
  if (!res.ok) throw new Error('Không tải được mẫu HĐLĐ');
  const zip = await JSZip.loadAsync(await res.arrayBuffer());
  const xml = await zip.file('word/document.xml').async('string');
  zip.file('word/document.xml', replaceText(xml, map));
  const blob = await zip.generateAsync({
    type: 'blob', compression: 'DEFLATE',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  saveBlob(blob, fileName);
}
