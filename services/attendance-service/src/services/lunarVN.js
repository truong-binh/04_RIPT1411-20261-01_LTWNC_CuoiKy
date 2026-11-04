/**
 * Chuyển ngày ÂM -> DƯƠNG lịch Việt Nam (thuật toán Hồ Ngọc Đức, múi giờ +7).
 * Dùng để tự sinh ngày nghỉ lễ âm lịch (Tết, Giỗ Tổ) cho MỌI năm.
 */
const PI = Math.PI;
const TZ = 7;

function jdFromDate(dd, mm, yy) {
  const a = Math.floor((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
  if (jd < 2299161) jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  return jd;
}
function jdToDate(jd) {
  let a, b, c;
  if (jd > 2299160) { a = jd + 32044; b = Math.floor((4 * a + 3) / 146097); c = a - Math.floor((b * 146097) / 4); }
  else { b = 0; c = jd + 32082; }
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = b * 100 + d - 4800 + Math.floor(m / 10);
  return [day, month, year];
}
function NewMoon(k) {
  const T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr) - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr)) - 0.0074 * Math.sin(dr * (M - Mpr));
  C1 = C1 + 0.0004 * Math.sin(dr * (2 * F + M)) - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat = T < -11
    ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
    : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return Jd1 + C1 - deltat;
}
function SunLongitude(jdn) {
  const T = (jdn - 2451545.0) / 36525, T2 = T * T, dr = PI / 180;
  const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L = L - PI * 2 * Math.floor(L / (PI * 2));
  return L;
}
const getSunLongitude = (dn) => Math.floor(SunLongitude(dn - 0.5 - TZ / 24) / PI * 6);
const getNewMoonDay = (k) => Math.floor(NewMoon(k) + 0.5 + TZ / 24);
function getLunarMonth11(yy) {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay(k);
  if (getSunLongitude(nm) >= 9) nm = getNewMoonDay(k - 1);
  return nm;
}
function getLeapMonthOffset(a11) {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0, i = 1, arc = getSunLongitude(getNewMoonDay(k + i));
  do { last = arc; i++; arc = getSunLongitude(getNewMoonDay(k + i)); } while (arc !== last && i < 14);
  return i - 1;
}
function lunarToSolar(lunarDay, lunarMonth, lunarYear) {
  let a11, b11;
  if (lunarMonth < 11) { a11 = getLunarMonth11(lunarYear - 1); b11 = getLunarMonth11(lunarYear); }
  else { a11 = getLunarMonth11(lunarYear); b11 = getLunarMonth11(lunarYear + 1); }
  const k = Math.floor(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11);
    if (off >= leapOff) off += 1;
  }
  return jdToDate(getNewMoonDay(k + off) + lunarDay - 1); // [d, m, y]
}

const ds = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const addDays = (iso, n) => { const t = new Date(`${iso}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

// Sinh danh sách ngày nghỉ lễ CÓ LƯƠNG của VN cho 1 năm (dương lịch).
// Lưu ý: ngày nghỉ bù khi trùng cuối tuần do Chính phủ quyết từng năm — danh sách
// này là mặc định hợp lý, admin có thể sửa trên trang Cài đặt.
function vnHolidays(year) {
  const out = [{ date: ds(year, 1, 1), name: 'Tết Dương lịch' }];
  // Tết Nguyên Đán: 30 Tết (mùng 1 − 1) + mùng 1..4 = 5 ngày
  const [td, tm, ty] = lunarToSolar(1, 1, year);
  const mung1 = ds(ty, tm, td);
  out.push({ date: addDays(mung1, -1), name: 'Tết Nguyên Đán (30 Tết)' });
  for (let i = 0; i < 4; i++) out.push({ date: addDays(mung1, i), name: `Tết Nguyên Đán (mùng ${i + 1})` });
  // Giỗ Tổ Hùng Vương: mùng 10 tháng 3 âm
  const [gd, gm, gy] = lunarToSolar(10, 3, year);
  out.push({ date: ds(gy, gm, gd), name: 'Giỗ Tổ Hùng Vương' });
  // Lễ dương lịch
  out.push({ date: ds(year, 4, 30), name: 'Giải phóng miền Nam' });
  out.push({ date: ds(year, 5, 1), name: 'Quốc tế Lao động' });
  out.push({ date: ds(year, 9, 2), name: 'Quốc khánh' });
  out.push({ date: ds(year, 9, 3), name: 'Quốc khánh (ngày 2)' });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

module.exports = { lunarToSolar, vnHolidays };
