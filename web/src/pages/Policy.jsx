import { useEffect } from 'react';
import PayrollPolicy from './PayrollPolicy';
import AttendanceSettings from './AttendanceSettings';

// Chính sách: 1 trang gộp Chính sách lương + Cài đặt chấm công (mỗi phần lưu riêng)
export default function Policy() {
  // Link cũ /settings/attendance -> /settings#cham-cong: cuộn tới khi 2 phần đã tải xong
  useEffect(() => {
    if (!window.location.hash) return undefined;
    const id = setTimeout(() => document.querySelector(window.location.hash)?.scrollIntoView(), 800);
    return () => clearTimeout(id);
  }, []);
  return (
    <div className="space-y-8">
      <div className="flex gap-2 text-sm">
        <a href="#luong" className="btn btn-outline">📜 Lương</a>
        <a href="#cham-cong" className="btn btn-outline">⏱ Chấm công & ngày lễ</a>
      </div>
      <section id="luong" className="scroll-mt-4"><PayrollPolicy /></section>
      <hr className="border-grid" />
      <section id="cham-cong" className="scroll-mt-4"><AttendanceSettings /></section>
    </div>
  );
}
