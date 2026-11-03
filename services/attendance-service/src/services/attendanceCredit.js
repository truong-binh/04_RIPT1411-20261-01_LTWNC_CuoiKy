/**
 * Tính công từ 1 mã ngày. Hỗ trợ mã GHÉP 2 nửa buổi bằng dấu '+':
 *   X, P, KL, CT, L (cả ngày) · X/2, P/2, KL/2, CT/2 (nửa buổi)
 *   P/2+X/2 = nửa phép + nửa làm = 1 công · CT/2+X/2 = nửa công tác + nửa làm ...
 * Trả về số công từng loại trong ngày.
 *   work  : đi làm (chấm công)         -> tính lương
 *   leave : nghỉ phép năm (P)          -> trừ quỹ phép, tính lương
 *   unpaid: nghỉ không lương (KL)      -> KHÔNG tính lương
 *   trip  : công tác (CT)              -> tính đủ công như đi làm
 *   holiday: nghỉ lễ (L)               -> tính lương
 *   debt  : nghỉ nợ (NB)               -> tính lương, KHÔNG tính phụ cấp; tháng sau làm bù (LB)
 *   makeup: làm bù (LB)                -> KHÔNG tính lương (đã trả ở NB), CÓ tính phụ cấp + ăn; trừ nợ
 *   paid  : tổng công tính lương = work+leave+trip+holiday+debt
 *   meal  : công ăn ca (có tới văn phòng/đi làm)
 */
function partCredit(raw) {
  const v = String(raw || '').trim().toUpperCase();
  if (!v) return null;
  const half = v.endsWith('/2');
  const amt = half ? 0.5 : 1;
  const base = half ? v.slice(0, -2) : v;
  switch (base) {
    case 'X': return { work: amt };
    case 'L': case 'NL': return { holiday: amt };  // nghỉ lễ có lương
    case 'P': return { leave: amt };
    case 'KL': return { unpaid: amt };
    case 'CT': return { trip: amt };
    case 'NB': return { debt: amt };   // nghỉ nợ tháng sau
    case 'LB': return { makeup: amt }; // làm bù công nợ
    case 'T': return {};        // thiếu quẹt - chưa tính công
    default: return {};
  }
}

function creditOf(code) {
  const out = { work: 0, leave: 0, unpaid: 0, trip: 0, holiday: 0, debt: 0, makeup: 0, paid: 0, meal: 0 };
  for (const p of String(code || '').split('+')) {
    const c = partCredit(p);
    if (!c) continue;
    for (const k of ['work', 'leave', 'unpaid', 'trip', 'holiday', 'debt', 'makeup']) out[k] += c[k] || 0;
  }
  out.paid = out.work + out.leave + out.trip + out.holiday + out.debt; // KL, LB không tính lương
  out.meal = (out.work + out.trip + out.makeup) > 0 ? 1 : 0;
  return out;
}

// Các mã coi là "nghỉ/phiếu" cần bảo vệ khỏi bị đồng bộ máy ghi đè
const LEAVE_BASES = ['P', 'KL', 'CT', 'NB', 'LB'];
function isProtectedCode(code) {
  return String(code || '').split('+').some((p) => {
    const v = p.trim().toUpperCase().replace('/2', '');
    return LEAVE_BASES.includes(v);
  });
}
// 1 mã có phải chỉ NỬA buổi (còn nửa kia trống) không
function isHalfOnly(code) {
  const parts = String(code || '').split('+').filter(Boolean);
  return parts.length === 1 && parts[0].trim().toUpperCase().endsWith('/2');
}
// Ghép mã phiếu nửa buổi (P/2, CT/2, KL/2) với nửa làm (X/2) -> 'P/2+X/2'
function combineHalf(leaveHalf, workHalf) {
  return `${leaveHalf}+${workHalf}`;
}

module.exports = { creditOf, partCredit, isProtectedCode, isHalfOnly, combineHalf, LEAVE_BASES };
