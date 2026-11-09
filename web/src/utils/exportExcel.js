/**
 * Xuất Excel bản đẹp theo nhận diện Demo:
 * tiêu đề màu thương hiệu, header nền chàm chữ trắng, kẻ ô, zebra,
 * dòng tổng, đóng băng header, autofilter, định dạng tiền VND.
 *
 * exportExcel({
 *   fileName: 'bang-luong-2026-07',
 *   sheets: [{
 *     name, title, subtitle,
 *     columns: [{ header, key, width, fmt: 'vnd'|'num'|'pct'|'date'|'text' }],
 *     rows: [...],
 *     totals: ['total_income', ...],   // các cột cần cộng tổng
 *   }],
 * })
 */

const BRAND = 'FF264186';
const BRAND_WASH = 'FFEEF2FB';
const ZEBRA = 'FFF7F8FC';
const GRID = 'FFD5DAE8';
const MUTED = 'FF7D8499';

const thin = { style: 'thin', color: { argb: GRID } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

function applyFmt(cell, col) {
  switch (col.fmt) {
    case 'vnd':
      cell.numFmt = '#,##0';
      cell.alignment = { horizontal: 'right' };
      break;
    case 'num':
      cell.numFmt = '#,##0.###';
      cell.alignment = { horizontal: 'right' };
      break;
    case 'pct':
      cell.numFmt = '0%';
      cell.alignment = { horizontal: 'right' };
      break;
    case 'date':
      cell.numFmt = 'dd/mm/yyyy';
      cell.alignment = { horizontal: 'center' };
      break;
    default:
      cell.alignment = { horizontal: 'left', wrapText: !!col.wrap };
  }
}

function addSheet(wb, { name, title, subtitle, columns, rows, totals }) {
  const ws = wb.addWorksheet((name || 'Dữ liệu').slice(0, 31));
  const nCols = columns.length;
  let headerRow = 1;

  if (title) {
    ws.mergeCells(1, 1, 1, nCols);
    const t = ws.getCell(1, 1);
    t.value = title;
    t.font = { bold: true, size: 14, color: { argb: BRAND } };
    ws.getRow(1).height = 24;
    ws.mergeCells(2, 1, 2, nCols);
    const st = ws.getCell(2, 1);
    st.value = subtitle || `Xuất từ Demo HCNS · ${new Date().toLocaleString('vi-VN')}`;
    st.font = { italic: true, size: 10, color: { argb: MUTED } };
    headerRow = 4;
  }

  columns.forEach((col, i) => {
    ws.getColumn(i + 1).width = col.width || 16;
  });

  const hr = ws.getRow(headerRow);
  hr.height = 22;
  columns.forEach((col, i) => {
    const c = hr.getCell(i + 1);
    c.value = col.header;
    c.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } };
    c.alignment = {
      vertical: 'middle',
      horizontal: ['vnd', 'num', 'pct'].includes(col.fmt) ? 'right' : 'left',
      wrapText: true,
    };
    c.border = border;
  });

  rows.forEach((r, ri) => {
    const row = ws.getRow(headerRow + 1 + ri);
    columns.forEach((col, i) => {
      const c = row.getCell(i + 1);
      let v = col.value ? col.value(r) : r[col.key];
      if (col.fmt === 'date' && v) v = new Date(v);
      if (['vnd', 'num', 'pct'].includes(col.fmt) && v != null && v !== '') {
        const n = Number(v);
        if (!Number.isNaN(n)) v = n; // giữ nguyên chuỗi nếu không phải số
      }
      c.value = v ?? '';
      applyFmt(c, col);
      c.font = { size: 10 };
      if (ri % 2 === 1) {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA } };
      }
      c.border = border;
    });
  });

  if (totals?.length && rows.length) {
    const tr = ws.getRow(headerRow + 1 + rows.length);
    tr.height = 20;
    columns.forEach((col, i) => {
      const c = tr.getCell(i + 1);
      if (i === 0) c.value = `TỔNG (${rows.length})`;
      else if (totals.includes(col.key)) {
        c.value = rows.reduce((a, r) => a + (Number(col.value ? col.value(r) : r[col.key]) || 0), 0);
        applyFmt(c, col);
      }
      c.font = { bold: true, size: 10, color: { argb: BRAND } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_WASH } };
      c.border = { ...border, top: { style: 'double', color: { argb: BRAND } } };
    });
  }

  ws.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: headerRow, column: nCols },
  };
  ws.views = [{ state: 'frozen', ySplit: headerRow }];
}

export async function exportExcel({ fileName, sheets }) {
  // Lazy-load exceljs: chỉ tải khi người dùng bấm xuất, giữ trang nhẹ
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Demo HCNS';
  wb.created = new Date();
  sheets.filter((s) => s && s.columns?.length).forEach((s) => addSheet(wb, s));
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  saveBlob(blob, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

// Tải blob về máy. Gắn <a> vào DOM + thu hồi URL sau: thu hồi ngay làm hỏng tải khi trình duyệt hỏi nơi lưu file
export function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
