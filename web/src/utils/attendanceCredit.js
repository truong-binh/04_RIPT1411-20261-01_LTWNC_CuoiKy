// Tính công từ 1 mã ngày (hỗ trợ mã ghép 2 nửa buổi 'P/2+X/2', công tác CT…).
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
    case 'NB': return { debt: amt };   // nghỉ nợ: có lương, không phụ cấp, tháng sau làm bù
    case 'LB': return { makeup: amt }; // làm bù: không lương (đã trả ở NB), có phụ cấp, trừ nợ
    default: return {};
  }
}

export function creditOf(code) {
  const out = { work: 0, leave: 0, unpaid: 0, trip: 0, holiday: 0, debt: 0, makeup: 0, paid: 0 };
  for (const p of String(code || '').split('+')) {
    const c = partCredit(p);
    if (!c) continue;
    for (const k of ['work', 'leave', 'unpaid', 'trip', 'holiday', 'debt', 'makeup']) out[k] += c[k] || 0;
  }
  out.paid = out.work + out.leave + out.trip + out.holiday + out.debt; // KL, LB không tính lương
  return out;
}

// Tổng công tính lương của 1 ngày (dùng cho cột Tổng công)
export const congOfDay = (code) => creditOf(code).paid;
