export function formatVND(value) {
  if (value === null || value === undefined || value === '') return '—';
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(
    Number(value)
  );
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('vi-VN');
}

export function formatNumber(value, digits = 1) {
  if (value === null || value === undefined) return '—';
  const n = Number(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(digits);
}

export function formatPercent(value) {
  if (value === null || value === undefined) return '—';
  return `${Math.round(Number(value) * 100)}%`;
}

export function initials(name = '') {
  const parts = name.trim().split(/\s+/);
  if (!parts.length) return '?';
  const last = parts[parts.length - 1][0] || '';
  const first = parts.length > 1 ? parts[0][0] : '';
  return (first + last).toUpperCase();
}
