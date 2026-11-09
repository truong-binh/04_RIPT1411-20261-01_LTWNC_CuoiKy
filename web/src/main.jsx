import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Khi RELOAD (F5) -> xoá bộ lọc đã lưu để về mặc định.
// Khi điều hướng/back trong app (không reload) -> giữ nguyên bộ lọc (lưu vết).
try {
  const nav = performance.getEntriesByType('navigation')[0];
  if (nav && nav.type === 'reload') {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith('hcns_flt_'))
      .forEach((k) => sessionStorage.removeItem(k));
  }
} catch { /* trình duyệt cũ không hỗ trợ Navigation Timing */ }

// Sau mỗi lần deploy, tên file JS (exceljs, trang…) đổi hash. Tab mở từ trước bấm "Xuất Excel" sẽ
// không tải được file cũ -> tự tải lại trang 1 lần để lấy bản mới (chặn lặp: tối đa 1 lần / 30 giây).
window.addEventListener('vite:preloadError', (e) => {
  try {
    const last = Number(sessionStorage.getItem('hcns_chunk_reload') || 0);
    if (Date.now() - last < 30000) return; // vừa tải lại mà vẫn lỗi -> để lỗi hiện ra
    sessionStorage.setItem('hcns_chunk_reload', String(Date.now()));
  } catch { /* không có sessionStorage: vẫn tải lại */ }
  e.preventDefault();
  window.location.reload();
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
