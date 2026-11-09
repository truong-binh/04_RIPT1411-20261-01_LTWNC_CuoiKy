import { useEffect, useState } from 'react';

/**
 * useState nhưng tự lưu vào sessionStorage — bộ lọc không bị mất khi
 * chuyển trang rồi quay lại (mất khi đóng trình duyệt).
 */
export default function usePersistentState(key, initial) {
  const storageKey = `hcns_flt_${key}`;
  const [value, setValue] = useState(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      return raw !== null ? JSON.parse(raw) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(value));
    } catch { /* bỏ qua khi storage đầy/bị chặn */ }
  }, [storageKey, value]);
  return [value, setValue];
}
